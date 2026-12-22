// This function is serialized by Playwright. Keep all helpers inside it.
export async function portal({ action, stamp, model, prompt, options = {} }) {
  const fail = (error) => ({ error })
  if (
    location.origin !== 'https://www.cityu.edu.hk' ||
    location.pathname !== '/portal/category/5' ||
    (stamp && stamp !== performance.timeOrigin)
  )
    return fail('Portal page changed. Reconnect locally.')
  const r = document.querySelector('.mod-chatbot-border')
  const input = r?.querySelector('textarea.mod-chatbot-newQuestion')
  const sel = r?.querySelector('select.custom-select')
  if (!input?.getClientRects().length || !sel || input.disabled)
    return fail('Open the signed-in CityUHK Chatbot.')
  const models = [...sel.options].map((o) => ({
    id: o.value,
    name: o.text.trim(),
  }))
  const count = (name) =>
    performance
      .getEntriesByType('resource')
      .filter(
        (e) =>
          e.name.split('?')[0].endsWith('/' + name) && e.responseStatus === 200,
      )
      .at(-1)?.startTime || 0
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
  async function wait(test, ms = 10000) {
    const end = Date.now() + ms
    do {
      if (test()) return true
      await pause(100)
    } while (Date.now() < end)
    return false
  }
  const controls = () =>
    [...r.querySelectorAll('.mod-chatbot-conversation-btn')].filter(
      (x) => x.offsetWidth,
    )
  const style = () =>
    controls()
      .find((x) => x.classList.contains('active'))
      ?.querySelector('input')?.value
  const effort = () => ['low', 'medium', 'high'][Number(style())] ?? null
  function usage() {
    const get = (c) =>
      r.querySelector(c)?.textContent.split(':').slice(1).join(':').trim()
    const number = (c) => Number(get(c)?.replaceAll(',', ''))
    const remaining = number('.widget-chatbot-remain-content')
    const pie = r
      .querySelector('[aria-label^="pie chart"]')
      ?.ariaLabel.match(/Min value is ([\d,]+), max value is ([\d,]+)/)
    const parts = pie?.slice(1).map((x) => Number(x.replaceAll(',', '')))
    const total = parts?.includes(remaining) ? parts[0] + parts[1] : null
    return {
      model: sel.value,
      reasoning_effort: effort(),
      unit: 'portal_words',
      remaining,
      total,
      renew: get('.mod-chatbot-nextupdate-content'),
      last_cost: number('.mod-chatbot-lastwordconsumption-content'),
      history: number('.mod-chatbot-lastconversationincluded-content'),
    }
  }
  if (
    [...document.querySelectorAll('[role="dialog"],.modal.show')].some(
      (d) => d.offsetWidth && d.innerText.includes('Agree and proceed'),
    )
  )
    return fail('Review the Portal disclaimer in Chrome')
  if (action === 'info')
    return { stamp: performance.timeOrigin, models, current: usage() }
  if (input.value || sel.disabled) return fail('Portal busy or draft present')
  async function switchTo(id) {
    if (sel.value === id) return true
    if (input.value || !input.isConnected) return false
    const u = count('getusage'),
      h = count('getchathistory')
    sel.value = id
    sel.dispatchEvent(new Event('change', { bubbles: true }))
    if (
      !(await wait(() => count('getusage') > u && count('getchathistory') > h))
    )
      return false
    await pause(350)
    return sel.value === id && !input.value
  }
  if (action === 'quotas') {
    const original = sel.value,
      data = []
    let error
    try {
      for (const { id } of models) {
        if (!(await switchTo(id))) {
          error = 'Quota refresh not confirmed'
          break
        }
        data.push(usage())
      }
    } finally {
      if (!(await switchTo(original))) error = 'Check selected model in Portal'
    }
    return error ? fail(error) : { data }
  }
  if (action !== 'send' || !models.some((x) => x.id === model))
    return fail('Invalid model')
  if (options.previous && sel.value !== model)
    return fail('Conversation changed')
  if (!(await switchTo(model))) return fail('Model switch not confirmed')
  const last = () =>
    [...r.querySelectorAll('.newConvDiv,.assistantRow,.userRow')].at(-1)
  const clean = () => !last() || last().classList.contains('newConvDiv')
  const ready = () =>
    options.previous ? last()?.dataset?.localTurn === options.previous : clean()
  if (options.previous && !ready()) return fail('Conversation changed')
  if (!ready()) {
    const fresh = r.querySelector('.mod-chatbot-clear')
    if (
      !fresh?.getClientRects().length ||
      fresh.dataset.originalTitle !== 'New conversation'
    )
      return fail('Start a new conversation in Portal')
    fresh.click()
    if (!(await wait(clean, 3000)))
      return fail('New conversation not confirmed')
  }
  if (options.effort && options.effort !== effort()) {
    const target = controls().find(
      (x) =>
        x.querySelector('input')?.value ===
        String(['low', 'medium', 'high'].indexOf(options.effort)),
    )
    if (!target) return fail('Style unavailable')
    target.click()
    if (!(await wait(() => effort() === options.effort, 2000)))
      return fail('Style change not confirmed')
    await pause(200)
  }
  if (!ready() || input.value || sel.value !== model || !input.isConnected)
    return fail('Portal changed')
  const before = usage(),
    c = count('getchatresponse'),
    u = count('getusage')
  if (!(before.remaining > 0)) return fail('No quota available')
  input.focus()
  input.value = prompt
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(
    new KeyboardEvent('keyup', { key: 'Unidentified', bubbles: true }),
  )
  await pause(150)
  const send = [...r.querySelectorAll('button')].find(
    (x) => x.innerText.trim() === 'Send' && x.offsetWidth,
  )
  if (
    !send ||
    send.disabled ||
    input.value !== prompt ||
    sel.value !== model ||
    !ready() ||
    (options.effort && effort() !== options.effort)
  )
    return fail('Send disabled. Check Portal.')
  send.click()
  const finished = await wait(
    () =>
      count('getchatresponse') > c &&
      last()?.classList.contains('assistantRow') &&
      last().querySelector('.contentDiv')?.innerText.trim(),
    85000,
  )
  if (!finished)
    return fail('No confirmed reply. Check Portal before retrying.')
  const row = last()
  if (
    row.previousElementSibling
      ?.querySelector('.userDiv .contentDiv')
      ?.innerText.trim()
      .replace(/\s+/g, ' ') !== prompt.trim().replace(/\s+/g, ' ') ||
    sel.value !== model
  )
    return fail('Conversation changed. Check Portal.')
  const text = row.querySelector('.contentDiv').innerText.trim()
  const updated = await wait(
    () => count('getusage') > u && usage().remaining < before.remaining,
    3500,
  )
  if (options.next) row.dataset.localTurn = options.next
  return { text, before, after: updated ? usage() : null }
}
