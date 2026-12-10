const ORIGIN = 'https://developer.amd.com.cn'
const DIRECTORY = `${ORIGIN}/radeon/api/tokenfactory/bootstrap?directory=true`
const MODELS = `${ORIGIN}/radeon/api/v1/models`

export const AMD_KEY_URL = `${ORIGIN}/radeon/profile`

function discoveryHeaders () {
  return { Origin: ORIGIN, Referer: `${ORIGIN}/radeon/tokenfactory`, Accept: 'application/json' }
}

export function freeAmdModel (detail) {
  const model = detail?.model
  const access = model?.token_factory?.access
  if (model?.token_factory?.section !== 'public_free' || model?.token_factory?.status?.key !== 'free_endpoint' || access?.kind !== 'shared_api' || model?.enabled !== true) return null
  if (model?.token_factory?.interface?.endpoint !== '/chat/completions') return null
  const raw = access.model?.value
  if (typeof raw !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(raw)) return null
  const capability = model.provider_pricing?.[0] ?? {}
  return {
    id: `amd/${raw}`, raw_id: raw, region: 'amd',
    display_name: model.display_config?.name || raw,
    created_at: new Date(0).toISOString(),
    max_input: Number(model.context_length || 0), max_output: 0,
    credit_multiplier: null, images: capability.vision === true,
    tool_call: capability.tools === true,
  }
}

export async function amdCatalog (request = fetch) {
  const response = await request(DIRECTORY, { method: 'POST', headers: { ...discoveryHeaders(), 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(25000) })
  if (!response.ok) throw new Error(`AMD 免费模型目录返回 HTTP ${response.status}。`)
  const directory = await response.json()
  if (directory.section?.key !== 'public_free' || !Array.isArray(directory.cards)) throw new Error('AMD 未返回公开免费模型目录。')
  const results = await Promise.allSettled(directory.cards.map(async card => {
    if (typeof card.id !== 'string' || !card.id.startsWith('model_gateway:')) return null
    const url = new URL(card.detail_url, ORIGIN)
    if (url.origin !== ORIGIN || url.pathname !== '/radeon/api/tokenfactory/model') return null
    const detail = await request(url, { headers: discoveryHeaders(), signal: AbortSignal.timeout(15000) })
    if (!detail.ok) return null
    return freeAmdModel(await detail.json())
  }))
  return [...new Map(results.filter(result => result.status === 'fulfilled' && result.value).map(result => [result.value.id, result.value])).values()]
}

export async function validateAmdKey (key, request = fetch) {
  const response = await request(MODELS, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`AMD API Key 验证失败（HTTP ${response.status}）。`)
}

export function amdChatUrl (anthropic = false) {
  return `${ORIGIN}/radeon/api/v1/${anthropic ? 'messages' : 'chat/completions'}`
}
