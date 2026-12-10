export function normalizePoolModels (models, limit = 12) {
  if (!Array.isArray(models)) throw new Error('请选择至少一个上游模型。')
  const unique = [...new Set(models)]
  if (!unique.length || unique.length > limit || unique.some(id => typeof id !== 'string' || id.length > 150 || !/^[a-z0-9-]+\/.+/i.test(id) || id.startsWith('pool/'))) {
    throw new Error(`模型池需要 1–${limit} 个有效的上游模型 ID，不能包含模型池自身。`)
  }
  return unique
}

export function normalizePoolGroups (groups) {
  if (!Array.isArray(groups) || groups.length > 8) throw new Error('模型池最多支持 8 个自定义分组。')
  const seen = new Set()
  return groups.map(group => {
    const id = String(group?.id || '').trim().toLowerCase()
    const name = String(group?.name || '').trim()
    if (!/^[a-z][a-z0-9-]{1,31}$/.test(id) || id === 'auto' || seen.has(id)) throw new Error('分组 ID 无效或重复。')
    if (!name || name.length > 40) throw new Error('分组名称需为 1–40 个字符。')
    seen.add(id)
    return { id, name, models: group.models?.length ? normalizePoolModels(group.models) : [] }
  })
}

export function createSourcePoolRouter (send) {
  const cursors = new Map()
  const groupCursors = new Map()
  let nextGroup = 0
  let last = null

  async function route (models, strategy, body, signal, routeId = 'auto', limit = 12) {
    const targets = normalizePoolModels(models, limit)
    const cursor = cursors.get(routeId) || 0
    const start = strategy === 'round-robin' ? cursor % targets.length : 0
    if (strategy === 'round-robin') cursors.set(routeId, cursor + 1)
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

  route.groups = async (settings, groupId, body, signal) => {
    const named = normalizePoolGroups(settings.groups || [])
    const groups = [...(settings.models?.length ? [{ id: 'default', name: '默认组', models: normalizePoolModels(settings.models) }] : []), ...named].filter(group => group.models.length)
    if (!groups.length) throw Object.assign(new Error('模型池尚未配置上游模型。'), { status: 400 })
    if (groupId !== 'auto') {
      const selected = named.find(group => group.id === groupId && group.models.length)
      if (!selected) throw Object.assign(new Error('该模型分组不存在或尚未添加模型。'), { status: 400 })
      return route(selected.models, 'round-robin', body, signal, groupId)
    }
    if (!named.length) return route(settings.models, settings.strategy, body, signal, 'auto')
    const start = settings.strategy === 'round-robin' ? nextGroup++ % groups.length : 0
    const orderedGroups = [...groups.slice(start), ...groups.slice(0, start)]
    const order = orderedGroups.flatMap(group => {
      const cursor = groupCursors.get(group.id) || 0
      groupCursors.set(group.id, cursor + 1)
      const index = cursor % group.models.length
      return [...group.models.slice(index), ...group.models.slice(0, index)]
    })
    return route([...new Set(order)], 'priority', body, signal, 'auto', 108)
  }

  route.status = () => last
  return route
}
