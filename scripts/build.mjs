import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const name = 'openlist-darwin-arm64.tar.gz'
const version = 'v4.2.10'
const url = 'https://github.com/OpenListTeam/OpenList/releases/download/' + version + '/' + name
const archiveDigest = '160f22aba518107bc4523c4b1a27afb6af3b00aed9870ea37505ebca2d4b8ccc'
const binaryDigest = '1074f277e890917e73d6058e91e241b51c42e0d7d5f3c30724a362bd3800dbcd'
const dest = 'bin/darwin-arm64'
const binary = join(dest, 'openlist')

async function matches(file, expected) {
  if (!existsSync(file)) return false
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex') === expected
}

mkdirSync(dest, { recursive: true })
mkdirSync('.cache', { recursive: true })
if (!(await matches(binary, binaryDigest))) {
  const tmp = mkdtempSync('.cache/build-')
  try {
    const archive = join('.cache', name)
    if (!(await matches(archive, archiveDigest))) {
      const download = join(tmp, name)
      execFileSync(
        'curl',
        [
          '--fail',
          '--location',
          '--proto',
          '=https',
          '--retry',
          '2',
          '--max-time',
          '300',
          '--output',
          download,
          url,
        ],
        { stdio: 'inherit' },
      )
      if (!(await matches(download, archiveDigest))) throw Error('官方压缩包 SHA-256 不匹配')
      renameSync(download, archive)
    }
    execFileSync('tar', ['-xzf', archive, '-C', tmp, 'openlist'])
    const extracted = join(tmp, 'openlist')
    if (!(await matches(extracted, binaryDigest))) throw Error('OpenList 程序 SHA-256 不匹配')
    renameSync(extracted, binary)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
console.log('OpenList', version, 'darwin-arm64 SHA-256 OK')
