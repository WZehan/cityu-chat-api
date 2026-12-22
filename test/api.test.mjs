import test from 'node:test'
import assert from 'node:assert/strict'
import { createBridge } from '../src/api.mjs'

async function fixture(t) {
  const sends = []
  const state = {
    stamp: 1,
    models: [{ id: 'demo' }],
    current: { model: 'demo', remaining: 10 },
  }
  const { server, admin } = createBridge({
    call: async (args) => {
      if (args.action === 'info') return state
      if (args.action === 'quotas') return { data: [state.current] }
      sends.push(args)
      return {
        text: 'reply',
        after: { history: 1, last_cost: 1, remaining: 9 },
      }
    },
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const request = (
    path,
    token,
    body,
    headers = {},
    method = body ? 'POST' : 'GET',
  ) =>
    fetch(url + path, {
      method,
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
        ...headers,
      },
      body: body && JSON.stringify(body),
    })
  const { key } = await (await request('/manage/key', admin)).json()
  const chat = (options) =>
    request('/v1/chat/completions', key, {
      model: 'demo',
      messages: [{ role: 'user', content: 'test' }],
      ...options,
    })
  return { request, key, admin, chat, state, sends }
}

test('local key, browser origin and rotation', async (t) => {
  const { request, key, admin } = await fixture(t)
  assert.equal((await request('/manage/key', key)).status, 401)
  assert.equal((await request('/v1/models', 'wrong')).status, 401)
  assert.equal(
    (await request('/v1/models', key, null, { origin: 'https://example.org' }))
      .status,
    403,
  )
  const { key: next } = await (
    await request('/manage/rotate', admin, {})
  ).json()
  assert.equal((await request('/v1/models', key)).status, 401)
  assert.equal(
    (await (await request('/v1/models', next)).json()).data[0].id,
    'demo',
  )
  assert.equal((await (await request('/v1/quota', next)).json()).remaining, 10)
})

test('new, continue, reject model scans and expire on navigation', async (t) => {
  const { request, key, chat, sends, state } = await fixture(t)
  const first = await chat({ conversation_id: 'new', reasoning_effort: 'high' })
  const id = first.headers.get('x-conversation-id')
  assert.ok(id)
  assert.equal(first.headers.get('x-portal-words-left'), '9')
  assert.equal((await first.json()).choices[0].message.content, 'reply')
  assert.equal(sends[0].options.effort, 'high')
  assert.equal((await request('/v1/quota?all=true', key)).status, 409)
  const stream = await chat({ conversation_id: id, stream: true })
  assert.match(await stream.text(), /reply[\s\S]*data: \[DONE\]/)
  assert.equal(sends[1].options.previous, sends[0].options.next)
  state.stamp++
  assert.equal((await chat({ conversation_id: id })).status, 409)
  assert.equal(
    (await request('/v1/conversation', key, null, {}, 'DELETE')).status,
    200,
  )
  assert.equal((await request('/v1/quota?all=true', key)).status, 200)
  assert.equal(sends.length, 2)
})

test('invalid messages and unavailable login never send', async (t) => {
  const { chat, state, sends } = await fixture(t)
  for (const opts of [
    { model: 'unknown' },
    { messages: [] },
    { reasoning_effort: 'wrong' },
    { tools: [] },
  ]) {
    assert.equal((await chat(opts)).status, 400)
  }
  state.error = 'signed out'
  assert.equal((await chat({})).status, 503)
  assert.equal(sends.length, 0)
})
