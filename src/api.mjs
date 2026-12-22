import { createServer } from 'node:http'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'

const secret = () => randomBytes(32).toString('hex')

function matches(value, token) {
  const a = Buffer.from(value || ''),
    b = Buffer.from('Bearer ' + token)
  return a.length === b.length && timingSafeEqual(a, b)
}

// One browser window, one in-flight operation and at most one active conversation.
export function createBridge({ call, openPortal, stop, manual }) {
  const html =
    manual?.html || readFileSync(new URL('./index.html', import.meta.url))
  const script =
    manual?.script || readFileSync(new URL('./console.js', import.meta.url))
  const admin = secret()
  let key = 'sk-local-' + secret(),
    active = null,
    busy = false
  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    )
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const json = (status, value) =>
      res
        .writeHead(status, {
          'content-type': 'application/json; charset=utf-8',
        })
        .end(JSON.stringify(value))
    const fail = (status, message) =>
      json(status, { error: { message, type: 'local_bridge_error' } })
    if (manual && req.url.startsWith('/bridge/') && req.headers.host === host) {
      try {
        await manual.handle(req, json, fail)
      } catch {
        if (!res.headersSent) fail(400, 'Invalid bridge request')
      }
      return
    }
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)
    )
      return fail(403, 'Local requests only')
    const route = req.method + ' ' + req.url
    if (route === 'GET /')
      return res
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(html)
    if (route === 'GET /console.js')
      return res
        .writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' })
        .end(script)
    const management = req.url.startsWith('/manage/')
    if (!matches(req.headers.authorization, management ? admin : key))
      return fail(401, 'Invalid or expired local key')
    if (manual && route === 'GET /manage/status')
      return json(200, manual.status())
    if (manual && route === 'POST /manage/reset') {
      manual.reset()
      return json(200, manual.status())
    }
    if (manual && route === 'POST /manage/open')
      return fail(404, 'Open the extension from your Chatbot tab')
    if (route === 'GET /manage/key') return json(200, { key })
    if (busy) return fail(409, 'One request is already running')
    busy = true
    try {
      if (route === 'POST /manage/stop') {
        res.once('finish', () => void stop())
        return json(200, { ok: true })
      }
      if (route === 'POST /manage/rotate') {
        key = 'sk-local-' + secret()
        active = null
        return json(200, { key })
      }
      if (route === 'POST /manage/open') {
        await openPortal()
        return json(200, { ok: true })
      }
      if (route === 'DELETE /v1/conversation') {
        active = null
        return json(200, { released: true })
      }
      if (
        ![
          'GET /v1/models',
          'GET /v1/quota',
          'GET /v1/quota?all=true',
          'POST /v1/chat/completions',
        ].includes(route)
      )
        return fail(404, 'Unknown path')
      if (route === 'GET /v1/quota?all=true') {
        if (active) return fail(409, 'Release the active conversation first')
        const data = await call({ action: 'quotas' })
        return data.error ? fail(503, data.error) : json(200, data)
      }
      let body
      if (req.method === 'POST') {
        if (
          !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')
        )
          return fail(415, 'Expected application/json')
        const parts = []
        let size = 0
        for await (const chunk of req) {
          if ((size += chunk.length) > 65536)
            return fail(413, 'Request too large')
          parts.push(chunk)
        }
        try {
          body = JSON.parse(Buffer.concat(parts).toString())
        } catch {
          return fail(400, 'Invalid JSON')
        }
      }
      const info = await call({ action: 'info' })
      if (info.error) return fail(503, info.error)
      if (route === 'GET /v1/models')
        return json(200, {
          object: 'list',
          data: info.models.map((m) => ({
            ...m,
            object: 'model',
            created: 0,
            owned_by: 'portal',
          })),
        })
      if (route === 'GET /v1/quota') return json(200, info.current)
      const {
        model,
        messages,
        stream = false,
        reasoning_effort: effort,
        conversation_id: conversation,
      } = body || {}
      if (effort !== undefined && !['low', 'medium', 'high'].includes(effort))
        return fail(400, 'Use low, medium or high')
      if (
        conversation !== undefined &&
        conversation !== 'new' &&
        (!active ||
          active.id !== conversation ||
          active.model !== model ||
          active.stamp !== info.stamp)
      )
        return fail(409, 'Unknown, expired or mismatched conversation')
      const prompt = messages?.[0]?.content
      if (
        !info.models.some((m) => m.id === model) ||
        !Array.isArray(messages) ||
        messages.length !== 1 ||
        messages[0]?.role !== 'user' ||
        typeof prompt !== 'string' ||
        !prompt.trim() ||
        prompt.length > 8000 ||
        typeof stream !== 'boolean' ||
        Object.keys(body).some(
          (k) =>
            ![
              'model',
              'messages',
              'stream',
              'conversation_id',
              'reasoning_effort',
            ].includes(k),
        )
      )
        return fail(
          400,
          'Expected one user text message, a listed model, and optional stream, reasoning_effort or conversation_id',
        )
      if (manual) {
        if (conversation !== undefined || effort !== undefined)
          return fail(
            400,
            'Use Portal controls for style and a blank conversation',
          )
        if (model !== info.current.model)
          return fail(409, 'Select this model in Portal before submitting')
        if (res.destroyed) return
        res.once('close', () => {
          if (!res.writableEnded) manual.cancel()
        })
      }
      const id = conversation === 'new' ? randomUUID() : conversation
      const next = id ? randomUUID() : undefined
      const previous =
        conversation && conversation !== 'new' ? active.turn : undefined
      active = null
      const result = await call({
        action: 'send',
        stamp: info.stamp,
        model,
        prompt,
        options: { effort, previous, next },
      })
      if (!result.text)
        return fail(
          result.status ||
            (result.error === 'Conversation changed' ? 409 : 502),
          result.error || 'No reply',
        )
      if (id) {
        active = { id, turn: next, model, stamp: info.stamp }
        res.setHeader('X-Conversation-Id', id)
      }
      if (result.before?.reasoning_effort)
        res.setHeader('X-Reasoning-Effort', result.before.reasoning_effort)
      if (result.after) {
        if (result.after.history != null)
          res.setHeader('X-Portal-History', String(result.after.history))
        res.setHeader('X-Portal-Cost', String(result.after.last_cost))
        res.setHeader('X-Portal-Words-Left', String(result.after.remaining))
      }
      const base = {
        conversation_id: id,
        id: 'chatcmpl-' + randomUUID(),
        model,
        created: Math.floor(Date.now() / 1000),
      }
      const message = { role: 'assistant', content: result.text }
      if (!stream)
        return json(200, {
          ...base,
          object: 'chat.completion',
          choices: [{ index: 0, message, finish_reason: 'stop' }],
        })
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
      for (const [delta, finish_reason] of [
        [message, null],
        [{}, 'stop'],
      ])
        res.write(
          'data: ' +
            JSON.stringify({
              ...base,
              object: 'chat.completion.chunk',
              choices: [{ index: 0, delta, finish_reason }],
            }) +
            '\n\n',
        )
      res.end('data: [DONE]\n\n')
    } catch {
      if (!res.headersSent)
        fail(503, 'Check the Portal window before retrying.')
    } finally {
      busy = false
    }
  })
  return { server, admin }
}
