const $ = (id) => document.getElementById(id)
const access = location.hash.slice(1) || sessionStorage.getItem('access')
if (access) sessionStorage.setItem('access', access)
history.replaceState(null, '', '/')
$('base').textContent = location.origin + '/v1'
let code, key
async function api(path, method = 'GET') {
  const r = await fetch('/manage/' + path, {
    method,
    headers: { Authorization: 'Bearer ' + access },
  })
  if (!r.ok) throw Error('请使用启动器打开的控制台，或等待当前请求结束。')
  return r.json()
}
async function update() {
  const s = await api('status')
  code = s.code
  $('pair').disabled = !code
  $('state').textContent = s.waiting
    ? '等待手动发送或学校回复'
    : s.online
      ? '已连接学校 Chatbot'
      : code
        ? '等待扩展配对'
        : '扩展离线，请重新配对'
  $('quota').textContent = s.current
    ? s.current.model + ' · 剩余 ' + s.current.remaining + ' 字'
    : ''
}
function action(fn) {
  return async () => {
    try {
      await fn()
    } catch (e) {
      $('notice').textContent = e.message
    }
  }
}
for (const id of ['pair', 'copy'])
  $(id).onclick = action(async () => {
    const value = id === 'pair' ? code : key
    if (!value) return
    await navigator.clipboard.writeText(value)
    $('notice').textContent = id === 'pair' ? '已复制配对码' : '已复制 API Key'
  })
$('reset').onclick = action(async () => {
  if (confirm('断开扩展并取消当前请求？')) {
    await api('reset', 'POST')
    await update()
  }
})
$('rotate').onclick = action(async () => {
  key = (await api('rotate', 'POST')).key
  $('notice').textContent = '已更换密钥'
})
$('stop').onclick = action(async () => {
  await api('stop', 'POST')
  $('state').textContent = '已停止'
})
action(async () => {
  key = (await api('key')).key
  await update()
  setInterval(action(update), 1500)
})()
