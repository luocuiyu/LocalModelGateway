export const UPSTREAM_PRESETS = [
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  { id: 'cerebras', name: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1' },
  { id: 'mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1' },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  { id: 'together', name: 'Together AI', baseUrl: 'https://api.together.xyz/v1' },
  { id: 'fireworks', name: 'Fireworks AI', baseUrl: 'https://api.fireworks.ai/inference/v1' },
  { id: 'huggingface', name: 'Hugging Face', baseUrl: 'https://router.huggingface.co/v1' },
  { id: 'ollama', name: 'Ollama（本机）', baseUrl: 'http://127.0.0.1:11434/v1' },
  { id: 'lmstudio', name: 'LM Studio（本机）', baseUrl: 'http://127.0.0.1:1234/v1' },
  { id: 'llamacpp', name: 'llama.cpp（本机）', baseUrl: 'http://127.0.0.1:8080/v1' },
  { id: 'custom', name: '自定义 OpenAI 兼容接口', baseUrl: '' },
]

export function validateUpstream (input) {
  const id = String(input.id || '').trim().toLowerCase()
  const name = String(input.name || '').trim()
  const baseUrl = String(input.baseUrl || '').trim().replace(/\/+$/, '')
  if (!/^[a-z][a-z0-9-]{1,31}$/.test(id)) throw new Error('来源 ID 需为 2–32 位小写字母、数字或短横线。')
  if (!name || name.length > 60) throw new Error('请输入 1–60 字的来源名称。')
  let url
  try { url = new URL(baseUrl) } catch { throw new Error('请输入有效的 API Base URL。') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || baseUrl.length > 500) throw new Error('Base URL 只支持 HTTP(S)，且不能包含账号、查询或片段。')
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('远程上游必须使用 HTTPS。')
  const apiKey = String(input.apiKey || '').trim()
  if (apiKey.length > 2048) throw new Error('上游 API Key 过长。')
  const models = normalizeUpstreamModels(input.models || [])
  return { id, name, baseUrl, apiKey, enabled: input.enabled !== false, models }
}

export function normalizeUpstreamModels (models) {
  if (!Array.isArray(models)) throw new Error('模型列表格式不正确。')
  const ids = [...new Set(models.map(item => typeof item === 'string' ? item.trim() : String(item?.id || '').trim()))]
  if (ids.length > 500 || ids.some(id => !id || id.length > 200 || /[\x00-\x1f]/.test(id))) throw new Error('模型 ID 无效或数量超过 500。')
  return ids
}

export function externalModelId (sourceId, rawId) { return `ext/${sourceId}/${rawId}` }

export function resolveExternalModel (entries, modelId) {
  const match = /^ext\/([a-z][a-z0-9-]{1,31})\/(.+)$/.exec(modelId)
  const entry = match && entries.find(item => item.id === match[1] && item.enabled)
  if (!entry || !entry.models.includes(match[2])) throw new Error('该上游模型未配置或已停用。')
  return { entry, rawId: match[2] }
}

export async function discoverUpstreamModels (entry, fetcher = fetch) {
  const response = await fetcher(`${entry.baseUrl}/models`, { headers: entry.apiKey ? { Authorization: `Bearer ${entry.apiKey}` } : {}, signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`模型目录返回 HTTP ${response.status}。`)
  const data = await response.json()
  if (!Array.isArray(data.data)) throw new Error('上游未返回 OpenAI 兼容的模型目录。')
  return normalizeUpstreamModels(data.data)
}

export async function sendUpstreamChat (entry, body, fetcher = fetch) {
  return fetcher(`${entry.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(entry.apiKey ? { Authorization: `Bearer ${entry.apiKey}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180000),
  })
}
