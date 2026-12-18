import fs from 'node:fs'
import { join, resolve, extname, basename } from 'node:path'
import { createServer } from 'node:http'
import { randomUUID, createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip, createZstdDecompress } from 'node:zlib'
import { homedir } from 'node:os'
import { binary } from './build.mjs'
import { sync, autoSync } from './faceit.mjs'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 5274)
const cs = resolve(
  process.env.CS2_DIR ||
    'C:/Program Files (x86)/Steam/steamapps/common/Counter-Strike Global Offensive/game/csgo',
)
const inbox = resolve('.data/demos')
const comms = join(process.env.LOCALAPPDATA || homedir(), 'Openbox', 'Recordings')
for (const d of [inbox, '.data/cache']) fs.mkdirSync(d, { recursive: true })
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 20)
const cache = (id) => '.data/cache/v4-' + id + '.json.gz'
const files = new Map()
function list(dir, pattern) {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((x) => x.isFile() && pattern.test(x.name))
    .map((x) => join(dir, x.name))
}
function library() {
  files.clear()
  const demos = []
  for (const dir of new Set(
    [cs, join(cs, 'replays'), inbox, process.env.DEMO_DIR && resolve(process.env.DEMO_DIR)].filter(Boolean),
  )) {
    for (const file of list(dir, /\.dem$/i)) {
      const { mtimeMs, size } = fs.statSync(file)
      const id = hash(file + ':' + mtimeMs + ':' + size)
      const name = basename(file).replace(/^[\da-f]{8}--/, '')
      if (dir === join(cs, 'replays') && /^openbox-[a-f0-9]{20}\.dem$/i.test(name)) continue
      files.set(id, file)
      demos.push({
        id,
        name,
        mtimeMs,
        size,
        source: /esea/i.test(name)
          ? 'ESEA'
          : /faceit/i.test(name)
            ? 'FACEIT'
            : dir === inbox
              ? 'Imported'
              : 'Local',
        cached: fs.existsSync(cache(id)),
      })
    }
  }
  demos.sort((a, b) => b.mtimeMs - a.mtimeMs)
  demos.push({ id: 'example', name: 'North vs Apex · Mirage', source: 'Example', cached: true })
  return demos
}
const pending = new Map()
async function parse(id) {
  if (id === 'example') return 'server/example.json.gz'
  const file = files.get(id)
  if (!file) throw Error('Demo unavailable. Refresh the library.')
  const out = cache(id)
  if (fs.existsSync(out)) return out
  if (!pending.has(id))
    pending.set(
      id,
      (async () => {
        const raw = out + '.raw'
        try {
          await promisify(execFile)(binary, [file, raw], { windowsHide: true, timeout: 240000 })
          await pipeline(
            fs.createReadStream(raw),
            createGzip({ level: 2 }),
            fs.createWriteStream(out + '.tmp'),
          )
          fs.renameSync(out + '.tmp', out)
          return out
        } catch (err) {
          console.error(err.message)
          throw Error('Could not read this recording. Use a complete CS2 server demo with finished rounds.')
        } finally {
          fs.rmSync(raw, { force: true })
          fs.rmSync(out + '.tmp', { force: true })
          pending.delete(id)
        }
      })(),
    )
  return pending.get(id)
}
async function store(input, file, name) {
  const temp = file + '.' + randomUUID() + '.part'
  const decompress = /\.gz$/i.test(name)
    ? [createGunzip()]
    : /\.zst$/i.test(name)
      ? [createZstdDecompress()]
      : []
  try {
    await pipeline(
      input,
      ...decompress,
      async function* (chunks) {
        let n = 0
        for await (const chunk of chunks) {
          n += chunk.length
          if (n > 2 * 1024 ** 3) throw Error('Demo exceeds 2 GB')
          yield chunk
        }
      },
      fs.createWriteStream(temp),
    )
    const fd = fs.openSync(temp, 'r'),
      magic = Buffer.alloc(8)
    try {
      fs.readSync(fd, magic)
    } finally {
      fs.closeSync(fd)
    }
    if (magic.toString() !== 'PBDEMS2\0') throw Error('This is not a CS2 .dem recording.')
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}
async function importArchive(req, name) {
  const dir = await fs.promises.mkdtemp(join(resolve('.data'), 'unpack-'))
  const input = join(dir, 'archive')
  const targets = []
  try {
    const decompress = /\.zst$/i.test(name) ? [createZstdDecompress()] : []
    await pipeline(
      req,
      ...decompress,
      async function* (chunks) {
        let total = 0,
          head = Buffer.alloc(0)
        let limit = /\.dem\.zst$/i.test(name) ? 2 : 4
        for await (const buf of chunks) {
          total += buf.length
          if (head.length < 8) {
            head = Buffer.concat([head, buf.subarray(0, 8 - head.length)])
            if (head.toString() === 'PBDEMS2\0') limit = 2
          }
          if (total > limit * 1024 ** 3)
            throw Error(limit === 2 ? 'Demo exceeds 2 GB' : 'Archive exceeds 4 GB.')
          yield buf
        }
      },
      fs.createWriteStream(input),
    )
    const { stdout } = await promisify(execFile)(binary, ['--extract', input, dir, name], {
      windowsHide: true,
      timeout: 240000,
    })
    const names = JSON.parse(stdout)
    for (const [index, entry] of names.entries()) {
      const file = join(dir, String(index))
      if (fs.statSync(file).size > 2 * 1024 ** 3) throw Error('Demo exceeds 2 GB')
      const dest = join(
        inbox,
        randomUUID().slice(0, 8) + '--' + entry.replace(/[^a-z0-9_.-]/gi, '_').slice(-140),
      )
      await fs.promises.rename(file, dest)
      targets.push(dest)
    }
    return targets
  } catch (err) {
    for (const file of targets) await fs.promises.rm(file, { force: true })
    const detail = err.stderr?.trim() || err.message
    if (detail === 'This is not a CS2 .dem recording.') throw Error(detail)
    throw Error(
      'Could not import archive. ' +
        (detail.length < 120 ? detail : 'Choose a complete, unencrypted archive.'),
    )
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true })
  }
}
autoSync(inbox, store)
const vite = dev
  ? await (
      await import('vite')
    ).createServer({
      server: {
        middlewareMode: true,
        fs: { deny: ['**/.data/**', '**/.work/**', '**/.env*', '**/.git/**', '**/*.{crt,pem}'] },
      },
      appType: 'spa',
    })
  : null
const server = createServer(async (req, res) => {
  const send = (data, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  const stream = (file, type, headers = {}) => {
    res.writeHead(200, { 'Content-Type': type, ...headers })
    fs.createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res)
  }
  try {
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host))
      return send({ error: 'Local access only' }, 403)
    const url = new URL(req.url, 'http://' + req.headers.host),
      path = url.pathname
    if (!path.startsWith('/api/')) {
      if (vite) return vite.middlewares(req, res)
      const f = resolve('dist', '.' + (path === '/' ? '/index.html' : path))
      if (
        !f.startsWith(resolve('dist') + (process.platform === 'win32' ? '\\' : '/')) ||
        !fs.statSync(f, { throwIfNoEntry: false })?.isFile()
      )
        return send({}, 404)
      return stream(
        f,
        {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.css': 'text/css',
          '.json': 'application/json',
          '.png': 'image/png',
          '.svg': 'image/svg+xml',
          '.woff2': 'font/woff2',
        }[extname(f)] || 'application/octet-stream',
      )
    }
    if (
      (req.headers.origin && req.headers.origin !== url.origin) ||
      (req.method !== 'GET' && req.headers['x-openbox'] !== '1')
    )
      return send({ error: 'Invalid origin' }, 403)
    const id = url.searchParams.get('id')
    if (path === '/api/library')
      return send({
        demos: library(),
        sync,
        recordings: list(comms, /\.wav$/i)
          .map((f) => basename(f))
          .reverse(),
        plugin: fs.existsSync('.data/openbox_win64.dll'),
      })
    if (path === '/api/plugin' && fs.existsSync('.data/openbox_win64.dll'))
      return stream('.data/openbox_win64.dll', 'application/octet-stream', {
        'Content-Disposition': 'attachment; filename=openbox_win64.dll',
      })
    if (path === '/api/audio') {
      const file = list(comms, /\.wav$/i).find((f) => basename(f) === id)
      if (file) return stream(file, 'audio/wav')
    }
    if (path === '/api/demo')
      return stream(await parse(id), 'application/json', { 'Content-Encoding': 'gzip' })
    if (path === '/api/upload' && req.method === 'POST') {
      const name = (url.searchParams.get('name') || '').replace(/[^a-z0-9_.-]/gi, '_').slice(-150)
      let paths
      if (/\.(rar|zst)$/i.test(name)) {
        paths = await importArchive(req, name)
      } else {
        if (!/\.dem(\.gz)?$/i.test(name)) throw Error('Choose a .dem, .dem.gz, .rar or .zst file.')
        const file = join(inbox, randomUUID().slice(0, 8) + '--' + name.replace(/\.gz$/i, ''))
        await store(req, file, name)
        paths = [file]
      }
      const items = library()
      const entries = paths.map((path) => items.find((d) => files.get(d.id) === path))
      return send({ ...entries[0], entries })
    }
    if (path === '/api/launch' && req.method === 'POST') {
      const file = files.get(id)
      if (!file || !fs.existsSync(cs)) throw Error('Select a local demo and check CS2_DIR.')
      let relative = file.slice(cs.length + 1).replaceAll('\\', '/')
      if (
        !file.startsWith(cs + (process.platform === 'win32' ? '\\' : '/')) ||
        !/^(replays\/)?[a-z0-9_-]+\.dem$/i.test(relative)
      ) {
        relative = 'replays/openbox-' + id + '.dem'
        fs.mkdirSync(join(cs, 'replays'), { recursive: true })
        const dest = join(cs, relative)
        if (!fs.existsSync(dest))
          try {
            fs.linkSync(file, dest)
          } catch {
            await fs.promises.copyFile(file, dest, fs.constants.COPYFILE_EXCL)
          }
      }
      const tick = Number(url.searchParams.get('tick'))
      if (!Number.isSafeInteger(tick) || tick < 0) throw Error('Invalid tick')
      return send({ command: 'playdemo ' + relative + ' start=' + tick })
    }
    send({ error: 'Not found' }, 404)
  } catch (err) {
    if (!res.headersSent) send({ error: err.message }, 400)
  }
})
server.listen(port, '127.0.0.1', () => console.log('Openbox  http://127.0.0.1:' + port))
