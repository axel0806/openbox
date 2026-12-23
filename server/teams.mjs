import { WebSocketServer } from 'ws'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { teamApi, secret, hash, check } from './team-api.mjs'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const browserOrigins = new Set([
  'https://axel0806.github.io',
  'https://openbox-cs2.vercel.app',
  ...(process.env.OPENBOX_TEAM_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
])
const allowed = (origin) =>
  /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin) || browserOrigins.has(origin)
export function teamService(file, setup, quota = 1024 ** 3) {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode=WAL')
  const clients = new Map()
  const { handle, subscribe } = teamApi(db, setup && hash(setup), quota, clients)
  const server = createServer(async (req, res) => {
    const reply = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    try {
      const origin = req.headers.origin
      if (origin) {
        check(allowed(origin), 'Viewer origin not allowed on this hub', 403)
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
      return handle(req.url, b, req.headers.authorization || '', reply)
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
        if (req.headers.origin && !allowed(req.headers.origin)) return socket.close()
        const { token, project } = JSON.parse(raw.toString())
        const person = subscribe(token, project)
        if (!person) return socket.close()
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
  server.createTeam = (name, project) => handle('/join', { code: setup, name, project }, '', (value) => value)
  server.stopHub = () => {
    for (const socket of sockets.clients) socket.terminate()
    server.close()
    server.closeAllConnections()
  }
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
