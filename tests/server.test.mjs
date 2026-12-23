import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readdir, rm, rename } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { crc32, gunzipSync, gzipSync, zstdCompressSync } from 'node:zlib'

const root = new URL('../', import.meta.url)
const demoFile = process.env.OPENBOX_TEST_DEMO
const uploadHeaders = { 'X-Openbox': '1' }
let workspace, server, serverClosed, origin

function ephemeralPort() {
  return new Promise((resolve, reject) => {
    const reservation = createServer()
    reservation.once('error', reject)
    reservation.listen(0, '127.0.0.1', () => {
      const { port } = reservation.address()
      reservation.close((error) => (error ? reject(error) : resolve(port)))
    })
  })
}

async function startServer(port) {
  const overrides = {
    PORT: String(port),
    OPENBOX_TEAM_PORT: String(await ephemeralPort()),
    CS2_DIR: join(workspace, 'cs2'),
    DEMO_DIR: join(workspace, 'extra-demos'),
    LOCALAPPDATA: join(workspace, 'appdata'),
  }
  const ignored = new Set([
    ...Object.keys(overrides),
    'FACEIT_API_KEY',
    'FACEIT_DOWNLOAD_TOKEN',
    'FACEIT_PLAYER_ID',
  ])
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !ignored.has(key.toUpperCase())),
  )
  server = spawn(process.execPath, [fileURLToPath(new URL('server/index.mjs', root))], {
    cwd: workspace,
    env: { ...env, ...overrides },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  serverClosed = new Promise((resolve) => server.once('close', resolve))
  let stdout = '',
    stderr = '',
    timer
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`Openbox did not start\n${stderr}`)), 120_000)
      server.once('error', reject)
      serverClosed.then((code) => reject(new Error(`Openbox exited (${code})\n${stderr}`)))
      server.stderr.on('data', (chunk) => {
        stderr += chunk
      })
      server.stdout.on('data', (chunk) => {
        stdout += chunk
        if (stdout.includes(`http://127.0.0.1:${port}`)) resolve()
      })
    })
  } finally {
    clearTimeout(timer)
  }
}

before(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'openbox-test-'))
  await Promise.all(['parser', 'server'].map((dir) => mkdir(join(workspace, dir))))
  await Promise.all(
    [
      'go.mod',
      'go.sum',
      'parser/main.go',
      'parser/archive.go',
      'parser/voice.go',
      'server/example.json.gz',
    ].map((file) => copyFile(new URL(file, root), join(workspace, file))),
  )
  for (let attempt = 0; attempt < 3; attempt++) {
    const port = await ephemeralPort()
    origin = `http://127.0.0.1:${port}`
    try {
      await startServer(port)
      return
    } catch (error) {
      if (attempt === 2 || !error.message.includes('EADDRINUSE')) throw error
    }
  }
})

after(async () => {
  try {
    if (server && server.exitCode === null && server.signalCode === null) server.kill()
    await serverClosed
  } finally {
    if (workspace) await rm(workspace, { recursive: true, force: true, maxRetries: 3 })
  }
})

function request(path, { method = 'GET', headers, body, timeout = 10_000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      `${origin}${path}`,
      {
        method,
        headers,
        signal: AbortSignal.timeout(timeout),
      },
      async (res) => {
        try {
          const chunks = []
          for await (const chunk of res) chunks.push(chunk)
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) })
        } catch (error) {
          reject(error)
        }
      },
    )
    req.once('error', reject)
    if (body instanceof Buffer || body === undefined) req.end(body)
    else pipeline(body, req).catch(reject)
  })
}

function json(response, status = 200) {
  assert.equal(response.status, status, response.status === status ? undefined : response.body.toString())
  assert.equal(response.headers['content-type'], 'application/json')
  return JSON.parse(response.body)
}

function match(response) {
  assert.equal(response.status, 200, response.status === 200 ? undefined : response.body.toString())
  assert.equal(response.headers['content-type'], 'application/json')
  assert.equal(response.headers['content-encoding'], 'gzip')
  const data = JSON.parse(gunzipSync(response.body))
  assert.ok(data.Map)
  assert.ok(data.Rounds.length > 0)
  assert.ok(data.Rounds[0].Frames.length >= 2)
  return data
}

test('lists and serves the bundled example', async () => {
  const library = json(await request('/api/library', { headers: { Origin: origin } }))
  assert.deepEqual(
    library.demos.map(({ id, source, cached }) => ({ id, source, cached })),
    [{ id: 'example', source: 'Example', cached: true }],
  )
  assert.deepEqual(library.sync, { configured: false, status: 'Disabled' })
  const demo = match(await request('/api/demo?id=example'))
  assert.equal(demo.Map, 'de_mirage')
  assert.equal(demo.Rounds[0].Ratings.length, 10)
  assert.ok(demo.Rounds.every(r => r.Impact.length === 10 && !r.IDs))
})

test('rejects invalid raw and compressed uploads without retaining files', async () => {
  const invalid = Buffer.from('not a demo')
  const truncated = Buffer.from('PBDEMS2\0')
  const incomplete = 'Incomplete CS2 demo. Download the full recording and retry.'
  const damaged = 'Damaged or incomplete compressed demo. Download the full recording and retry.'
  const cases = [
    ['match.txt', invalid],
    ['match.dem', truncated.subarray(0, 7), 'This is not a CS2 .dem recording.'],
    ['match.dem', truncated, incomplete],
    ['match.dem.gz', gzipSync(truncated), incomplete],
    ['match.dem.zst', zstdCompressSync(truncated), incomplete],
    ['match.dem.gz', gzipSync(Buffer.from('PBDEMS2\0payload')).subarray(0, -3), damaged],
    ['match.dem.zst', zstdCompressSync(Buffer.from('PBDEMS2\0payload')).subarray(0, -1), damaged],
    ['match.dem.zst', invalid, damaged],
    ['match.dem', invalid, 'This is not a CS2 .dem recording.'],
    ['match.dem.gz', gzipSync(invalid), 'This is not a CS2 .dem recording.'],
    ['match.dem.zst', zstdCompressSync(invalid), 'This is not a CS2 .dem recording.'],
  ]
  for (const [name, body, error] of cases) {
    const response = await request(`/api/upload?name=${name}`, {
      method: 'POST',
      headers: uploadHeaders,
      body,
    })
    const result = json(response, 400)
    if (error) assert.deepEqual(result, { error }, name)
    else assert.ok(result.error, name)
  }
  assert.deepEqual(await readdir(join(workspace, '.data', 'demos')), [])
})

test('rejects a bad split header before the upload finishes', async () => {
  const response = await new Promise((resolve, reject) => {
    const req = httpRequest(origin + '/api/upload?name=broken.dem', {
      method: 'POST',
      headers: { ...uploadHeaders, 'Content-Length': 1024 ** 3 },
      signal: AbortSignal.timeout(5000),
    }, async (res) => {
      try {
        const chunks = []
        for await (const chunk of res) chunks.push(chunk)
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) })
      } catch (error) {
        reject(error)
      } finally {
        req.destroy()
      }
    })
    req.on('error', reject)
    req.write('PBDE', () => req.write('MS2!'))
  })
  assert.deepEqual(json(response, 400), { error: 'This is not a CS2 .dem recording.' })
  assert.deepEqual(await readdir(join(workspace, '.data', 'demos')), [])
})

test('enforces loopback Host, same-origin requests and the client write header', async () => {
  const host = new URL(origin).host
  const wrongHost = await request('/api/library', { headers: { Host: 'openbox.invalid' } })
  assert.deepEqual(json(wrongHost, 403), { error: 'Local access only' })
  const wrongOrigin = await request('/api/library', { headers: { Origin: `https://${host}` } })
  assert.deepEqual(json(wrongOrigin, 403), { error: 'Invalid origin' })
  const foreignUpload = await request('/api/upload?name=match.dem', {
    method: 'POST',
    headers: { ...uploadHeaders, Origin: 'https://openbox.invalid' },
  })
  assert.deepEqual(json(foreignUpload, 403), { error: 'Invalid origin' })
  const missingHeader = await request('/api/upload?name=match.dem', {
    method: 'POST',
    headers: { Origin: origin },
  })
  assert.deepEqual(json(missingHeader, 403), { error: 'Invalid origin' })
})

test('imports raw and individually compressed demos', async () => {
  const demo = Buffer.from('PBDEMS2\0upload fixture')
  const cases = [
    ['raw.dem', demo, 'raw.dem'],
    ['gzip.dem.gz', gzipSync(demo), 'gzip.dem'],
    ['zstd.dem.zst', zstdCompressSync(demo), 'zstd.dem'],
    ['single.zst', zstdCompressSync(demo), 'single.dem'],
  ]
  const ids = new Set()
  for (const [name, body, demoName] of cases) {
    const uploaded = json(
      await request(`/api/upload?name=${name}`, {
        method: 'POST',
        headers: uploadHeaders,
        body,
      }),
    )
    assert.ok(uploaded.id, name)
    ids.add(uploaded.id)
    assert.deepEqual(
      uploaded.entries.map(({ id, name, size }) => ({ id, name, size })),
      [{ id: uploaded.id, name: demoName, size: demo.length }],
    )
  }
  assert.equal(ids.size, 1)
  const inbox = join(workspace, '.data/demos')
  const [original] = await readdir(inbox)
  assert.equal((await readdir(inbox)).length, 1)
  await rename(join(inbox, original), join(inbox, 'moved.dem'))
  assert.ok(ids.has(json(await request('/api/library')).demos.find((d) => d.name === 'moved.dem').id))
})

test('ZIP and BZ2 imports validate payloads and flatten archive paths', async () => {
  const zip = Buffer.from(
    'UEsDBBQAAAAIANcFll0UpWhaFQAAABMAAAAMAAAAZm9sZGVyL2EuZGVtC3BycfUNNmKoyiwoSE1RSEnNzQcAUEsDBBQAAAAIANcFll3esVb+GwAAABkAAAAIAAAALi4vYi5kZW0LcHJx9Q02YsgvyUgtUqjKLChITVFISc3NBwBQSwECFAAUAAAACADXBZZdFKVoWhUAAAATAAAADAAAAAAAAAAAAAAAgAEAAAAAZm9sZGVyL2EuZGVtUEsBAhQAFAAAAAgA1wWWXd6xVv4bAAAAGQAAAAgAAAAAAAAAAAAAAIABPwAAAC4uL2IuZGVtUEsFBgAAAAACAAIAcAAAAIAAAAAAAA==',
    'base64',
  )
  const bz2 = Buffer.from(
    'QlpoOTFBWSZTWQtR8IEAAAPfgEAAQAAQABYCSAAWIsAQIAAxQ00wAFGmmT0Q2okAM+/QOTUlSpPxdyRThQkAtR8IEA==',
    'base64',
  )
  const upload = (name, body) =>
    request('/api/upload?name=' + name, { method: 'POST', headers: uploadHeaders, body })
  assert.deepEqual(
    json(await upload('maps.zip', zip)).entries.map((d) => d.name),
    ['a.dem', 'b.dem'],
  )
  assert.equal(json(await upload('match.dem.bz2', bz2)).name, 'match.dem')
  for (const [name, data] of [
    ['broken.zip', zip],
    ['broken.bz2', bz2],
  ])
    json(await upload(name, data.subarray(0, 20)), 400)
})

test('workspace keeps recovery points and refuses stale writes', async () => {
  const save = (rev, data) =>
    request('/api/workspace', {
      method: 'POST',
      headers: uploadHeaders,
      body: Buffer.from(JSON.stringify({ rev, data })),
    })
  const first = { pins: { example: [{ text: 'A hit' }] }, prep: {} }
  const { rev } = json(await save(0, first))
  json(await save(rev, { pins: {} }))
  assert.match(json(await save(rev, first), 400).error, /Another tab/)
  assert.deepEqual(json(await request('/api/workspace?id=' + rev)).data, first)
  const active = json(await request('/api/workspace'))
  assert.deepEqual(active.data, { pins: {} })
  assert.equal(active.history.length, 2)
  json(await save(active.rev, { other: [] }), 400)
})

test('local audio round trip keeps alignment private and supports removal', async () => {
  const base = '/api/voice?id=example'
  const body = Buffer.from('local audio fixture')
  const post = (action, offset, bytes, extra = {}) =>
    request(base + '&action=' + action, {
      method: 'POST',
      body: bytes,
      headers: {
        ...uploadHeaders,
        'X-Track': encodeURIComponent(
          JSON.stringify({
            name: 'Comms.wav',
            duration: 27,
            offset,
            type: 'audio/wav',
            muted: false,
            ...extra,
          }),
        ),
      },
    })
  json(await post('attach', 0, body))
  json(await post('align', -12))
  json(await post('align', -12, undefined, { anchor: 30, rate: 1.002 }))
  assert.equal((await post('align', 10, undefined, { anchor: 30, rate: 2 })).status, 400)
  assert.equal(json(await request(base, { headers: uploadHeaders })).rate, 1.002)
  assert.equal(json(await request(base, { headers: uploadHeaders })).offset, -12)
  assert.equal((await request(base + '&media=1')).status, 403)
  assert.deepEqual((await request(base + '&media=1', { headers: uploadHeaders })).body, body)
  json(await post('remove', 0))
  assert.equal(json(await request(base, { headers: uploadHeaders })).removed, true)
  assert.equal((await readdir(join(workspace, '.data/voice'))).length, 0)
})

test('imports all demos from a compressed tar archive', async () => {
  const files = [
    ['match/map-one.dem', Buffer.from('PBDEMS2\0first map')],
    ['match/notes.txt', Buffer.from('match notes')],
    ['match/openbox-0123456789abcdef0123.dem', Buffer.from('PBDEMS2\0second map')],
  ]
  const blocks = []
  for (const [name, body] of files) {
    const header = Buffer.alloc(512)
    header.write(name)
    header.write('0000644\0', 100)
    header.write('0000000\0', 108)
    header.write('0000000\0', 116)
    header.write(body.length.toString(8).padStart(11, '0') + '\0', 124)
    header.write('00000000000\0', 136)
    header.write('        ', 148)
    header.write('0', 156)
    header.write('ustar\0' + '00', 257)
    const checksum = header.reduce((sum, byte) => sum + byte, 0)
    header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148)
    blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512))
  }
  const body = zstdCompressSync(Buffer.concat([...blocks, Buffer.alloc(1024)]))
  const uploaded = json(
    await request('/api/upload?name=maps.tar.zst', {
      method: 'POST',
      headers: uploadHeaders,
      body,
    }),
  )
  assert.ok(uploaded.id)
  assert.equal(uploaded.id, uploaded.entries[0].id)
  assert.equal(new Set(uploaded.entries.map((entry) => entry.id)).size, 2)
  assert.deepEqual(uploaded.entries.map((entry) => entry.name).sort(), [
    'map-one.dem',
    'openbox-0123456789abcdef0123.dem',
  ])
})

test('imports nested RAR4 demos and rejects malformed and demo-free archives', async () => {
  function rar(files) {
    const signature = Buffer.from('526172211a0700', 'hex')
    const main = Buffer.alloc(13)
    main[2] = 0x73
    main.writeUInt16LE(main.length, 5)
    const end = Buffer.alloc(7)
    end[2] = 0x7b
    end.writeUInt16LE(end.length, 5)
    const blocks = [signature, main]

    for (const [name, body] of files) {
      const filename = Buffer.from(name)
      const header = Buffer.alloc(32 + filename.length)
      header[2] = 0x74
      header.writeUInt16LE(0x8000, 3)
      header.writeUInt16LE(header.length, 5)
      header.writeUInt32LE(body.length, 7)
      header.writeUInt32LE(body.length, 11)
      header[15] = 2 // Windows paths and attributes
      header.writeUInt32LE(crc32(body), 16)
      header.writeUInt32LE(0x00210000, 20) // 1980-01-01 in DOS format
      header[24] = 20
      header[25] = 0x30 // Stored without compression
      header.writeUInt16LE(filename.length, 26)
      header.writeUInt32LE(0x20, 28)
      filename.copy(header, 32)
      header.writeUInt16LE(crc32(header.subarray(2)) & 0xffff)
      blocks.push(header, body)
    }

    for (const header of [main, end]) header.writeUInt16LE(crc32(header.subarray(2)) & 0xffff)
    return Buffer.concat([...blocks, end])
  }

  const first = Buffer.from('PBDEMS2\0first RAR demo')
  const second = Buffer.from('PBDEMS2\0second RAR demo')
  const notes = Buffer.from('match notes')
  const data = rar([
    ['matches\\first.dem', first],
    ['matches\\notes.txt', notes],
    ['__MACOSX\\._first.dem', notes],
    ['matches\\second.dem', second],
  ])
  const inbox = join(workspace, '.data', 'demos')
  const existingFiles = (await readdir(inbox)).sort()
  const cases = [
    ['malformed.rar', data.subarray(0, 30)],
    ['notes.rar', rar([['matches\\notes.txt', notes]])],
  ]
  for (const [name, body] of cases) {
    const rejected = json(
      await request(`/api/upload?name=${name}`, {
        method: 'POST',
        headers: uploadHeaders,
        body,
      }),
      400,
    )
    assert.ok(rejected.error, name)
    assert.equal(rejected.entries, undefined, name)
    assert.deepEqual((await readdir(inbox)).sort(), existingFiles, name)
  }

  const uploaded = json(
    await request('/api/upload?name=matches.rar', {
      method: 'POST',
      headers: uploadHeaders,
      body: data,
    }),
  )
  assert.ok(uploaded.id)
  assert.equal(uploaded.id, uploaded.entries[0].id)
  assert.equal(new Set(uploaded.entries.map((entry) => entry.id)).size, 2)
  const library = json(await request('/api/library'))
  const imported = library.demos.filter((demo) => uploaded.entries.some((entry) => entry.id === demo.id))
  assert.deepEqual(imported.map((entry) => entry.name).sort(), ['first.dem', 'second.dem'])
  assert.equal((await readdir(inbox)).length, existingFiles.length + 2)

  const traversal = await request('/api/upload?name=traversal.rar', {
    method: 'POST',
    headers: uploadHeaders,
    body: rar([['..\\..\\rar-escape.dem', first]]),
  })
  if (traversal.status === 200) {
    assert.deepEqual(
      json(traversal).entries.map((entry) => entry.name),
      ['rar-escape.dem'],
    )
  } else {
    assert.ok(json(traversal, 400).error)
  }
  assert.equal((await readdir(workspace)).includes('rar-escape.dem'), false)
  assert.equal((await readdir(join(workspace, '.data'))).includes('rar-escape.dem'), false)
})

test(
  'imports a local demo, parses it and records the result in the cache',
  {
    skip: !demoFile && 'Set OPENBOX_TEST_DEMO to a complete local CS2 demo',
    timeout: 380_000,
  },
  async () => {
    const name = encodeURIComponent(basename(demoFile))
    const uploaded = json(
      await request(`/api/upload?name=${name}`, {
        method: 'POST',
        headers: uploadHeaders,
        body: createReadStream(demoFile),
        timeout: 120_000,
      }),
    )
    assert.ok(uploaded.id)
    assert.equal(uploaded.cached, false)
    match(await request(`/api/demo?id=${uploaded.id}`, { timeout: 250_000 }))
    const library = json(await request('/api/library'))
    assert.equal(library.demos.find((demo) => demo.id === uploaded.id)?.cached, true)
  },
)

test('embedded hub is opt-in, origin guarded and persists memberships across restarts', async () => {
  const info = await (await fetch(origin + '/api/team-config')).json()
  assert.equal(info.running, false)
  const call = async (path, body, source = origin) =>
    fetch(origin + '/api/team-' + path, {
      method: 'POST',
      headers: { ...uploadHeaders, Origin: source },
      body: JSON.stringify(body),
    })
  assert.equal((await call('create', {}, 'https://example.org')).status, 403)
  const owner = await (await call('create', { name: 'Coach', project: 'Local' })).json()
  assert.equal(owner.url, info.host)
  const sync = (source) =>
    fetch(info.host + '/sync', {
      method: 'POST',
      headers: { Origin: source, 'Content-Type': 'application/json', Authorization: 'Bearer ' + owner.token },
      body: '{}',
    })
  assert.equal((await sync('https://example.org')).status, 403)
  assert.equal((await sync('https://axel0806.github.io')).status, 200)
  assert.equal((await sync('https://openbox-cs2.vercel.app')).status, 200)
  assert.equal((await sync('https://another-project.vercel.app')).status, 403)
  assert.equal((await (await call('hub', { enabled: false })).json()).running, false)
  assert.equal((await (await call('hub', { enabled: true })).json()).running, true)
  assert.equal((await (await sync(origin)).json()).me.role, 'owner')
  await call('hub', { enabled: false })
})
