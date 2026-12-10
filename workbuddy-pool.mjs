const RETRYABLE_STATUS = new Set([401, 402, 403, 429])

export function createWorkbuddyPool ({ credentials, refresh, send }) {
  const cursors = new Map()
  const activity = new Map()
  const failovers = new Map()

  async function request (region, body, signal, pinnedId = '') {
    const accounts = credentials(region, pinnedId)
    if (!accounts.length) throw Object.assign(new Error(`no WorkBuddy sign-in found for the ${region} region`), { status: 401 })
    const start = pinnedId ? 0 : (cursors.get(region) || 0) % accounts.length
    if (!pinnedId) cursors.set(region, start + 1)
    let lastError
    for (let offset = 0; offset < accounts.length; offset++) {
      const account = accounts[(start + offset) % accounts.length]
      const id = account.file || account.id
      try {
        const response = await send(await refresh(account), body, signal)
        activity.set(id, { at: Date.now(), status: response.statusCode })
        if (!RETRYABLE_STATUS.has(response.statusCode) || offset === accounts.length - 1) return response
        failovers.set(region, (failovers.get(region) || 0) + 1)
        response.on?.('error', () => {})
        response.resume()
      } catch (error) {
        lastError = error
        activity.set(id, { at: Date.now(), status: 'network-error' })
        if (offset === accounts.length - 1) throw error
        failovers.set(region, (failovers.get(region) || 0) + 1)
      }
    }
    throw lastError || new Error('WorkBuddy accounts are unavailable.')
  }

  request.status = region => ({ nextIndex: cursors.get(region) || 0, failovers: failovers.get(region) || 0, activity })
  return request
}
