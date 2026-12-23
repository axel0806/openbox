import { execFileSync } from 'node:child_process'
import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'
mkdirSync('.work', { recursive: true })
const root = execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim()
execFileSync('go', ['build', '-trimpath', '-ldflags', '-s -w', '-o', '.work/parser.wasm', './parser'], {
  env: { ...process.env, GOOS: 'js', GOARCH: 'wasm' },
  stdio: 'inherit',
})
copyFileSync(join(root, 'lib/wasm/wasm_exec.js'), 'web-assets/wasm_exec.js')
copyFileSync(join(root, 'LICENSE'), 'web-assets/GO-LICENSE.txt')
writeFileSync('web-assets/parser.bin', gzipSync(readFileSync('.work/parser.wasm'), { level: 9 }))
