import { WebSocketServer } from 'ws'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const secret = () => randomBytes(32).toString('base64url')
const hash = (value) => createHash('sha256').update(value).digest('hex')
function check(ok, message = 'Invalid request', status = 400) {
  if (!ok) throw Object.assign(Error(message), { status })
}
const label = (s) => typeof s === 'string' && s.trim() && s.length <= 100
const uuid = (s) => typeof s === 'string' && /^[a-f0-9-]{36}$/.test(s)
export function teamService(file, setup, quota = 1024 ** 3) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY,team TEXT,name TEXT,role TEXT,token TEXT UNIQUE,participate INTEGER);
 CREATE TABLE IF NOT EXISTS invites(code TEXT PRIMARY KEY,team TEXT,role TEXT,expires INTEGER,participate INTEGER);
 CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,team TEXT,name TEXT);
 CREATE TABLE IF NOT EXISTS changes(seq INTEGER PRIMARY KEY AUTOINCREMENT,project TEXT,entity TEXT,op TEXT,author TEXT,created INTEGER,body TEXT,UNIQUE(project,op));
 CREATE INDEX IF NOT EXISTS per_entity ON changes(project,entity,seq);
 CREATE TABLE IF NOT EXISTS bundles(project TEXT,digest TEXT,n INTEGER,data BLOB,PRIMARY KEY(project,digest,n));`)
  const get = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const presence = new Map(),
    live = new Map()
  const usage = (p) =>
    get('SELECT coalesce(sum(length(data)),0) AS bytes FROM bundles WHERE project=?', p).bytes
  const member = (team, id) =>
    get('SELECT id,name,role,participate FROM members WHERE team=? AND id=?', team, id)
  const latest = (p, id) =>
    get('SELECT * FROM changes WHERE project=? AND entity=? ORDER BY seq DESC LIMIT 1', p, id)
  const unpack = (row) => ({ ...row, body: JSON.parse(row.body) })
  const clients = new Map()
  const signal = (project, team, except) => {
    for (const [socket, sub] of clients) {
      if (sub.id === except || sub.team !== team || (project && sub.project !== project)) continue
      if (!member(team, sub.id) || !get('SELECT id FROM projects WHERE team=? AND id=?', team, sub.project)) {
        socket.close(4003, 'Access ended')
        clients.delete(socket)
      } else if (socket.readyState === 1 && !socket.bufferedAmount) socket.send('refresh')
    }
  }
  const server = createServer(async (req, res) => {
    const reply = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    try {
      const origin = req.headers.origin
      if (origin) {
        check(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin), 'Open the local viewer first', 403)
        res.setHeader('Access-Control-Allow-Origin', origin)
        res.setHeader('Vary', 'Origin')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204)
        return res.end()
      }
      check(req.method === 'POST' && req.headers['content-type'] === 'application/json')
      let size = 0
      const chunks = []
      for await (const buf of req) {
        size += buf.length
        check(size <= (req.url === '/upload' ? 12 * 1024 * 1024 : 500000), 'Payload too large', 413)
        chunks.push(buf)
      }
      let b
      try {
        b = JSON.parse(Buffer.concat(chunks).toString())
      } catch {
        check(false)
      }
      check(b && typeof b === 'object')
      const now = Date.now(),
        action = req.url
      if (action === '/join') {
        check(label(b.name) && typeof b.code === 'string')
        const create = setup && hash(b.code) === hash(setup)
        const invite = get('SELECT * FROM invites WHERE code=? AND expires>?', hash(b.code), now)
        check(create || invite, 'Invalid, used or expired invitation', 403)
        const team = create ? randomUUID() : invite.team,
          token = secret(),
          id = randomUUID()
        if (create) {
          check(label(b.project), 'Name the first project')
          run('INSERT INTO projects VALUES(?,?,?)', randomUUID(), team, b.project.trim())
        } else run('DELETE FROM invites WHERE code=?', invite.code)
        run(
          'INSERT INTO members VALUES(?,?,?,?,?,?)',
          id,
          team,
          b.name.trim(),
          create ? 'owner' : invite.role,
          hash(token),
          create ? 1 : invite.participate,
        )
        signal(null, team)
        return reply({ token, id, team })
      }
      const auth = req.headers.authorization || ''
      const me =
        auth.startsWith('Bearer ') &&
        get('SELECT id,name,team,role,participate FROM members WHERE token=?', hash(auth.slice(7)))
      check(me, 'Membership unavailable', 401)
      const { team, id } = me,
        owner = me.role === 'owner',
        editor = me.role !== 'viewer'
      const requireOwner = () => check(owner, 'Owner access required', 403)
      const requireEditor = () => check(editor, 'Editor access required', 403)
      if (action === '/invite') {
        requireOwner()
        check(['editor', 'viewer'].includes(b.role))
        const code = secret()
        run(
          'INSERT INTO invites VALUES(?,?,?,?,?)',
          hash(code),
          team,
          b.role,
          now + 86400000,
          b.participate ? 1 : 0,
        )
        return reply({ code })
      }
      if (action === '/member') {
        requireOwner()
        check(
          uuid(b.id) && member(team, b.id) && id !== b.id && ['viewer', 'editor', 'remove'].includes(b.role),
        )
        if (b.role === 'remove') run('DELETE FROM members WHERE team=? AND id=?', team, b.id)
        else
          run(
            'UPDATE members SET role=?,participate=? WHERE team=? AND id=?',
            b.role,
            b.participate ? 1 : 0,
            team,
            b.id,
          )
        presence.delete(b.id)
        signal(null, team)
        for (const [p, host] of live) if (host.id === b.id) live.delete(p)
        return reply({})
      }
      if (action === '/project') {
        requireOwner()
        check(label(b.name))
        const project = randomUUID()
        run('INSERT INTO projects VALUES(?,?,?)', project, team, b.name.trim())
        signal(null, team)
        return reply({ project })
      }
      const projects = all('SELECT id,name FROM projects WHERE team=? ORDER BY rowid', team)
      const p = b.project || projects[0]?.id
      check(
        projects.some((x) => x.id === p),
        'Project unavailable',
        404,
      )
      const host = live.get(p)
      if (host && host.at < now - 7000) live.delete(p)
      if (action === '/sync') {
        presence.set(id, { project: p, at: now })
        const after = Number.isSafeInteger(b.after) ? b.after : 0
        const changes = all(
          'SELECT * FROM changes WHERE project=? AND seq>? ORDER BY seq LIMIT 100',
          p,
          after,
        ).map(unpack)
        const members = all('SELECT id,name,role,participate FROM members WHERE team=?', team).map((m) => {
          const seen = presence.get(m.id)
          return { ...m, online: seen?.project === p && seen.at > now - 9000 }
        })
        return reply({
          me,
          project: p,
          projects,
          members,
          changes,
          live: live.get(p) || null,
          now,
          bytes: usage(p),
          quota,
        })
      }
      if (action === '/delete-project') {
        requireOwner()
        check(projects.length > 1, 'Keep at least one project')
        run('DELETE FROM projects WHERE id=?', p)
        for (const table of ['changes', 'bundles']) run('DELETE FROM ' + table + ' WHERE project=?', p)
        live.delete(p)
        signal(null, team)
        return reply({})
      }
      if (action === '/live') {
        requireEditor()
        const old = live.get(p)
        check(!old || old.id === id, 'Another member is presenting', 409)
        if (b.stop) live.delete(p)
        else {
          const { digest, n, time, speed, playing, seq } = b
          check(
            /^[0-9a-f]{64}$/.test(digest) &&
              Number.isInteger(n) &&
              n >= 0 &&
              n < 500 &&
              Number.isFinite(time) &&
              time >= 0 &&
              time < 86400 &&
              Number.isFinite(speed) &&
              speed >= 0.25 &&
              speed <= 8 &&
              typeof playing === 'boolean' &&
              Number.isSafeInteger(seq),
          )
          if (!old || seq > old.seq)
            live.set(p, { id, name: me.name, digest, n, time, speed, playing, at: now, seq })
        }
        signal(p, team, id)
        return reply({})
      }
      if (action === '/handoff') {
        const next = member(team, b.id)
        check(
          live.get(p)?.id === id &&
            next &&
            next.role !== 'viewer' &&
            presence.get(next.id)?.project === p &&
            presence.get(next.id)?.at > now - 9000,
          'Select an online editor',
          403,
        )
        live.set(p, { ...live.get(p), id: b.id, name: next.name, seq: 0, at: now, offered: true })
        signal(p, team)
        return reply({})
      }
      if (action === '/history') {
        check(uuid(b.entity))
        return reply(
          all(
            'SELECT * FROM changes WHERE project=? AND entity=? ORDER BY seq DESC LIMIT 50',
            p,
            b.entity,
          ).map(unpack),
        )
      }
      if (action === '/write') {
        const { entity, op, body, base } = b
        check(uuid(entity) && uuid(op) && Number.isSafeInteger(base) && body && typeof body === 'object')
        const duplicate = get('SELECT seq FROM changes WHERE project=? AND op=? AND author=?', p, op, id)
        if (duplicate) return reply(duplicate)
        const current = latest(p, entity)
        const prev = current && JSON.parse(current.body)
        check(
          ['match', 'pin', 'task', 'reply', 'playlist', 'strat', 'finding', 'drawing'].includes(body.kind) &&
            typeof body.text === 'string' &&
            body.text.length <= 12000,
        )
        check(
          body.links === undefined ||
            (Array.isArray(body.links) &&
              body.links.length <= 1000 &&
              body.links.every(
                (l) =>
                  l &&
                  Number.isInteger(l.n) &&
                  l.n >= 0 &&
                  Number.isFinite(l.time) &&
                  l.time >= 0 &&
                  (l.note === undefined || typeof l.note === 'string') &&
                  (l.until === undefined || Number.isFinite(l.until)),
              )),
        )
        check(body.book === undefined || typeof body.book === 'string')
        check(
          body.starts === undefined ||
            (Array.isArray(body.starts) &&
              body.starts.length <= 500 &&
              body.starts.every(Number.isSafeInteger)),
        )
        check(
          body.digest === undefined ||
            (typeof body.digest === 'string' && /^[a-f0-9]{64}$/.test(body.digest)),
        )
        check(
          (body.n === undefined || Number.isInteger(body.n)) &&
            (body.time === undefined || Number.isFinite(body.time)),
        )
        if (body.parent) check(uuid(body.parent) && latest(p, body.parent), 'Thread missing')
        if (body.assignee)
          check(uuid(body.assignee) && member(team, body.assignee), 'Choose a current member')
        let value = body
        if (!editor) {
          check(me.participate, 'Read-only membership', 403)
          if (prev?.assignee === id && prev.kind === 'task' && typeof body.done === 'boolean')
            value = { ...prev, done: body.done }
          else check(!current && body.kind === 'reply' && body.parent, 'Read-only membership', 403)
        }
        if ((current?.seq ?? 0) !== base)
          return reply({ error: 'Changed by a teammate', current: current ? unpack(current) : null }, 409)
        check(!prev || prev.kind === body.kind)
        const seq = run(
          'INSERT INTO changes(project,entity,op,author,created,body) VALUES(?,?,?,?,?,?)',
          p,
          entity,
          op,
          id,
          now,
          JSON.stringify(value),
        ).lastInsertRowid
        signal(p, team, id)
        return reply({ seq })
      }
      if (['/upload', '/download', '/parts'].includes(action)) {
        const { digest, n } = b
        check(typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest))
        if (action === '/parts')
          return reply(all('SELECT n FROM bundles WHERE project=? AND digest=?', p, digest).map((x) => x.n))
        check(Number.isInteger(n) && n >= 0 && n < 500)
        if (action === '/download') {
          const row = get('SELECT data FROM bundles WHERE project=? AND digest=? AND n=?', p, digest, n)
          check(row, 'Round unavailable', 404)
          return reply({ data: Buffer.from(row.data).toString('base64') })
        }
        requireEditor()
        check(typeof b.data === 'string')
        const buf = Buffer.from(b.data, 'base64')
        check(buf[0] === 31 && buf[1] === 139, 'Expected compressed replay')
        check(usage(p) + buf.length <= quota, 'Storage limit reached', 413)
        run('INSERT OR IGNORE INTO bundles VALUES(?,?,?,?)', p, digest, n, buf)
        return reply({})
      }
      check(false, 'Unknown action', 404)
    } catch (e) {
      reply({ error: e.status ? e.message : 'Team service error' }, e.status || 500)
    }
  })
  const sockets = new WebSocketServer({ server, path: '/events', maxPayload: 2048, perMessageDeflate: false })
  sockets.on('connection', (socket, req) => {
    socket.on('error', () => socket.terminate())
    const timer = setTimeout(() => socket.close(), 5000)
    socket.on('close', () => {
      clearTimeout(timer)
      clients.delete(socket)
    })
    socket.once('message', (raw) => {
      try {
        if (req.headers.origin && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(req.headers.origin))
          return socket.close()
        const { token, project } = JSON.parse(raw.toString())
        const person = get('SELECT id,team FROM members WHERE token=?', hash(token))
        if (!person || !get('SELECT id FROM projects WHERE team=? AND id=?', person.team, project))
          return socket.close()
        clearTimeout(timer)
        clients.set(socket, { ...person, project })
        socket.send('refresh')
      } catch {
        socket.close()
      }
    })
  })
  server.on('close', () => {
    sockets.close()
    db.close()
  })
  return server
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('.data', { recursive: true })
  const setup = process.env.OPENBOX_TEAM_SETUP || secret()
  if (setup.length < 24) throw Error('Use an owner key with at least 24 characters')
  const port = Number(process.env.OPENBOX_TEAM_PORT || 5275)
  teamService('.data/teams.sqlite', setup).listen(port, '127.0.0.1', () => {
    console.log('Openbox Teams http://127.0.0.1:' + port)
    if (!process.env.OPENBOX_TEAM_SETUP) console.log('Private owner setup key (this run only): ' + setup)
  })
}
