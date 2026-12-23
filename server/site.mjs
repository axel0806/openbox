import { copyFileSync, cpSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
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

const sample = JSON.parse(gunzipSync(readFileSync('server/example.json.gz')))
const round = sample.Rounds[5]
const meta = JSON.parse(readFileSync('src/maps.json'))[sample.Map]
const frames = round.Frames.filter((_, i) => i % 2 === 0).map((f) => [
  f.Time,
  ...f.P.map((p) =>
    p.HP > 0
      ? [Math.round((p.X - meta.pos_x) / meta.scale), Math.round((meta.pos_y - p.Y) / meta.scale)]
      : null,
  ),
])
writeFileSync('.work/pages/round.json', JSON.stringify({ frames, names: round.Players, ct: round.CT }))
