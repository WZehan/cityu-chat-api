import { inspect } from './page.js'
const $ = (id) => document.getElementById(id)
const tabId = Number(location.hash.slice(1))
let token,
  job,
  busy = false,
  phase = 'idle',
  base
async function page(action, request) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: inspect,
    args: [action, request || null],
  })
  if (!result?.result)
    throw Error('请检查已打开的 Chatbot、空白对话、模型、额度及草稿。')
  return result.result
}
async function post(path, body) {
  const res = await fetch(base + '/bridge/' + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
    },
    body: JSON.stringify(body),
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw Error('连接已失效，请检查本地服务及配对码。')
  return res.json()
}
async function clear() {
  if (job) await page('clear', job).catch(() => {})
  job = null
  phase = 'idle'
  $('prompt').textContent = ''
  $('reject').hidden = true
}
async function finish(data) {
  const id = job.id
  await clear()
  await post('finish', { id, ...data })
  $('state').textContent = data.error || '回复已交给本地项目'
}
async function tick() {
  if (busy) return
  busy = true
  try {
    const info = await page('info')
    const { current } = info
    $('meta').textContent =
      (info.models.find((m) => m.id === current.model)?.name || current.model) +
      ' · ' +
      current.remaining +
      ' 字剩余'
    const result = await post('poll', { info })
    if (job && job.id !== result.job?.id) {
      await clear()
      $('state').textContent = '请求已取消或超时，请检查学校页面。'
    }
    if (!result.job) return
    if (!job) {
      job = result.job
      $('prompt').textContent = job.prompt
      await page('draft', job)
      $('state').textContent = '请在学校页面核对草稿，点击 Send 确认发送。'
      $('reject').hidden = false
      phase = 'waiting'
      return
    }
    const status = await page('check', job)
    phase = status.phase
    if (phase === 'sent') {
      $('reject').hidden = true
      $('state').textContent = '已确认，等待学校回复…'
    }
    if (phase === 'done')
      await finish({ text: status.text, current: status.current })
  } catch (e) {
    if (job)
      await finish({
        error: '无法匹配草稿或回复，请检查空白对话、模型和学校页面。',
      }).catch(() => {})
    $('state').textContent = e.message
  } finally {
    busy = false
  }
}
$('connect').onsubmit = async (e) => {
  e.preventDefault()
  if (!e.isTrusted || busy) return
  busy = true
  try {
    const m = $('code')
      .value.trim()
      .match(/^(\d{4,5})-([a-f0-9]{32})$/)
    if (!m) throw Error('请输入控制台配对码，不是 API Key。')
    base = 'http://127.0.0.1:' + m[1]
    token = m[2]
    const info = await page('info')
    token = (await post('pair', { info })).token
    $('code').value = ''
    $('connect').hidden = true
    $('state').textContent = '已连接，等待本地项目发起请求'
    setInterval(tick, 750)
  } catch (e) {
    $('state').textContent = e.message
  } finally {
    busy = false
  }
}
$('reject').onclick = async (e) => {
  if (!e.isTrusted || phase !== 'waiting') return
  while (busy) await new Promise((r) => setTimeout(r, 50))
  if (!job || phase !== 'waiting') return
  busy = true
  try {
    if ((await page('check', job)).phase === 'waiting')
      await finish({ error: '用户拒绝发送' })
  } finally {
    busy = false
  }
}
window.addEventListener('pagehide', () => {
  if (job) void page('clear', job).catch(() => {})
})
