import assert from 'node:assert/strict'
import test from 'node:test'
import { createSourcePoolRouter, normalizePoolModels } from './source-pool.mjs'

test('source pool refuses recursion and duplicate entries', () => {
  assert.deepEqual(normalizePoolModels(['kilo/free', 'kilo/free', 'amd/Qwen']), ['kilo/free', 'amd/Qwen'])
  assert.throws(() => normalizePoolModels(['pool/auto']), /不能包含模型池自身/)
  assert.throws(() => normalizePoolModels([]), /1–12/)
})

test('source pool falls back and rotates the starting model', async () => {
  const used = []
  const route = createSourcePoolRouter(async model => {
    used.push(model)
    return model === 'kilo/free'
      ? { ok: false, status: 429, text: async () => 'rate limit' }
      : { ok: true, status: 200 }
  })
  const models = ['kilo/free', 'amd/Qwen']
  assert.equal((await route(models, 'round-robin', {})).model, 'amd/Qwen')
  assert.deepEqual(used, ['kilo/free', 'amd/Qwen'])
  assert.equal(route.status().attempts, 2)
  assert.equal((await route(models, 'round-robin', {})).model, 'amd/Qwen')
  assert.deepEqual(used, ['kilo/free', 'amd/Qwen', 'amd/Qwen'])
})

test('source pool reports upstream failure as gateway error', async () => {
  const route = createSourcePoolRouter(async () => ({ ok: false, status: 401, text: async () => 'upstream denied' }))
  await assert.rejects(route(['amd/one', 'amd/two'], 'priority', {}), error => error.status === 502 && error.message.includes('amd/two HTTP 401'))
  assert.equal(route.status().attempts, 2)
})
