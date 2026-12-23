import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { createServer } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'

const target = resolve(process.env.OPENLIST_PLUGIN_DIR || '.')
function newest(folder, pattern, file = '') {
  const dir = join(homedir(), '.cache/magpie', folder)
  return readdirSync(dir)
    .filter((n) => pattern.test(n))
    .map((n) => join(dir, n, file))
    .filter(existsSync)
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
}
const bun = process.env.MAGPIE_BUN || newest('bun', /^\d+\./, 'magpie-bun')
const host = process.env.MAGPIE_HOST || newest('plugin-host', /^host-.*\.js$/)
const manifest = JSON.parse(readFileSync(join(target, 'package.json')))
const manage = '/@manage'

async function waitFor(check, label, timeout = 12000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (await check()) return
    await sleep(100)
  }
  assert.fail('Timeout: ' + label)
}

async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'openlist magpie-'))
  const data = join(directory, 'openlist')
  const listener = createServer((socket) => socket.destroy())
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const { port } = listener.address()
  const base = 'http://127.0.0.1:' + port
  const hosts = new Set()
  const running = () =>
    fetch(base + '/ping', { signal: AbortSignal.timeout(600) })
      .then((r) => r.text())
      .then((s) => s === 'pong')
      .catch(() => false)
  async function launch(value = port) {
    const proc = spawn(bun, [host], {
      cwd: directory,
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env, OPENLIST_ADMIN_PASSWORD: 'ignored', OPENLIST_ADDR: '0.0.0.0' },
    })
    hosts.add(proc)
    const lines = createInterface({ input: proc.stdout })
    const response = once(lines, 'line', { signal: AbortSignal.timeout(10000) })
    proc.stdin.write(
      JSON.stringify({
        method: 'init',
        id: 1,
        params: {
          directory,
          authPath: join(directory, 'auth.json'),
          plugins: [{ spec: manifest.name, target, path: true, options: { port: value } }],
        },
      }) + '\n',
    )
    const msg = JSON.parse((await response)[0])
    assert.ok(!msg.error, JSON.stringify(msg.error))
    const p = msg.result.plugins[0]
    assert.equal(p.tools?.length || 0, 0)
    return { proc, error: p.error }
  }
  t.after(async () => {
    for (const h of hosts) if (h.exitCode === null && !h.signalCode) h.kill()
    if (listener.listening) listener.close()
    await waitFor(async () => !(await running()), 'cleanup')
    rmSync(directory, { recursive: true, force: true })
  })
  return { launch, data, base, listener, running, port }
}

test(
  'page-free Magpie plugin, official UI, setup persistence, host shutdown and crash',
  { timeout: 60000 },
  async (t) => {
    assert.equal(manifest.magpie.page, undefined)
    const { launch, data, base, listener, running, port } = await fixture(t)
    listener.close()
    const first = await launch()
    assert.ifError(first.error)
    await waitFor(running, 'OpenList start')
    const config = JSON.parse(readFileSync(join(data, 'config.json')))
    assert.equal(config.scheme.address, '127.0.0.1')
    assert.equal(config.scheme.http_port, port)
    assert.equal(config.mcp.enable, false)
    assert.deepEqual(config.cors.allow_origins, [base])
    assert.equal(statSync(data).mode & 0o077, 0)
    for (const path of ['/', manage]) {
      const res = await fetch(base + path)
      assert.equal(res.status, 200)
      const html = await res.text()
      assert.match(html, /name="generator" content="OpenList"/)
      const script = html.match(/<script[^>]*src="([^"]+\.js)"/)?.[1]
      assert.ok(script)
      const url = new URL(script, base)
      assert.equal(url.origin, base)
      const js = await fetch(url)
      assert.match(js.headers.get('content-type'), /javascript/)
      await js.arrayBuffer()
    }
    const initialized = () =>
      fetch(base + '/api/public/init_status')
        .then((r) => r.json())
        .then((r) => r.data.initialized)
    assert.equal(await initialized(), false)
    const result = await fetch(base + '/api/public/init/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'fixture', password: randomUUID() }),
    })
    assert.equal((await result.json()).code, 200)
    assert.equal(await initialized(), true)
    first.proc.stdin.end()
    await waitFor(async () => !(await running()), 'normal stop')
    const log = join(data, 'log', 'log.log')
    await waitFor(() => readFileSync(log, 'utf8').includes('closing db'), 'graceful shutdown')
    const second = await launch()
    assert.ifError(second.error)
    await waitFor(running, 'restart')
    assert.equal(await initialized(), true)
    second.proc.kill('SIGKILL')
    await waitFor(async () => !(await running()), 'abrupt host stop')
    await waitFor(
      () => readFileSync(log, 'utf8').split('closing db').length >= 3,
      'close database after host crash',
    )
  },
)

test('invalid port and occupied listener are left alone', { timeout: 25000 }, async (t) => {
  const { launch, data, listener } = await fixture(t)
  const bad = await launch(65536)
  assert.match(bad.error, /端口/)
  bad.proc.stdin.end()
  const current = await launch()
  assert.ifError(current.error)
  const log = join(data, 'launcher.log')
  await waitFor(() => existsSync(log), 'port conflict report')
  assert.match(readFileSync(log, 'utf8'), /已被占用/)
  assert.equal(existsSync(join(data, 'data.db')), false)
  assert.ok(listener.listening)
  current.proc.stdin.end()
})
