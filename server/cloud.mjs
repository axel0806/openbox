import { DurableObject } from 'cloudflare:workers'
import { teamApi, check } from './team-api.mjs'

function database(sql) {
  return {
    maxBlob: 2_000_000,
    exec: (query) => sql.exec(query),
    prepare(query) {
      const all = (...args) => sql.exec(query, ...args).toArray()
      return {
        all,
        get: (...args) => all(...args)[0],
        run(...args) {
          sql.exec(query, ...args)
          return {
            get lastInsertRowid() {
              return sql.exec('SELECT last_insert_rowid() as id').one().id
            },
          }
        },
      }
    },
  }
}

export class TeamRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const clients = {
      *[Symbol.iterator]() {
        for (const ws of ctx.getWebSockets()) {
          const sub = ws.deserializeAttachment()
          if (sub?.id) yield [ws, sub]
        }
      },
      delete() {}, // Cloudflare removes closed sockets.
    }
    this.api = teamApi(database(ctx.storage.sql), env.SETUP_HASH, 512 * 1024 ** 2, clients)
  }
  async fetch(req) {
    const origin = req.headers.get('Origin')
    const headers = {
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': origin || 'null',
      Vary: 'Origin',
    }
    const reply = (data, status = 200) => Response.json(data, { status, headers })
    try {
      const path = new URL(req.url).pathname
      if (path === '/events') {
        check(req.headers.get('Upgrade')?.toLowerCase() === 'websocket')
        const [client, ws] = Object.values(new WebSocketPair())
        this.ctx.acceptWebSocket(ws)
        ws.serializeAttachment({ deadline: Date.now() + 5000 })
        if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 5100)
        return new Response(null, { status: 101, webSocket: client })
      }
      const limit = path === '/upload' ? 12 * 1024 * 1024 : 500000
      const length = Number(req.headers.get('content-length'))
      check(length > 0 && length <= limit, 'Invalid payload size', 413)
      const body = await req.json().catch(() => null)
      return this.ctx.storage.transactionSync(() =>
        this.api.handle(path, body, req.headers.get('Authorization') || '', reply),
      )
    } catch (e) {
      if (!e.status) console.error(e.message)
      return reply({ error: e.status ? e.message : 'Team service error' }, e.status || 500)
    }
  }
  async alarm() {
    let next = Infinity
    for (const ws of this.ctx.getWebSockets()) {
      const deadline = ws.deserializeAttachment()?.deadline
      if (!deadline) continue
      if (deadline <= Date.now()) ws.close(4003, 'Authentication required')
      else next = Math.min(next, deadline)
    }
    if (isFinite(next)) await this.ctx.storage.setAlarm(next)
  }
  webSocketMessage(ws, raw) {
    try {
      if (
        typeof raw === 'string' &&
        raw.length <= 2048 &&
        ws.deserializeAttachment()?.deadline > Date.now()
      ) {
        const { token, project } = JSON.parse(raw)
        const sub = this.api.subscribe(token, project)
        if (sub) {
          ws.serializeAttachment(sub)
          ws.send('refresh')
          return
        }
      }
    } catch {}
    ws.close(4003, 'Access ended')
  }
}

export default {
  fetch(req, env) {
    if (new URL(req.url).protocol !== 'https:') return new Response(null, { status: 403 })
    const origin = req.headers.get('Origin')
    if (
      origin &&
      origin !== new URL(req.url).origin &&
      !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
    )
      return new Response(null, { status: 403 })
    const path = new URL(req.url).pathname
    if (req.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin || 'null',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Max-Age': '3600',
          Vary: 'Origin',
        },
      })
    if (path === '/health') return Response.json({ ok: true })
    if (
      path !== '/events' &&
      (req.method !== 'POST' || req.headers.get('content-type') !== 'application/json')
    )
      return new Response(null, { status: 404 })
    return env.TEAMS.getByName('main').fetch(req)
  },
}
