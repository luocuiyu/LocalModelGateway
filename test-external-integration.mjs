import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

function listen (server) { return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port))) }
function close (server) { return new Promise(resolve => server.close(resolve)) }

test('configured upstream appears in catalog and answers direct and pooled requests', { timeout: 45000 }, async () => {
  const received = []
  const upstream = http.createServer(async (req, res) => {
    if (req.url === '/v1/models') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ data: [{ id: 'test/model' }] })); return }
    if (req.url === '/v1/chat/completions') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      received.push(JSON.parse(Buffer.concat(chunks).toString()))
      if (received.at(-1).stream) {
        res.setHeader('Content-Type', 'text/event-stream')
        res.end('data: {"choices":[{"delta":{"content":"OK"},"finish_reason":null}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
        return
      }
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ id: 'chatcmpl-test', choices: [{ message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }] }))
      return
    }
    res.writeHead(404).end()
  })
  const upstreamPort = await listen(upstream)
  const probe = http.createServer()
  const gatewayPort = await listen(probe)
  await close(probe)
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lmg-external-test-'))
  const child = spawn(process.execPath, ['server.mjs'], { cwd: path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, '')), env: { ...process.env, USERPROFILE: profile, HOME: profile, LOCAL_MODEL_GATEWAY_PORT: String(gatewayPort) }, stdio: 'ignore', windowsHide: true })
  const base = `http://127.0.0.1:${gatewayPort}`
  const call = async (route, method = 'GET', body, key) => fetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  try {
    let ready = false
    for (let i = 0; i < 100; i++) {
      try { if ((await call('/healthz')).ok) { ready = true; break } } catch { /* starting */ }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.equal(ready, true, 'gateway did not start')
    const saved = await call('/admin/external-upstreams', 'POST', { id: 'mock', name: 'Mock', baseUrl: `http://127.0.0.1:${upstreamPort}/v1` })
    assert.equal(saved.status, 200)
    const discovered = await call('/admin/external-upstreams/mock/discover', 'POST', {})
    assert.deepEqual((await discovered.json()).count, 1)
    const listed = await call('/admin/external-upstreams')
    assert.deepEqual((await listed.json()).entries[0].models, ['test/model'])
    const catalog = await call('/admin/models')
    assert.ok((await catalog.json()).data.some(model => model.id === 'ext/mock/test/model'))
    const keyResult = await call('/admin/keys', 'POST', { name: 'test' })
    const key = (await keyResult.json()).key.secret
    for (const model of ['ext/mock/test/model', 'pool/auto']) {
      if (model === 'pool/auto') assert.equal((await call('/admin/source-pool', 'POST', { models: ['ext/mock/test/model'], strategy: 'priority' })).status, 200)
      const result = await call('/v1/chat/completions', 'POST', { model, messages: [{ role: 'user', content: 'Hi' }], stream: false }, key)
      assert.equal(result.status, 200)
      assert.equal((await result.json()).choices[0].message.content, 'OK')
    }
    assert.deepEqual(received.map(item => item.model), ['test/model', 'test/model'])
    const anthropic = await call('/v1/messages', 'POST', { model: 'ext/mock/test/model', messages: [{ role: 'user', content: 'Hi' }], max_tokens: 16, stream: false }, key)
    assert.equal(anthropic.status, 200)
    assert.equal((await anthropic.json()).content[0].text, 'OK')
    assert.equal((await call('/admin/external-upstreams/mock/models', 'POST', { models: ['test/model', 'test/other'] })).status, 200)
    const grouped = await call('/admin/source-pool', 'POST', { models: ['ext/mock/test/model'], groups: [{ id: 'coding', name: '编程', models: ['ext/mock/test/model', 'ext/mock/test/other'] }], strategy: 'round-robin' })
    assert.equal(grouped.status, 200)
    assert.equal((await (await call('/admin/source-pool')).json()).groups[0].name, '编程')
    assert.ok((await (await call('/admin/models')).json()).data.some(model => model.id === 'pool/coding' && model.vendor === '编程'))
    const selected = []
    for (let i = 0; i < 2; i++) {
      const result = await call('/v1/chat/completions', 'POST', { model: 'pool/coding', messages: [{ role: 'user', content: 'Hi' }], stream: false }, key)
      assert.equal(result.status, 200)
      selected.push(result.headers.get('x-local-model-gateway-upstream'))
      assert.equal((await result.json()).choices[0].message.content, 'OK')
    }
    assert.deepEqual(selected, ['ext/mock/test/model', 'ext/mock/test/other'])
  } finally {
    child.kill()
    if (child.exitCode === null) await new Promise(resolve => child.once('exit', resolve))
    await close(upstream)
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  }
})
