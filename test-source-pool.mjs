import assert from 'node:assert/strict'
import test from 'node:test'
import { createSourcePoolRouter, normalizePoolModels, normalizePoolGroups } from './source-pool.mjs'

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

test('named groups rotate independently and pool/auto can fall through groups', async () => {
  const used = []
  const route = createSourcePoolRouter(async model => {
    used.push(model)
    return model.startsWith('amd/') ? { ok: false, status: 429, text: async () => 'limited' } : { ok: true, status: 200 }
  })
  const settings = { models: [], strategy: 'priority', groups: [{ id: 'code', name: '编程', models: ['amd/one', 'amd/two'] }, { id: 'chat', name: '对话', models: ['ext/mock/chat'] }] }
  assert.equal((await route.groups(settings, 'auto', {})).model, 'ext/mock/chat')
  assert.deepEqual(used, ['amd/one', 'amd/two', 'ext/mock/chat'])
  used.length = 0
  assert.equal((await route.groups(settings, 'auto', {})).model, 'ext/mock/chat')
  assert.deepEqual(used, ['amd/two', 'amd/one', 'ext/mock/chat'])
  const healthy = createSourcePoolRouter(async model => ({ ok: true, status: 200, model }))
  assert.equal((await healthy.groups({ groups: [{ id: 'code', name: '编程', models: ['amd/one', 'amd/two'] }] }, 'code', {})).model, 'amd/one')
  assert.equal((await healthy.groups({ groups: [{ id: 'code', name: '编程', models: ['amd/one', 'amd/two'] }] }, 'code', {})).model, 'amd/two')
})

test('group configuration rejects duplicate ids and recursive members', () => {
  assert.throws(() => normalizePoolGroups([{ id: 'code', name: '甲', models: [] }, { id: 'code', name: '乙', models: [] }]), /重复/)
  assert.throws(() => normalizePoolGroups([{ id: 'code', name: '甲', models: ['pool/auto'] }]), /不能包含模型池自身/)
})

test('pool/auto accepts more than twelve models across separate groups', async () => {
  const route = createSourcePoolRouter(async () => ({ ok: true, status: 200 }))
  const settings = { models: Array.from({ length: 12 }, (_, index) => `amd/base-${index}`), groups: [{ id: 'extra', name: '扩展', models: ['ext/mock/extra'] }], strategy: 'round-robin' }
  assert.equal((await route.groups(settings, 'auto', {})).model, 'amd/base-0')
  assert.equal((await route.groups(settings, 'auto', {})).model, 'ext/mock/extra')
})
