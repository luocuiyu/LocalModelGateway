import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { HARNESS_CHAT_PATH, HARNESS_MODELS_PATH, signRequest } from "./signer.mjs"
import { wsgDecrypt, wsgEncrypt } from "./wsg.mjs"

const MANIFEST = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
const PROVIDER = MANIFEST.magpie.providers[Object.keys(MANIFEST.magpie.providers)[0]]
const WEBSITE = PROVIDER.website.replace(/\/+$/, "")
const HARNESS_ORIGIN = new URL(PROVIDER.api).origin
const MEMBER_ORIGIN = PROVIDER.memberApi.replace(/\/+$/, "")
const BIZ_ID = "ai_browser"

function accountQuery(account, requestId) {
  return new URLSearchParams({
    biz_id: BIZ_ID,
    pr: "ucpro",
    fr: "win",
    device: "pc",
    chat_client: "h5",
    uc_param_str: "utmtpcsnnnvebipfdnprfrtqla",
    bi: "999",
    la: "zh-CN",
    mt: "",
    pf: "5001",
    ut: account.utdId,
    ve: "7.6.0.1089",
    pc: "",
    sn: "",
    nn: "",
    dn: "",
    tq: "",
    uid: account.userId,
    req_id: requestId,
    entry: "quark_work_chat",
  })
}

function signedHeaders(account, { sign, timestamp, accept }) {
  return {
    accept,
    "content-type": "application/json",
    authorization: "Bearer no-auth",
    "user-agent": "OpenAI/JS 6.26.0",
    "x-u-kps-wg": account.kpsWg,
    "x-u-sign-wg": account.signWg,
    "x-u-vcode": account.vcode,
    "x-ai-ts": timestamp,
    "x-ai-sign": sign,
  }
}

function chatRequestBody({ model, messages, stream, extra }) {
  const now = Date.now()
  const requestId = randomUUID()
  return {
    requestId,
    body: {
      model,
      messages,
      stream,
      stream_options: { include_usage: true },
      store: false,
      session_id: randomUUID(),
      query_id: randomUUID(),
      job_id: "",
      task_id: "",
      scene: "chat",
      pr: "qwen",
      fr: "win",
      ext: {
        query_index: 1,
        initiate_type: "user",
        raw_query: messages[messages.length - 1]?.content ?? "",
        attachment: [],
      },
      request_id: requestId,
      turn_id: requestId,
      ...extra,
      client_ts: now,
    },
  }
}

function parseErrorPayload(text) {
  try {
    const json = JSON.parse(text)
    if (json.errorCode || json.errorMsg) {
      const message = json.errorMsg || `上游错误 ${json.errorCode}`
      const error = new Error(/签名验证失败|need login|登录态/i.test(message) ? `${message}；请重新导入账号` : message)
      if (/签名验证失败|need login|登录态|AUTH_FAILED|NEED_LOGIN/.test(`${json.errorCode || ""} ${message}`)) error.status = 401
      return error
    }
    if (json.msg && json.success === false) return new Error(json.msg)
  } catch {}
  return null
}

export async function listModels(account) {
  const requestId = randomUUID()
  const request = signRequest({ method: "GET", path: HARNESS_MODELS_PATH, ut: account.utdId, bizId: BIZ_ID, reqId: requestId })
  const response = await fetch(`${HARNESS_ORIGIN}${HARNESS_MODELS_PATH}?${accountQuery(account, requestId)}`, {
    headers: signedHeaders(account, { sign: request.sign, timestamp: request.timestamp, accept: "application/json" }),
  })
  const json = await response.json()
  if (!json.success) throw parseErrorPayload(JSON.stringify(json)) || new Error("模型目录读取失败")
  return (json.data?.models ?? []).filter((item) => item.show !== false)
}

export async function chat(account, { model, messages, onDelta, signal, extra = {} }) {
  const { requestId, body } = chatRequestBody({ model, messages, stream: true, extra })
  const bodyText = JSON.stringify(body)
  const request = signRequest({ method: "POST", path: HARNESS_CHAT_PATH, ut: account.utdId, bizId: BIZ_ID, reqId: requestId, bodyText })
  const response = await fetch(`${HARNESS_ORIGIN}${HARNESS_CHAT_PATH}?${accountQuery(account, requestId)}`, {
    method: "POST",
    headers: signedHeaders(account, { sign: request.sign, timestamp: request.timestamp, accept: "text/event-stream" }),
    body: bodyText,
    signal,
  })
  if (!response.ok) throw new Error(`请求失败：HTTP ${response.status}`)
  const contentType = response.headers.get("content-type") || ""
  if (!contentType.includes("text/event-stream")) {
    const text = await response.text()
    throw parseErrorPayload(text) || new Error(text.slice(0, 300) || "请求失败")
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let usage = null
  let finished = false
  while (!finished) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let index
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (!line.startsWith("data:")) continue
      const payload = line.slice(5).trim()
      if (payload === "[DONE]") { finished = true; break }
      let frame
      try { frame = JSON.parse(payload) } catch { continue }
      if (frame.errorCode) throw new Error(frame.errorMsg || `上游错误 ${frame.errorCode}`)
      if (frame.usage) usage = frame.usage
      const delta = frame.choices?.[0]?.delta?.content
      if (delta) onDelta(delta)
    }
  }
  return { usage }
}

export async function readUsage(account) {
  const query = new URLSearchParams({
    fr: "win",
    kps_wg: account.kpsWg,
    sign_wg: account.signWg,
    vcode: account.vcode,
    uc_param_str: "utmtpcsnnnvebipfdnprfrtqla",
    pr: "ucpro",
    ve: "7.6.0.1089",
    mt: "",
    ut: account.utdId,
    _ch: "home",
    fetch_identity: "true",
  })
  const response = await fetch(`${MEMBER_ORIGIN}/1/right/credit/usage?${query}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-u-content-encoding": "wg",
      origin: WEBSITE,
      referer: `${WEBSITE}/`,
      "user-agent": "Mozilla/5.0 QuarkPC/7.6.0.1089",
    },
    body: wsgEncrypt("{}"),
  })
  const text = await response.text()
  let plain = text
  try { plain = wsgDecrypt(text) } catch {}
  let json
  try { json = JSON.parse(plain) } catch { throw new Error("额度响应无法解析") }
  if (json.code && json.code !== 2000000) throw new Error(json.msg || `额度读取失败 ${json.code}`)
  return json.data ?? {}
}
