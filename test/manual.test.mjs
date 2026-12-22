import test from 'node:test'
import assert from 'node:assert/strict'
import { createBridge } from '../src/api.mjs'
import { createManual } from '../src/manual.mjs'

async function setup(t, timeout) {
  const manual = createManual(8787, timeout)
  const { server, admin } = createBridge({ manual, call: manual.call })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => {
    manual.reset()
    server.closeAllConnections()
    server.close()
  })
  const url = 'http://127.0.0.1:' + server.address().port
  const origin = 'chrome-extension://' + 'a'.repeat(32)
  const request = (path, token, body, source, signal) =>
    fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        ...(source ? { origin: source } : {}),
      },
      body: JSON.stringify(body),
      signal,
    })
  const { key } = await (await request('/manage/key', admin)).json()
  const { code } = await (await request('/manage/status', admin)).json()
  const info = {
    current: { model: 'demo', remaining: 20 },
    stamp: 1,
    models: [{ id: 'demo' }],
  }
  const pair = (source = origin) =>
    request('/bridge/pair', code.split('-')[1], { info }, source)
  assert.equal((await pair('https://example.org')).status, 403)
  const { token } = await (await pair()).json()
  assert.ok(token)
  assert.equal((await pair()).status, 401)
  const poll = async () =>
    (await (await request('/bridge/poll', token, { info }, origin)).json()).job
  const finish = (body) => request('/bridge/finish', token, body, origin)
  const chat = (signal) =>
    request(
      '/v1/chat/completions',
      key,
      { model: 'demo', messages: [{ role: 'user', content: 'test' }] },
      null,
      signal,
    )
  async function waitJob() {
    for (let i = 0; i < 30; i++) {
      const j = await poll()
      if (j) return j
      await new Promise((r) => setTimeout(r, 5))
    }
    throw Error('no job')
  }
  return { manual, chat, poll, finish, waitJob, key, origin, request, token }
}

test('one-use pairing, separate roles, matching reply only', async (t) => {
  const { chat, poll, finish, waitJob, key, origin, request, token } =
    await setup(t)
  assert.equal((await request('/bridge/poll', key, {}, origin)).status, 401)
  assert.equal((await request('/manage/status', key)).status, 401)
  assert.equal((await request('/v1/quota', token)).status, 401)
  const response = chat()
  const { id, prompt } = await waitJob()
  assert.equal(prompt, 'test')
  assert.equal((await chat()).status, 409)
  assert.equal((await finish({ id: 'other', text: 'wrong' })).status, 409)
  assert.equal(
    (
      await finish({
        id,
        text: 'reply',
        current: { model: 'demo', remaining: 19 },
      })
    ).status,
    200,
  )
  assert.equal(
    (await (await response).json()).choices[0].message.content,
    'reply',
  )
  assert.equal(await poll(), null)
  assert.equal((await finish({ id, text: 'again' })).status, 409)
})
test('refusal and timeout release the pending request', async (t) => {
  const { chat, poll, finish, waitJob } = await setup(t, 350)
  const response = chat()
  const { id } = await waitJob()
  await finish({ id, error: 'rejected' })
  assert.equal((await response).status, 409)
  assert.equal((await chat()).status, 504)
  assert.equal(await poll(), null)
})
test('client disconnect clears pending job', async (t) => {
  const { chat, poll, waitJob } = await setup(t)
  const controller = new AbortController()
  const response = chat(controller.signal)
  await waitJob()
  controller.abort()
  await assert.rejects(response)
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(await poll(), null)
})
