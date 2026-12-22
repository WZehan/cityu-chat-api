const $ = (id) => document.getElementById(id)
const admin = location.hash.slice(1) || sessionStorage.getItem('access')
if (admin) sessionStorage.setItem('access', admin)
history.replaceState(null, '', '/')
let key,
  ready = false,
  working = false
const quotas = new Map()
$('base').textContent = location.origin + '/v1'
function warn(error) {
  $('notice').textContent = error?.message || ''
}
async function request(path, body) {
  const token = path.startsWith('/manage/') ? admin : key
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json()
  if (!res.ok)
    throw Object.assign(Error(json.error.message), { status: res.status })
  return json
}
function showKey(value) {
  key = value
  $('key').textContent = 'sk-local-••••••' + key.slice(-6)
}
for (const [id, read] of [
  ['copyBase', () => $('base').textContent],
  ['copyKey', () => key],
]) {
  $(id).onclick = async () => {
    try {
      await navigator.clipboard.writeText(read())
      $(id).textContent = '已复制'
      setTimeout(() => ($(id).textContent = '复制'), 1600)
    } catch {
      warn(Error('剪贴板不可用，请检查浏览器授权。'))
    }
  }
}
function render(rows) {
  for (const q of rows) quotas.set(q.model, q)
  $('quotas').replaceChildren()
  for (const q of quotas.values()) {
    const el = document.createElement('div')
    el.className = 'progress'
    const bar = document.createElement('progress')
    if (q.total) {
      bar.max = q.total
      bar.value = q.remaining
    } else bar.hidden = true
    const line = document.createElement('small')
    line.textContent =
      (q.remaining?.toLocaleString() ?? '—') +
      (q.total ? ' / ' + q.total.toLocaleString() : '') +
      ' 字剩余'
    el.append(q.model, bar, line)
    $('quotas').append(el)
  }
}
function buttons() {
  for (const id of ['model', 'send', 'refresh', 'effort'])
    $(id).disabled = !ready || working
  $('rotate').disabled = working
}
async function check() {
  if (working || !key) return
  try {
    const q = await request('/v1/quota')
    if (!ready) {
      const list = await request('/v1/models')
      $('model').replaceChildren(
        ...list.data.map((m) => new Option(m.name + ' · ' + m.id, m.id)),
      )
      $('model').value = q.model
      warn()
    }
    ready = true
    $('state').textContent = '已连接学校 Chatbot'
    $('hint').textContent =
      '保留学校标签页。使用 API 时请勿同时在网页中发送消息。'
    $('dot').className = 'ok'
    render([q])
  } catch (e) {
    if (e.status === 409) return
    ready = false
    quotas.clear()
    $('quotas').replaceChildren()
    $('dot').className = ''
    $('state').textContent = '等待连接学校 Chatbot'
    $('hint').textContent =
      '打开 Portal 登录，进入 Chat Now 并检查页面提示。只在学校网站输入账号和密码。'
    if (e.status !== 503) warn(e)
  } finally {
    buttons()
  }
}
function action(fn) {
  return async () => {
    if (working) return
    warn()
    working = true
    buttons()
    try {
      await fn()
    } catch (e) {
      warn(e)
    } finally {
      working = false
      buttons()
    }
  }
}
$('portal').onclick = action(() => request('/manage/open', {}))
$('rotate').onclick = action(async () => {
  if (confirm('旧密钥和续聊 ID 将立即失效。继续吗？'))
    showKey((await request('/manage/rotate', {})).key)
})
$('stop').onclick = async () => {
  if (confirm('结束服务并关闭独立 Chrome 窗口？'))
    await request('/manage/stop', {}).catch(warn)
}
$('refresh').onclick = action(async () =>
  render((await request('/v1/quota?all=true')).data),
)
$('send').onclick = action(async () => {
  const content = $('prompt').value.trim()
  if (!content) throw Error('请输入问题。')
  $('answer').textContent = ''
  $('result').textContent = '等待学校回复…'
  try {
    const reply = await request('/v1/chat/completions', {
      model: $('model').value,
      messages: [{ role: 'user', content }],
      reasoning_effort: $('effort').value || undefined,
    })
    $('answer').textContent = reply.choices[0].message.content
    $('result').textContent = '已收到回复'
  } catch (e) {
    $('result').textContent = '请先检查学校页面再重试'
    throw e
  }
})
async function init() {
  if (!admin) throw Error('请使用启动器打开的专用控制台。')
  showKey((await request('/manage/key')).key)
  await check()
  setInterval(() => {
    if (!document.hidden) check()
  }, 5000)
}
init().catch(warn)
