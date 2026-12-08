import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { homedir } from "node:os"

const EXTENSION_STORE_ROOT = "Default/Local Extension Settings"
const ACCOUNT_KEYS = ["nickname", "uId", "utdId", "kps_wg", "sign_wg", "vcode", "service_ticket", "uid_wsg"]

export function localQuarkUserData(env = process.env) {
  // 多账号：用 QUARK_USER_DATA_DIR 指向另一份已登录的夸克 profile
  if (env.QUARK_USER_DATA_DIR) return env.QUARK_USER_DATA_DIR
  const local = env.LOCALAPPDATA || join(homedir(), "AppData", "Local")
  return join(local, "Quark", "User Data")
}

function latestField(text, name) {
  const re = new RegExp('"' + name + '":"([^"]*)"', "g")
  let match
  let last = null
  while ((match = re.exec(text))) if (match[1]) last = match[1]
  return last
}

function accountFromStore(storeDir) {
  for (const entry of readdirSync(storeDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const dir = join(storeDir, entry.name)
    let files
    try { files = readdirSync(dir) } catch { continue }
    const logFile = files.filter((name) => /\.log$/.test(name)).sort().pop()
    if (!logFile) continue
    let text
    try { text = readFileSync(join(dir, logFile), "utf8") } catch { continue }
    const values = Object.fromEntries(ACCOUNT_KEYS.map((key) => [key, latestField(text, key)]))
    if (values.nickname && values.uId && values.utdId) return values
  }
  return null
}

export async function readAccount(userDataDir = localQuarkUserData()) {
  if (!existsSync(userDataDir)) throw new Error("本机没有找到夸克浏览器数据目录")
  const storeDir = join(userDataDir, EXTENSION_STORE_ROOT)
  if (!existsSync(storeDir)) throw new Error("夸克浏览器数据目录缺少账号存储")
  const values = accountFromStore(storeDir) || {}
  const missing = ["kps_wg", "sign_wg", "vcode"].filter((key) => !values[key])
  if (missing.length) {
    // 扩展存储里没有签名材料时，直接从夸克内核取（需要先完全退出夸克）。
    const { harvestKernel } = await import("./kernel.mjs")
    const k = await harvestKernel({ userDataDir })
    for (const [from, to] of [["kps_wg", "kps_wg"], ["sign_wg", "sign_wg"], ["vcode", "vcode"],
                              ["nickname", "nickname"], ["uId", "uId"], ["utdId", "utdId"]]) {
      if (!values[to] && k[from]) values[to] = k[from]
    }
    const still = ["kps_wg", "sign_wg", "vcode"].filter((key) => !values[key])
    if (still.length) {
      throw new Error(`账号凭据缺少字段：${still.join("、")}。请确认夸克已登录 Kbot，并完全退出夸克后重试。`)
    }
  }
  if (!values.nickname && !values.uId) throw new Error("夸克浏览器没有登录账号，请先登录")
  return {
    nickname: values.nickname,
    userId: values.uId,
    utdId: values.utdId,
    kpsWg: values.kps_wg,
    signWg: values.sign_wg,
    vcode: values.vcode,
    serviceTicket: values.service_ticket || "",
    uidWsg: values.uid_wsg || "",
    userDataDir,
  }
}
