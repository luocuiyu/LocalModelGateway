const RETRYABLE_STATUS = new Set([401, 402, 403, 429])

export function createWorkbuddyPool ({ credentials, refresh, send }) {
  const cursors = new Map()

  return async function request (region, body, signal) {
    const accounts = credentials(region)
    if (!accounts.length) throw Object.assign(new Error(`no WorkBuddy sign-in found for the ${region} region`), { status: 401 })
    const start = (cursors.get(region) || 0) % accounts.length
    cursors.set(region, start + 1)
    let lastError
    for (let offset = 0; offset < accounts.length; offset++) {
      const account = accounts[(start + offset) % accounts.length]
      try {
        const response = await send(await refresh(account), body, signal)
        if (!RETRYABLE_STATUS.has(response.statusCode) || offset === accounts.length - 1) return response
        response.resume()
      } catch (error) {
        lastError = error
        if (offset === accounts.length - 1) throw error
      }
    }
    throw lastError || new Error('WorkBuddy accounts are unavailable.')
  }
}
