import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const portable = process.platform === 'win32' && fs.existsSync('runtime/parser.exe')
export const binary = join(
  portable ? 'runtime' : '.data',
  process.platform === 'win32' ? 'parser.exe' : 'parser',
)
fs.mkdirSync('.data', { recursive: true })
if (
  !portable &&
  (!fs.existsSync(binary) ||
    ['parser/main.go', 'parser/archive.go', 'parser/voice.go', 'go.mod', 'go.sum'].some(
      (f) => fs.statSync(f).mtimeMs > fs.statSync(binary).mtimeMs,
    ))
) {
  execFileSync('go', ['build', '-o', binary, './parser'], { stdio: 'inherit' })
}
