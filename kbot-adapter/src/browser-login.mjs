import { spawn, spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createServer } from "node:net"
import { readAccount } from "./account.mjs"

function browserCandidates(env = process.env) {
  if (env.MAGPIE_BROWSER) return [env.MAGPIE_BROWSER]
  const roots = [env.LOCALAPPDATA, env.PROGRAMFILES, env["PROGRAMFILES(X86)"]].filter(Boolean)
  const candidates = []
  for (const root of roots) {
    candidates.push(join(root, "Google", "Chrome", "Application", "chrome.exe"))
    candidates.push(join(root, "Microsoft", "Edge", "Application", "msedge.exe"))
  }
  return [...new Set(candidates)].filter((candidate) => existsSync(candidate))
}

function freePort(start = 9960, end = 9999) {
  return new Promise((resolve, reject) => {
    const attempt = (port) => {
      if (port > end) return reject(new Error("没有可用端口"))
      const server = createServer()
      server.once("error", () => attempt(port + 1))
      server.once("listening", () => server.close(() => resolve(port)))
      server.listen(port, "127.0.0.1")
    }
    attempt(start)
  })
}

async function waitCdp(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1200) })
      if (response.ok) return true
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}

async function closeWindow(child, profile) {
  if (child?.pid && process.platform === "win32") {
    try { spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true, timeout: 5000 }) } catch {}
  }
  try { child?.kill() } catch {}
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try { rmSync(profile, { recursive: true, force: true }); return } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
}

export async function browserLogin(loginUrl, { timeoutMs = 5 * 60_000 } = {}) {
  if (!loginUrl) throw new Error("登录地址为空")
  const exe = browserCandidates()[0]
  if (!exe) throw new Error("没有找到 Chrome 或 Edge；设置 MAGPIE_BROWSER 指向浏览器可执行文件")

  const profile = mkdtempSync(join(tmpdir(), "magpie-kbot-"))
  const port = await freePort()
  const origin = new URL(loginUrl).origin
  const child = spawn(exe, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-blink-features=AutomationControlled",
    "--exclude-switches=enable-automation",
    loginUrl,
  ], { detached: false, stdio: "ignore" })

  try {
    if (!await waitCdp(port, 30_000)) throw new Error("浏览器没有打开调试端口")
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) })
      const targets = await response.json()
      const pageOpened = targets.some((item) => item.type === "page" && String(item.url).startsWith(origin))
      if (pageOpened) {
        try {
          // 必须 await：readAccount 是 async，直接 return 会把未处理的 Promise
          // 拒绝抛到顶层，Bun 宿主直接退出（就是"秒闪退"）。
          return await readAccount(profile)
        } catch { /* 这个临时 profile 没有设备凭据，继续等下一个目标 */ }
      }
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
    throw new Error(
      "浏览器登录拿不到设备凭据：Chrome/Edge 里没有夸克的 chrome.publicParamsPrivate，"
      + "登录页也不会把 kps_wg / sign_wg 写进扩展存储。请改用「从本机导入」。",
    )
  } finally { await closeWindow(child, profile) }
}