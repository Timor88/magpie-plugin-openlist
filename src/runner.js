import { spawn } from 'node:child_process'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'

const [executable, portText, openBrowser] = process.argv.slice(2)
const port = Number(portText)
const address = '127.0.0.1'
const origin = 'http://' + address + ':' + port
let service
let stopping = false

function stop() {
  if (stopping) return
  stopping = true
  if (service && service.exitCode === null && service.signalCode === null) {
    service.kill('SIGTERM')
    setTimeout(() => service.kill('SIGKILL'), 5000).unref()
  }
  process.stdin.pause()
}

process.on('SIGTERM', stop)
process.on('SIGINT', stop)
process.stdin.on('end', stop).on('error', stop).resume()
process.umask(0o077)

function configure() {
  const config = existsSync('config.json') ? JSON.parse(readFileSync('config.json', 'utf8')) : {}
  // OpenList fills in missing defaults. Keep user settings outside the local listeners.
  config.scheme = {
    ...config.scheme,
    address,
    http_port: port,
    https_port: -1,
    force_https: false,
    unix_file: '',
  }
  for (const key of ['s3', 'ftp', 'sftp', 'mcp']) config[key] = { ...config[key], enable: false }
  config.cors = { ...config.cors, allow_origins: [origin] }
  writeFileSync('config.json.tmp', JSON.stringify(config, null, 2), { mode: 0o600 })
  renameSync('config.json.tmp', 'config.json')
}

async function checkPort() {
  const probe = createServer()
  await new Promise((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(port, address, () => probe.close(resolve))
  })
}

function status(message) {
  writeFileSync('launcher.log', new Date().toISOString() + ' ' + message + '\n')
  console.error('[OpenList]', message)
}

async function run() {
  // A second host can disappear while lockf is waiting for the previous one.
  await sleep(50)
  if (stopping) return
  await checkPort()
  if (stopping) return
  configure()
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('OPENLIST_')),
  )
  service = spawn(executable, ['server', '--data', '.'], { env, stdio: 'ignore' })
  service.once('error', (err) => {
    status('无法启动 OpenList，' + err.code)
    stop()
  })
  service.once('exit', (code, signal) => {
    if (!stopping) status('OpenList 意外退出，' + (signal || code) + '。请检查 log/log.log')
    stop()
  })
  const deadline = Date.now() + 30000
  while (!stopping && Date.now() < deadline) {
    await sleep(200)
    if (stopping) return
    const result = await fetch(origin + '/ping', {
      redirect: 'error',
      signal: AbortSignal.timeout(800),
      proxy: null,
    })
      .then((res) => res.text())
      .catch(() => '')
    if (result !== 'pong' || stopping) continue
    status('服务已就绪 ' + origin)
    if (openBrowser === 'true') {
      const browser = spawn('/usr/bin/open', [origin + '/'], { stdio: 'ignore' })
      browser.on('error', () => status('请手动打开 ' + origin))
      browser.on('exit', (code) => {
        if (code) status('请手动打开 ' + origin)
      })
    }
    return
  }
  if (!stopping) status('服务启动超过 30 秒，请检查 log/log.log')
}

try {
  await run()
} catch (err) {
  status(
    err.code === 'EADDRINUSE'
      ? '端口 ' + port + ' 已被占用，请在插件选项中修改 port'
      : '启动失败，请检查配置和目录权限。' + (err.code || err.name),
  )
  stop()
  process.exitCode = 1
}
