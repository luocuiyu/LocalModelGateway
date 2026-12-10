import test from 'node:test'
import assert from 'node:assert/strict'
import { validateUpstream, discoverUpstreamModels, resolveExternalModel, sendUpstreamChat } from './external-upstreams.mjs'

test('discovers and routes models from a configured upstream', async () => {
  const entry = validateUpstream({ id: 'groq', name: 'Groq', baseUrl: 'https://example.test/v1/', apiKey: 'secret' })
  const calls = []
  const fetcher = async (url, options) => {
    calls.push({ url, options })
    return url.endsWith('/models')
      ? new Response(JSON.stringify({ data: [{ id: 'model/a' }, { id: 'model/a' }, { id: 'model/b' }] }), { status: 200 })
      : new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 })
  }
  entry.models = await discoverUpstreamModels(entry, fetcher)
  assert.deepEqual(entry.models, ['model/a', 'model/b'])
  assert.deepEqual(resolveExternalModel([entry], 'ext/groq/model/a').rawId, 'model/a')
  await sendUpstreamChat(entry, { model: 'model/a', messages: [{ role: 'user', content: 'hi' }] }, fetcher)
  assert.equal(calls[0].url, 'https://example.test/v1/models')
  assert.equal(calls[0].options.headers.Authorization, 'Bearer secret')
  assert.equal(calls[1].url, 'https://example.test/v1/chat/completions')
  assert.equal(JSON.parse(calls[1].options.body).model, 'model/a')
})

test('rejects insecure remote URLs and unconfigured models', () => {
  assert.throws(() => validateUpstream({ id: 'remote', name: 'Remote', baseUrl: 'http://example.test/v1' }), /HTTPS/)
  assert.throws(() => resolveExternalModel([{ id: 'groq', enabled: true, models: ['a'] }], 'ext/groq/b'), /未配置/)
})
