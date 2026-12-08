// 从本机夸克内核采集 kps_wg / sign_wg / vcode / utdId / 昵称。
//
// 为什么需要它：上游的「从本机导入」只读扩展的 Local Extension Settings，
// 在部分机器上那里没有 kps_wg / sign_wg（实测这台就缺），但夸克内核自己有：
//   chrome.publicParamsPrivate.ucParams → kp / ut / bi …
//   chrome.account.getUserInfo        → kps_wg / sign_wg / vcode / utdId / nickname
// 所以起一个受控的 headless 夸克窗口把这些取出来，之后聊天全程纯 HTTP。
import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { Cdp, waitForVersion, sleep } from "./cdp.mjs"

const UC_PARAMS = "utmtxssnnnvebipfdnfrkp"

const CANDIDATES = [
  process.env.QUARK_PATH,
  path.join(process.env.LOCALAPPDATA || "", "Quark", "quark.exe"),
  "D:\\Softwar\\Quark\\quark.exe",
  "D:\\AI\\Quark\\quark.exe",
  path.join(process.env.PROGRAMFILES || "", "Quark", "quark.exe"),
  path.join(process.env["PROGRAMFILES(X86)"] || "", "Quark", "quark.exe"),
].filter(Boolean)

export function findQuark() {
  for (const p of CANDIDATES) if (p && existsSync(p)) return p
  throw new Error("没有找到夸克浏览器（quark.exe）。可用 QUARK_PATH 指定路径。")
}

function freePort(start = 9520) {
  return new Promise((resolve, reject) => {
    let port = start
    const attempt = () => {
      const srv = net.createServer()
      srv.once("error", () => {
        port += 1
        if (port > start + 60) reject(new Error("找不到空闲端口"))
        else attempt()
      })
      srv.once("listening", () => srv.close(() => resolve(port)))
      srv.listen(port, "127.0.0.1")
    }
    attempt()
  })
}

const HARVEST_SCRIPT = `
const call = (p) => new Promise((res) => { try { chrome.publicParamsPrivate.ucParams(p, (v) => res(v)) } catch (e) { res({ err: String(e) }) } });
const acct = () => new Promise((res) => { try { chrome.account.getUserInfo({ vCode: Date.now(), requireAvatarData: false }, (v) => res(v?.data ?? v)) } catch (e) { res(null) } });
const [uc, a] = await Promise.all([call(${JSON.stringify(UC_PARAMS)}), acct()]);
return { uc, acct: a };
`

/**
 * 采一次凭据。要求夸克已完全退出（它的 profile 是独占打开的）。
 */
export async function harvestKernel({ userDataDir, timeoutMs = 120_000 } = {}) {
  const exe = findQuark()
  const profile = userDataDir || path.join(process.env.LOCALAPPDATA || os.homedir(), "Quark", "User Data")
  const port = await freePort()
  const child = spawn(exe, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-session-crashed-bubble",
    "https://kbot.quark.cn/work",
  ], { stdio: "ignore", windowsHide: true })

  const deadline = Date.now() + timeoutMs
  let cdp = null
  try {
    await waitForVersion(port, 30_000)
    // 等目标页出现并连上
    while (Date.now() < deadline && !cdp) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`)
        const list = await res.json()
        const page = list.find((t) => t.type === "page" && /kbot\.quark\.cn/.test(t.url || ""))
          || list.find((t) => t.type === "page")
        if (page?.webSocketDebuggerUrl) {
          const c = new Cdp(page.webSocketDebuggerUrl)
          await c.ready
          await c.send("Runtime.enable")
          cdp = c
        }
      } catch { /* 继续等 */ }
      if (!cdp) await sleep(800)
    }
    if (!cdp) throw new Error("夸克窗口没有就绪")

    // 反复取，直到拿到 kps_wg
    let lastErr = ""
    while (Date.now() < deadline) {
      try {
        const got = await cdp.evaluate(HARVEST_SCRIPT, 20_000)
        const uc = got?.uc || {}
        const acct = got?.acct || {}
        const kpsWg = acct.kps_wg || uc.kp || ""
        const signWg = acct.sign_wg || ""
        const vcode = String(acct.vcode || "")
        if (kpsWg && signWg) {
          return {
            kps_wg: kpsWg,
            sign_wg: signWg,
            vcode: vcode || String(Date.now()),
            utdId: acct.utdId || uc.ut || "",
            nickname: acct.nickname || acct.nickName || "",
            uId: acct.uId || acct.userId || "",
            source: "kernel",
          }
        }
        lastErr = uc?.err ? String(uc.err) : `kps_wg=${!!kpsWg} sign_wg=${!!signWg}`
      } catch (e) {
        lastErr = String(e?.message ?? e).slice(0, 120)
      }
      await sleep(1200)
    }
    throw new Error(`采不到签名凭据（${lastErr}）。请确认夸克已登录 Kbot 且已完全退出。`)
  } finally {
    try { cdp?.close() } catch { /* ignore */ }
    try { child.kill() } catch { /* ignore */ }
    await sleep(300)
  }
}
