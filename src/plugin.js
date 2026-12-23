import { spawn } from 'node:child_process'
import { accessSync, constants, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const executable = fileURLToPath(new URL('../bin/darwin-arm64/openlist', import.meta.url))
const runner = fileURLToPath(new URL('./runner.js', import.meta.url))

function server({ directory }, options = {}) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') {
    throw Error('OpenList 0.1 仅支持 Apple Silicon Mac')
  }
  const port = Number(options.port ?? 5244)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('端口应为 1 到 65535 的整数')
  try {
    accessSync(executable, constants.X_OK)
  } catch {
    throw Error('缺少可执行的 OpenList，请安装完整发行包或运行 npm run build')
  }

  const cwd = join(directory, 'openlist')
  mkdirSync(cwd, { recursive: true, mode: 0o700 })
  // Let short CLI hosts exit. Only one long-lived host may own this profile's database.
  setTimeout(() => {
    // Magpie may terminate its process group. Give OpenList time to flush SQLite on EOF.
    const child = spawn(
      '/usr/bin/lockf',
      [
        '-k',
        '-s',
        '-t',
        '8',
        'service.lock',
        process.execPath,
        runner,
        executable,
        String(port),
        String(options.openBrowser === true),
      ],
      { cwd, detached: true, stdio: ['pipe', 'ignore', 'inherit'] },
    )
    child.on('error', (err) => console.error('[OpenList]', err.message))
    child.on('exit', (code) => {
      if (code) console.error('[OpenList] 启动器退出，状态码', code, '请检查', cwd)
    })
    // EOF also reaches the runner if Bun is killed without firing an exit hook.
    child.stdin.on('error', () => {})
    child.once('close', () => child.stdin.destroy())
  }, 600).unref()
  return {}
}

export default { id: 'openlist', server }
