export function normalizePoolModels (models) {
  if (!Array.isArray(models)) throw new Error('请选择至少一个上游模型。')
  const unique = [...new Set(models)]
  if (!unique.length || unique.length > 12 || unique.some(id => typeof id !== 'string' || id.length > 150 || !/^[a-z0-9-]+\/.+/i.test(id) || id.startsWith('pool/'))) {
    throw new Error('模型池需要 1–12 个有效的上游模型 ID，不能包含模型池自身。')
  }
  return unique
}

export function createSourcePoolRouter (send) {
  let cursor = 0
  let last = null

  async function route (models, strategy, body, signal) {
    const targets = normalizePoolModels(models)
    const start = strategy === 'round-robin' ? cursor++ % targets.length : 0
    const order = [...targets.slice(start), ...targets.slice(0, start)]
    const failures = []
    for (const model of order) {
      try {
        const attemptSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(45000)]) : AbortSignal.timeout(45000)
        const response = await send(model, body, attemptSignal)
        if (response.ok) {
          last = { model, at: Date.now(), attempts: failures.length + 1, failures }
          return { response, model, attempts: failures.length + 1 }
        }
        const raw = (await response.text()).slice(0, 180)
        failures.push({ model, status: response.status, message: raw })
      } catch (error) {
        if (signal?.aborted) throw error
        failures.push({ model, status: 502, message: error.message })
      }
    }
    last = { model: null, at: Date.now(), attempts: failures.length, failures }
    throw Object.assign(new Error(`模型池所有上游均不可用：${failures.map(item => `${item.model} HTTP ${item.status}`).join('；')}`), { status: 502 })
  }

  route.status = () => last
  return route
}
