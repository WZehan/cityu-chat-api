import { createBridge } from './api.mjs'
import { createManual } from './manual.mjs'
import { spawn } from 'node:child_process'
const port = Number(process.env.CITYU_PORT || 8787)
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error('Invalid CITYU_PORT')
const manual = createManual(port)
function stop() {
  manual.reset()
  server.close()
  server.closeAllConnections()
}
const { server, admin } = createBridge({ manual, call: manual.call, stop })
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
server.once('error', () => {
  console.error('端口占用，请检查 CITYU_PORT')
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + port
  console.log('CityU 手动确认版 · ' + url + '/v1 · Ctrl+C 停止')
  const page = url + '/#' + admin
  const cmd =
    process.platform === 'darwin'
      ? 'open'
      : process.platform === 'win32'
        ? 'rundll32.exe'
        : 'xdg-open'
  const args =
    process.platform === 'win32'
      ? ['url.dll,FileProtocolHandler', page]
      : [page]
  spawn(cmd, args, { stdio: 'ignore' }).on('error', () =>
    console.error('无法打开默认浏览器'),
  )
})
