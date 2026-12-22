import { chromium } from 'playwright-core'
import { createBridge } from './api.mjs'
import { portal } from './portal.mjs'

const port = Number(process.env.CITYU_PORT || 8787)
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error('CITYU_PORT must be 1024–65535')
const base = 'http://127.0.0.1:' + port
const address = 'https://www.cityu.edu.hk/portal/category/5'
let browser,
  context,
  consoleTab,
  school,
  closing = false
async function stop() {
  if (closing) return
  closing = true
  server.close()
  server.closeAllConnections()
  await browser?.close().catch(() => {})
}
async function openPortal() {
  if (!school || school.isClosed()) {
    school = await context.newPage()
    await school.addInitScript(() =>
      performance.setResourceTimingBufferSize(5000),
    )
    await school
      .goto(address, { waitUntil: 'commit', timeout: 25000 })
      .catch(() => {})
  }
  await school.bringToFront()
}
async function call(args) {
  if (!school || school.isClosed() || school.url().split(/[?#]/)[0] !== address)
    return { error: 'Please open Chat Now in the dedicated Portal tab.' }
  return school.evaluate(portal, args)
}
const { server, admin } = createBridge({ call, openPortal, stop })
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
try {
  await new Promise((ok, bad) =>
    server.once('error', bad).listen(port, '127.0.0.1', ok),
  )
  browser = await chromium.launch({
    channel: 'chrome',
    headless: false,
    chromiumSandbox: true,
  })
  browser.once('disconnected', stop)
  context = await browser.newContext({ viewport: null })
  consoleTab = await context.newPage()
  consoleTab.once('close', stop)
  await consoleTab.goto(base + '/#' + admin)
  console.log(
    'CityU Chat API · ' + base + '/v1\n关闭控制台标签页或按 Ctrl+C 停止。',
  )
} catch (e) {
  console.error(
    e.code === 'EADDRINUSE'
      ? '端口占用。请关闭旧服务或设置 CITYU_PORT。'
      : '启动失败。请确认已安装 Google Chrome 且系统允许启动浏览器。',
  )
  process.exitCode = 1
  await stop()
}
