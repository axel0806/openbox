import { copyFileSync, cpSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
const dir = '.work/pages/viewer/'
cpSync('web-assets', dir + 'parser', { recursive: true })
copyFileSync('server/example.json.gz', dir + 'parser/example.bin')
cpSync('site', '.work/pages', { recursive: true })
copyFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  '.work/pages/inter.woff2',
)
copyFileSync('node_modules/@fontsource-variable/inter/LICENSE', '.work/pages/INTER-LICENSE.txt')
writeFileSync('.work/pages/.nojekyll', '')
const version = createHash('sha256')
const paths = readdirSync(dir, { recursive: true })
  .filter((p) => statSync(dir + p).isFile() && p !== 'sw.js')
  .sort()
for (const path of paths) version.update(path).update(readFileSync(dir + path))
const manifest = paths.map((p) => './' + p.replaceAll('\\', '/'))
writeFileSync(
  dir + 'sw.js',
  'const files=' +
    JSON.stringify(manifest) +
    ',cacheName="openbox-app-' +
    version.digest('hex').slice(0, 16) +
    '"\n' +
    readFileSync('server/offline-worker.js', 'utf8'),
)
