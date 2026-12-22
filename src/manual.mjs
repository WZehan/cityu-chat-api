import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
export function createManual(port, timeout = 240000) {
  let pair,
    token,
    origin,
    info,
    last = 0,
    task
  function end(result) {
    if (!task) return
    clearTimeout(task.timer)
    task.resolve(result)
    task = null
  }
  const cancel = () => end({ error: 'Cancelled', status: 409 })
  function reset() {
    cancel()
    pair = randomBytes(16).toString('hex')
    token = origin = info = null
    last = 0
  }
  reset()
  const online = () => !!info && Date.now() - last < 8000
  const status = () => ({
    code: pair ? port + '-' + pair : null,
    online: online(),
    waiting: !!task,
    current: online() ? info.current : null,
  })
  async function handle(req, json, fail) {
    const src = req.headers.origin || ''
    if (!/^chrome-extension:\/\/[a-p]{32}$/.test(src) || req.method !== 'POST')
      return fail(403, 'Extension required')
    const pairing = req.url === '/bridge/pair'
    const secret = pairing ? pair : token
    if (
      !secret ||
      (!pairing && origin !== src) ||
      req.headers.authorization !== 'Bearer ' + secret
    )
      return fail(401, 'Invalid pairing')
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      if ((size += chunk.length) > 1024 * 1024) return fail(413, 'Too large')
      chunks.push(chunk)
    }
    const body = JSON.parse(Buffer.concat(chunks).toString())
    if (secret !== (pairing ? pair : token)) return fail(401, 'Expired pairing')
    if (pairing || req.url === '/bridge/poll') {
      const next = body.info
      if (!next?.current?.model || !Array.isArray(next.models) || !next.stamp)
        return fail(400, 'Missing model')
      if (
        task &&
        (task.job.stamp !== next.stamp || task.job.model !== next.current.model)
      )
        cancel()
      info = next
      last = Date.now()
      if (pairing) {
        token = randomBytes(32).toString('hex')
        origin = src
        pair = null
        return json(200, { token })
      }
      return json(200, { job: task?.job || null })
    }
    if (req.url !== '/bridge/finish' || !task || body.id !== task.job.id)
      return fail(409, 'Expired request')
    if (body.error) end({ error: body.error, status: 409 })
    else if (
      typeof body.text === 'string' &&
      body.text.trim() &&
      body.current?.model === task.job.model &&
      body.current.remaining < task.job.remaining
    ) {
      info.current = body.current
      end({ text: body.text, after: body.current })
    } else return fail(400, 'Missing confirmed reply')
    return json(200, { ok: true })
  }
  async function call({ action, stamp, model, prompt }) {
    if (!online())
      return { error: 'Pair the extension on an open CityU Chatbot page' }
    if (action === 'info') return info
    if (action !== 'send')
      return { error: 'Use /v1/quota for the selected model' }
    if (
      task ||
      stamp !== info.stamp ||
      model !== info.current.model ||
      !(info.current.remaining > 0)
    )
      return { error: 'Check current model and quota', status: 409 }
    return new Promise((resolve) => {
      const job = {
        id: randomUUID(),
        expires: Date.now() + timeout,
        model,
        prompt,
        stamp,
        remaining: info.current.remaining,
      }
      task = {
        job,
        resolve,
        timer: setTimeout(
          () =>
            end({
              status: 504,
              error: 'Timed out. Check the page before retrying.',
            }),
          timeout,
        ),
      }
    })
  }
  return {
    status,
    handle,
    call,
    reset,
    cancel,
    html: readFileSync(new URL('./manual.html', import.meta.url)),
    script: readFileSync(new URL('./manual.js', import.meta.url)),
  }
}
