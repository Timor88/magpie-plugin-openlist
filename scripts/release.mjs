import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
const { name, version } = JSON.parse(readFileSync('package.json'))
const filename = name + '-' + version + '-darwin-arm64.zip'
mkdirSync('release', { recursive: true })
const stage = mkdtempSync('release/stage-')
try {
  const folder = join(stage, 'openlist')
  for (const file of [
    'package.json',
    'LICENSE',
    'README.md',
    'src',
    'tests',
    'scripts',
    'bin/darwin-arm64/openlist',
  ]) {
    cpSync(file, join(folder, file), { recursive: true })
  }
  execFileSync('zip', ['-qrX', filename, 'openlist', '-x', '*/.DS_Store'], { cwd: stage })
  const output = resolve('release', filename)
  renameSync(join(stage, filename), output)
  const sha = createHash('sha256').update(readFileSync(output)).digest('hex')
  writeFileSync(output + '.sha256', sha + '  ' + filename + '\n')
  console.log(output, sha)
} finally {
  rmSync(stage, { recursive: true, force: true })
}
