// Isolated browser integration check. All school page requests are fulfilled locally.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createBridge } from '../src/api.mjs'
import { portal } from '../src/portal.mjs'

const browser = await chromium.launch({
  channel: 'chrome',
  chromiumSandbox: true,
})
const school = await browser.newPage()
const { server, admin } = createBridge({
  call: (args) => school.evaluate(portal, args),
})
try {
  const html = `<!doctype html><div class="mod-chatbot-border">
  <select class="custom-select"><option value="demo">Demo</option></select>
  <div class="widget-chatbot-remain-content">Quota Left: 20</div>
  <textarea class="mod-chatbot-newQuestion"></textarea>
  <button>Send</button>
  <script>
  document.querySelector('button').onclick=async()=>{
    const field=document.querySelector('textarea')
    const root=document.querySelector('.mod-chatbot-border')
    const row=document.createElement('div')
    row.className='userRow'
    row.innerHTML='<div class="userDiv"><div class="contentDiv"></div></div>'
    row.querySelector('.contentDiv').textContent=field.value
    field.value=''
    root.append(row)
    await fetch('/getchatresponse')
    root.insertAdjacentHTML('beforeend','<div class="assistantRow"><div class="contentDiv">fixture reply</div></div>')
    await fetch('/getusage')
    document.querySelector('.widget-chatbot-remain-content').textContent='Quota Left: 19'
  }
  </script></div>`
  await school.route('**/*', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: route.request().isNavigationRequest() ? html : '',
    }),
  )
  await school.goto('https://www.cityu.edu.hk/portal/category/5')
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const tab = await browser.newPage()
  const url = 'http://127.0.0.1:' + server.address().port
  await tab.goto(url + '/#' + admin)
  await tab.locator('#dot.ok').waitFor({ state: 'attached', timeout: 6000 })
  assert.equal(tab.url(), url + '/')
  await tab.fill('#prompt', 'local check')
  await tab.click('#send')
  await tab.getByText('fixture reply').waitFor({ timeout: 10000 })
  assert.equal(await tab.locator('#answer').innerText(), 'fixture reply')
  console.log('Browser console and isolated chat fixture passed')
} finally {
  server.close()
  await browser.close()
}
