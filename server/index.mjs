import { teamService } from './teams.mjs'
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
import { openWorkspace } from './workspace.mjs'
import { brief, account, login } from './analyst.mjs'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 5274)
const cs = resolve(
  process.env.CS2_DIR ||
    'C:/Program Files (x86)/Steam/steamapps/common/Counter-Strike Global Offensive/game/csgo',
)
const hubPort = Number(process.env.OPENBOX_TEAM_PORT || 5275)
const hubUrl = 'http://127.0.0.1:' + hubPort
const hubFlag = '.data/hub-enabled'
let hub,
  starting,
  hubError = ''
function startHub() {
  if (hub?.listening) return Promise.resolve(hub)
  if (starting) return starting
  starting = new Promise((resolve, reject) => {
    const service = teamService('.data/teams.sqlite', randomUUID())
    const failed = (e) => {
      service.close()
      reject(
        Error(
          e.code === 'EADDRINUSE'
            ? 'Hub port already in use. Connect to the running hub or change OPENBOX_TEAM_PORT.'
            : e.message,
        ),
      )
    }
    service.once('error', failed)
    service.listen(hubPort, '127.0.0.1', () => {
      service.off('error', failed)
      hub = service
      hubError = ''
      resolve(service)
    })
  }).finally(() => {
    starting = undefined
  })
  return starting
}
if (fs.existsSync(hubFlag))
  startHub().catch((e) => {
    hubError = e.message
  })
const inbox = resolve('.data/demos')
const comms = join(process.env.LOCALAPPDATA || homedir(), 'Openbox', 'Recordings')
for (const d of [inbox, '.data/cache']) fs.mkdirSync(d, { recursive: true })
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 20)
const cache = (id) => '.data/cache/v9-' + id + '.json.gz'
const workspace = openWorkspace('.data/workspace.sqlite')
const voiceDir = resolve('.data/voice')
fs.mkdirSync(voiceDir, { recursive: true })
let files = new Map()
let scanning = Promise.resolve()
function library(uploads = []) {
  const task = scanning.then(() => scan(uploads))
  scanning = task.catch(() => {})
  return task
}
function list(dir, pattern) {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((x) => x.isFile() && pattern.test(x.name))
    .map((x) => join(dir, x.name))
}
async function scan(uploads) {
  const next = new Map()
  const byPath = new Map()
  const demos = []
  for (const dir of new Set(
    [inbox, cs, join(cs, 'replays'), process.env.DEMO_DIR && resolve(process.env.DEMO_DIR)].filter(Boolean),
  )) {
    for (const file of list(dir, /\.dem$/i).sort(
      (a, b) => Number(uploads.includes(a)) - Number(uploads.includes(b)),
    )) {
      if (byPath.has(file)) continue
      const name = basename(file).replace(/^[\da-f]{8}--/, '')
      if (dir === join(cs, 'replays') && /^openbox-[a-f0-9]{20}\.dem$/i.test(name)) continue
      const stat = fs.statSync(file, { throwIfNoEntry: false })
      if (!stat) continue
      const { mtimeMs, size } = stat
      let id
      const legacy = hash(file + ':' + mtimeMs + ':' + size)
      try {
        id = await workspace.identify(
          file,
          stat,
          legacy,
          !['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9'].some((v) =>
            fs.existsSync('.data/cache/' + v + '-' + legacy + '.json.gz'),
          ),
        )
      } catch (err) {
        if (uploads.includes(file) || !['ENOENT', 'EBUSY', 'EACCES', 'CHANGING'].includes(err.code)) throw err
        continue
      }
      const entry = {
        id,
        name,
        mtimeMs,
        digest: workspace.digest(id),
        size,
        source: /esea/i.test(name)
          ? 'ESEA'
          : /faceit/i.test(name)
            ? 'FACEIT'
            : dir === inbox
              ? 'Imported'
              : 'Local',
        cached: fs.existsSync(cache(id)),
      }
      byPath.set(file, entry)
      if (next.has(id)) {
        entry.duplicate = true
        if (uploads.includes(file)) await fs.promises.rm(file, { force: true })
        continue
      }
      next.set(id, file)
      demos.push(entry)
    }
  }
  demos.sort((a, b) => b.mtimeMs - a.mtimeMs)
  demos.push({
    id: 'example',
    digest: createHash('sha256').update(fs.readFileSync('server/example.json.gz')).digest('hex'),
    name: 'North vs Apex · Mirage',
    source: 'Example',
    cached: true,
  })
  files = next
  return { demos, byPath }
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
const demoMagic = Buffer.from('PBDEMS2\0')
async function* validateDemo(chunks) {
  let size = 0
  for await (const chunk of chunks) {
    if (size < demoMagic.length) {
      const prefix = chunk.subarray(0, demoMagic.length - size)
      if (!prefix.equals(demoMagic.subarray(size, size + prefix.length)))
        throw Error('This is not a CS2 .dem recording.')
    }
    size += chunk.length
    if (size > 2 * 1024 ** 3) throw Error('Demo exceeds 2 GB')
    yield chunk
  }
  if (size < demoMagic.length) throw Error('This is not a CS2 .dem recording.')
  if (size === demoMagic.length) throw Error('Incomplete CS2 demo. Download the full recording and retry.')
}

async function store(input, file, name) {
  const temp = file + '.' + randomUUID() + '.part'
  const decompress = /\.gz$/i.test(name)
    ? [createGunzip()]
    : /\.zst$/i.test(name)
      ? [createZstdDecompress()]
      : []
  const output = fs.createWriteStream(temp)
  const closed = new Promise((resolve) => output.once('close', resolve))
  try {
    await pipeline(input, ...decompress, validateDemo, output)
    await fs.promises.rename(temp, file)
  } catch (err) {
    if (decompress.length && /^(Z_|ZSTD_)/.test(err.code))
      throw Error('Damaged or incomplete compressed demo. Download the full recording and retry.')
    throw err
  } finally {
    // Header rejection can precede the asynchronous file open on Windows.
    output.destroy()
    await closed
    await fs.promises.rm(temp, { force: true })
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
        let limit = 4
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
        watch: { ignored: ['**/.work/**', '**/.data/**', '**/release/**', '**/dist/**'] },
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
    const hubInfo = () => ({ host: hubUrl, canCreate: true, running: !!hub?.listening, error: hubError })
    if (path === '/api/team-config' && req.method === 'GET') return send(hubInfo())
    if (path === '/api/team-hub' || path === '/api/team-create') {
      if (req.method !== 'POST' || req.headers.origin !== url.origin)
        return send({ error: 'Local browser only' }, 403)
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        if ((size += chunk.length) > 2048) return send({ error: 'Request too large' }, 413)
        chunks.push(chunk)
      }
      const { name, project, enabled } = JSON.parse(Buffer.concat(chunks).toString())
      if (path === '/api/team-hub' && enabled === false) {
        if (starting) await starting
        fs.rmSync(hubFlag, { force: true })
        hub?.stopHub()
        hub = undefined
        hubError = ''
        return send(hubInfo())
      }
      if (path === '/api/team-hub' && enabled !== true) return send({ error: 'Choose start or stop' }, 400)
      if (path === '/api/team-create' && (!name?.trim() || !project?.trim()))
        return send({ error: 'Enter your name and first project' }, 400)
      const service = await startHub()
      fs.writeFileSync(hubFlag, 'enabled')
      if (path === '/api/team-hub') return send(hubInfo())
      return send({ ...service.createTeam(name, project), url: hubUrl })
    }
    if (path === '/api/analyst') {
      if (req.method === 'GET') return send(await account())
      if (req.method !== 'POST' || req.headers.origin !== url.origin)
        return send({ error: 'Local browser only' }, 403)
      const controller = new AbortController()
      res.on('close', () => controller.abort())
      if (url.searchParams.get('action') === 'login') return send(await login(controller.signal))
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        if ((size += chunk.length) > 24000) throw Error('Report too large')
        chunks.push(chunk)
      }
      return send(await brief(JSON.parse(Buffer.concat(chunks).toString()), controller.signal))
    }
    if (path === '/api/voice') {
      if (req.headers['x-openbox'] !== '1' || !id || !/^(example|[a-f0-9]{20})$/.test(id))
        return send({ error: 'Invalid recording request' }, 403)
      const old = workspace.voice(id)
      if (req.method === 'GET') {
        if (!old?.file) return send({ removed: !!old })
        if (url.searchParams.has('media'))
          return stream(join(voiceDir, old.file), 'application/octet-stream', {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          })
        return send(JSON.parse(old.meta))
      }
      if (req.method !== 'POST') return send({ error: 'Unsupported method' }, 405)
      const action = url.searchParams.get('action')
      if (action === 'remove') workspace.setVoice(id, null, null)
      else {
        const { name, duration, offset, muted, type, anchor, rate } = JSON.parse(
          decodeURIComponent(req.headers['x-track'] || ''),
        )
        if (
          typeof name !== 'string' ||
          name.length > 512 ||
          !Number.isFinite(duration) ||
          duration <= 0 ||
          !Number.isFinite(offset) ||
          (anchor !== undefined && !Number.isFinite(anchor)) ||
          (rate !== undefined &&
            (!Number.isFinite(rate) || rate < 0.95 || rate > 1.05 || anchor === undefined)) ||
          typeof muted !== 'boolean' ||
          typeof type !== 'string' ||
          type.length > 128
        )
          throw Error('Invalid audio metadata.')
        const meta = { name, duration, offset, muted, type, anchor, rate }
        if (action === 'align' && old?.file) {
          workspace.setVoice(id, old.file, meta)
          return send({ saved: true })
        }
        if (action !== 'attach') throw Error('Reattach this recording first.')
        const file = randomUUID()
        try {
          let bytes = 0
          await pipeline(
            req,
            async function* (chunks) {
              for await (const chunk of chunks) {
                bytes += chunk.length
                if (bytes > 2 * 1024 ** 3) throw Error('Recording exceeds 2 GB.')
                yield chunk
              }
            },
            fs.createWriteStream(join(voiceDir, file), { flags: 'wx' }),
          )
          if (!bytes) throw Error('Empty recording.')
          if (workspace.voice(id)?.file !== old?.file) throw Error('The recording changed. Reload first.')
          workspace.setVoice(id, file, meta)
        } catch (e) {
          await fs.promises.rm(join(voiceDir, file), { force: true })
          throw e
        }
      }
      if (old?.file) await fs.promises.rm(join(voiceDir, old.file), { force: true })
      return send({ saved: true })
    }
    if (path === '/api/team-cache' && req.method === 'POST' && req.headers.origin === url.origin)
      return send(await workspace.teamCache(req))
    if (path === '/api/workspace' && req.method === 'GET') return send(workspace.read(id ? Number(id) : 0))
    if (path === '/api/workspace' && req.method === 'POST') return send(await workspace.save(req))
    if (path === '/api/library')
      return send({
        demos: (await library()).demos,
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
      // Keep the HTTP response writable when a decoder rejects an unfinished upload.
      const body = req.iterator({ destroyOnReturn: false })
      if (/\.dem(\.(gz|zst))?$/i.test(name)) {
        const file = join(inbox, randomUUID().slice(0, 8) + '--' + name.replace(/\.(gz|zst)$/i, ''))
        await store(body, file, name)
        paths = [file]
      } else if (/\.(rar|zst|zip|bz2)$/i.test(name)) {
        paths = await importArchive(body, name)
      } else {
        throw Error('Choose a .dem, .dem.gz, .rar, .zip, .bz2 or .zst file.')
      }
      const { byPath } = await library(paths)
      const entries = paths.map((path) => byPath.get(path))
      if (entries.some((d) => !d)) throw Error('An imported file disappeared. Refresh the library.')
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
    if (!req.complete && !res.headersSent) res.setHeader('Connection', 'close')
    if (!res.headersSent) send({ error: err.message }, 400)
  }
})
server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err
  console.error('Port ' + port + ' is in use. Close the other viewer or set PORT before starting Openbox.')
  process.exit(1)
})
server.listen(port, '127.0.0.1', () => {
  const address = 'http://127.0.0.1:' + port
  console.log('Openbox  ' + address)
  if (process.platform === 'win32' && process.argv.includes('--open'))
    execFile('explorer.exe', [address], { windowsHide: true }, () => {})
})
