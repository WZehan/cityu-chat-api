// Serialized into the selected tab's isolated world. Never press Send.
export function inspect(action, job) {
  if (
    location.origin !== 'https://www.cityu.edu.hk' ||
    location.pathname !== '/portal/category/5'
  )
    throw Error('请在学校 Chatbot 标签页点击扩展图标')
  const root = document.querySelector('.mod-chatbot-border')
  const input = root?.querySelector('textarea.mod-chatbot-newQuestion')
  const select = root?.querySelector('select.custom-select')
  if (!root?.getClientRects().length || !select || !input)
    throw Error('请在 Portal 打开 Chat Now')
  const model = select.value
  const num = (cls) =>
    Number(
      root
        .querySelector(cls)
        ?.textContent.split(':')
        .at(-1)
        .replaceAll(',', '')
        .trim(),
    )
  const current = {
    model,
    remaining: num('.widget-chatbot-remain-content'),
    last_cost: num('.mod-chatbot-lastwordconsumption-content'),
    unit: 'portal_words',
  }
  const info = {
    stamp: performance.timeOrigin,
    current,
    models: [...select.options].map((o) => ({
      id: o.value,
      name: o.text.trim(),
    })),
  }
  if (action === 'info') return info
  const key = '__cityuManualV2'
  let task = globalThis[key]
  const rows = () => [
    ...root.querySelectorAll('.userRow,.assistantRow,.newConvDiv'),
  ]
  const send = () =>
    [...root.querySelectorAll('button')].find(
      (b) => b.innerText.trim() === 'Send' && b.offsetWidth,
    )
  function set(value) {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Unidentified', bubbles: true }),
    )
  }
  if (action === 'clear') {
    if (task?.id === job.id) task.cleanup()
    return true
  }
  if (action === 'draft') {
    if (
      task ||
      job.stamp !== info.stamp ||
      model !== job.model ||
      !input.getClientRects().length ||
      input.disabled ||
      input.value ||
      select.disabled ||
      !(current.remaining > 0) ||
      !send()
    )
      throw Error('请检查网页模型、额度、已有草稿和登录状态')
    if (
      [...document.querySelectorAll('[role="dialog"],.modal.show')].some(
        (d) => d.offsetWidth && d.innerText.includes('Agree and proceed'),
      )
    )
      throw Error('请先阅读学校页面提示')
    const before = rows()
    const last = before.at(-1)
    if (last && !last.classList.contains('newConvDiv'))
      throw Error('请先在学校页面新建空白对话')
    const controller = new AbortController()
    task = globalThis[key] = {
      id: job.id,
      old: new Set(before),
      root,
      input,
      phase: 'waiting',
      cleanup() {
        controller.abort()
        delete globalThis[key]
        if (task.phase === 'waiting' && input.value === job.prompt) set('')
      },
    }
    document.addEventListener(
      'click',
      (e) => {
        if (!send()?.contains(e.target) || task.phase !== 'waiting') return
        if (
          !e.isTrusted ||
          Date.now() >= job.expires ||
          input.value !== job.prompt ||
          select.value !== job.model ||
          rows().at(-1) !== last ||
          document.visibilityState !== 'visible'
        ) {
          task.phase = 'invalid'
          return
        }
        task.phase = 'sent'
        task.clicked = Date.now()
      },
      { capture: true, signal: controller.signal },
    )
    set(job.prompt)
    if (input.value !== job.prompt) {
      task.cleanup()
      throw Error('草稿不匹配')
    }
    return { phase: 'waiting' }
  }
  if (
    !task ||
    task.id !== job.id ||
    root !== task.root ||
    input !== task.input ||
    model !== job.model ||
    task.phase === 'invalid'
  )
    throw Error('页面已变更')
  if (task.phase === 'waiting') {
    if (input.value !== job.prompt) throw Error('草稿已更改')
    return { phase: 'waiting' }
  }
  const added = rows().filter((x) => !task.old.has(x))
  const norm = (s) => s?.trim().replace(/\s+/g, ' ')
  if (added.length > 2 || added.some((x) => x.classList.contains('newConvDiv')))
    throw Error('对话已变更')
  if (added.length === 2) {
    const [q, a] = added
    if (
      !q.classList.contains('userRow') ||
      !a.classList.contains('assistantRow') ||
      norm(q.querySelector('.contentDiv')?.innerText) !== norm(job.prompt)
    )
      throw Error('回复与草稿不匹配')
    const text = a.querySelector('.contentDiv')?.innerText.trim()
    if (text && text !== task.text) {
      task.text = text
      task.updated = Date.now()
    }
    if (
      text &&
      Date.now() - task.updated >= 1300 &&
      current.remaining < job.remaining &&
      !input.disabled
    )
      return { phase: 'done', text, current }
  }
  return { phase: 'sent' }
}
