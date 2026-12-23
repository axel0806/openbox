import { localWeb, hosted, browserCache } from './browser'
import { useSyncExternalStore } from 'react'
import { api, read, save, type Pin, type Match } from './model'
import type { Stroke } from './Stratbook'

export type Session = { url: string; token: string; team: string; id: string }
type Member = {
  id: string
  name: string
  role: 'owner' | 'editor' | 'viewer'
  participate: number
  online: boolean
}
export type Link = { n: number; time: number; until?: number; note?: string; exception?: boolean }
export type Post = {
  kind: 'match' | 'pin' | 'task' | 'reply' | 'playlist' | 'strat' | 'finding' | 'drawing'
  text: string
  digest?: string
  map?: string
  n?: number
  time?: number
  pin?: Pin
  strokes?: Stroke[]
  links?: Link[]
  book?: string
  assignee?: string
  done?: boolean
  parent?: string
  deleted?: boolean
  bundle?: boolean
  starts?: number[]
  schema?: number
}
export type Change = { seq: number; entity: string; author: string; created: number; body: Post }
type Pending = {
  op: string
  entity: string
  base: number
  body: Post
  project: string
  conflict?: Change
  error?: string
}
export type Playback = { digest: string; n: number; time: number; playing: boolean; speed: number }
type Live = Playback & { offered?: boolean; id: string; name: string; seq: number; at: number }
type Snapshot = {
  me: Member
  members: Member[]
  projects: { name: string; id: string }[]
  project: string
  changes: Change[]
  bytes: number
  quota: number
  live: Live | null
  now: number
}
type State = {
  session?: Session
  project: string
  data?: Snapshot
  pending: Pending[]
  error: string
  present: boolean
  follow: boolean
}
export const exampleDigest = '0'.repeat(64)
export function fingerprint(m: Match, library: { id: string; digest?: string }[]) {
  return m.id.startsWith('team-')
    ? m.id.slice(5)
    : library.find((d) => d.id === m.id)?.digest || (m.id === 'example' ? exampleDigest : '')
}
const listeners = new Set<() => void>()
let state: State = {
  session: read<Session | undefined>('teamSession', undefined),
  pending: [],
  project: '',
  error: '',
  present: false,
  follow: false,
}
function notify(p: Partial<State>) {
  state = { ...state, ...p }
  listeners.forEach((f) => f())
}
export const useTeam = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => state,
  )
export const teamState = () => state
const key = (s: Session) => 'team:' + s.url + '/' + s.id
let saving = Promise.resolve()
const cache = (s: Session, value?: object | null) =>
  hosted || localWeb
    ? browserCache<Partial<State>>(key(s), value)
    : api<Partial<State>>('team-cache', JSON.stringify({ scope: key(s), value }))
async function restore(s: Session) {
  const local = read<Partial<State>>(key(s), {})
  await saving
  const stored = await cache(s).catch(() => ({}) as Partial<State>)
  if (state.session !== s) return
  const project = local.project ?? stored.project ?? ''
  notify({
    session: s,
    project,
    pending: local.pending ?? stored.pending ?? [],
    data: stored.project === project ? stored.data : undefined,
    error: '',
    follow: false,
    present: false,
  })
}
let ready = state.session ? restore(state.session) : Promise.resolve()
function persist(s: Session, patch: Partial<State>) {
  const { project, data, pending } = { ...state, ...patch }
  const value = { project, data: data ? { ...data, live: null } : undefined, pending }
  save(key(s), { project, pending })
  saving = saving
    .then(() => cache(s, value))
    .then(() => {})
    .catch(() => {
      if (state.session === s) notify({ error: 'Unable to update offline cache. Check available storage.' })
    })
  notify(patch)
}
class RequestError extends Error {
  constructor(
    message: string,
    public code: number,
    public current?: Change,
  ) {
    super(message)
  }
}
export async function call<T>(
  action: string,
  body: object = {},
  s = state.session,
  project = state.project,
): Promise<T> {
  if (!s) throw Error('Join a team first')
  const res = await fetch(s.url + '/' + action, {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20000),
    headers: {
      'Content-Type': 'application/json',
      ...(s.token ? { Authorization: 'Bearer ' + s.token } : {}),
    },
    body: JSON.stringify({ ...body, project }),
  })
  const result = await res.json()
  if (!res.ok) throw new RequestError(result.error || 'Sync failed', res.status, result.current)
  return result
}
export async function join(url: string, code: string, name: string, projectName: string) {
  const u = new URL(url)
  if (
    (u.protocol !== 'https:' &&
      !(u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname))) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash
  )
    throw Error('Use HTTPS or a local team host.')
  const remote = u.href.replace(/\/$/, '')
  const s = code.startsWith('member:')
    ? { url: remote, token: code.slice(7), id: '', team: '' }
    : {
        ...(await call<Session>(
          'join',
          { name, code },
          { url: remote, id: '', team: '', token: '' },
          projectName,
        )),
        url: remote,
      }
  await connect(s)
}
export async function createTeam(name: string, project: string) {
  await connect(await api<Session>('team-create', JSON.stringify({ name, project })))
}
async function connect(s: Session) {
  if (!s.id) {
    const { me } = await call<Snapshot>('sync', {}, s, '')
    s.id = me.id
  }
  if (!s.id || !s.token) throw Error('Invalid membership response')
  save('teamSession', s)
  notify({ session: s })
  ready = restore(s)
  await ready
  await sync()
}
export function leave() {
  if (state.present) void call('live', { stop: true }).catch(() => {})
  save('teamSession', null)
  notify({
    session: undefined,
    project: '',
    data: undefined,
    pending: [],
    error: '',
    follow: false,
    present: false,
  })
}
export function switchProject(project: string) {
  if (state.present) void call('live', { stop: true }).catch(() => {})
  persist(state.session!, { project, data: undefined, follow: false, present: false, error: '' })
  void sync()
}
export function post(body: Post, prior?: Change) {
  if (!state.session || !state.data) throw Error('Connect to a project first')
  const item: Pending = {
    op: crypto.randomUUID(),
    entity: prior?.entity || crypto.randomUUID(),
    base: prior?.seq || 0,
    project: state.project,
    body,
  }
  persist(state.session, { pending: [...state.pending, item] })
  void sync()
}
export function resolve(item: Pending, choice: 'discard' | 'retry' | 'copy') {
  const next = state.pending.filter((p) => p.op !== item.op)
  if (choice !== 'discard')
    next.push({
      ...item,
      ...(choice === 'copy' ? { op: crypto.randomUUID(), entity: crypto.randomUUID(), base: 0 } : {}),
      error: undefined,
      conflict: undefined,
    })
  persist(state.session!, { pending: next })
  void sync()
}
export function broadcast(present: boolean) {
  if (!present && state.present) void call('live', { stop: true }).catch(() => {})
  notify({ present, follow: false })
}
export function follow(enabled: boolean) {
  notify({ follow: enabled })
}
let syncing = false,
  again = false
export async function sync() {
  await ready
  if (syncing) {
    again = true
    return
  }
  const { session: s, project } = state
  if (!s) return
  syncing = true
  const valid = () => state.session === s && project === state.project
  try {
    for (const item of state.pending.filter((p) => p.project === project && !p.error)) {
      if (!valid()) return
      try {
        await call('write', item, s, project)
        if (valid()) persist(s, { pending: state.pending.filter((p) => p.op !== item.op) })
      } catch (e) {
        if (!(e instanceof RequestError) || e.code >= 500 || e.code === 401) throw e
        if (valid())
          persist(s, {
            pending: state.pending.map((p) =>
              p.op === item.op ? { ...p, error: e.message, conflict: e.current } : p,
            ),
          })
      }
    }
    if (!valid()) return
    const old = state.data
    const data = await call<Snapshot>('sync', { after: old?.changes.at(-1)?.seq || 0 }, s, project)
    if (!valid()) return
    if (data.changes.length >= 100) again = true
    const changed =
      !old ||
      data.changes.length > 0 ||
      JSON.stringify(data.members) !== JSON.stringify(old.members) ||
      JSON.stringify(data.projects) !== JSON.stringify(old.projects)
    const records = new Map(old?.changes.map((c) => [c.entity, c]))
    for (const c of data.changes) records.set(c.entity, c)
    data.changes = [...records.values()].sort((a, b) => a.seq - b.seq)
    const patch = {
      project: data.project,
      data,
      error: '',
      follow:
        state.follow &&
        !!data.live &&
        (!old?.live || data.live.id === old.live.id || old.live.id === data.me.id),
      present: state.present && data.me.role !== 'viewer',
    }
    if (changed) persist(s, patch)
    else notify(patch)
  } catch (e) {
    if (valid()) {
      if (e instanceof RequestError && e.code === 401) {
        localStorage.removeItem('ob:' + key(s))
        void saving.then(() => cache(s, null)).catch(() => {})
        leave()
      } else if (e instanceof RequestError && e.code === 404 && project) switchProject('')
      else
        notify({
          error:
            e instanceof RequestError ? e.message : 'Offline. Changes stay on this device until reconnected.',
          follow: false,
          present: false,
        })
    }
  } finally {
    syncing = false
    if (again) {
      again = false
      void sync()
    }
  }
}
export function startSync(playback: () => Playback | null) {
  let socket: WebSocket | undefined
  let channel = ''
  function watch() {
    const { session, project } = state
    const next = session && project ? session.id + '/' + project : ''
    if (next === channel) return
    socket?.close()
    channel = next
    if (!session || !project) return
    const ws = new WebSocket(session.url.replace(/^http/, 'ws') + '/events')
    socket = ws
    ws.onopen = () => ws.send(JSON.stringify({ token: session.token, project }))
    ws.onmessage = () => {
      if (ws === socket) void sync()
    }
    ws.onclose = (e) => {
      if (ws === socket) {
        if (e.code === 4003) void sync()
        channel = ''
      }
    }
  }
  listeners.add(watch)
  let active = true,
    seq = Date.now(),
    timer = 0
  async function poll() {
    if (!active) return
    watch()
    if (state.session) {
      const pos = playback()
      if (
        state.present &&
        (!pos ||
          !state.data?.changes.some(
            (c) => !c.body.deleted && c.body.kind === 'match' && c.body.digest === pos.digest,
          ))
      )
        broadcast(false)
      if (state.present && pos) {
        try {
          await call('live', { ...pos, seq: ++seq })
        } catch (e) {
          notify({ present: false, error: (e as Error).message })
        }
      }
      await sync()
    }
    // Push delivers changes immediately. Keep presence fresh without duplicate follower polls.
    const connected = socket?.readyState === WebSocket.OPEN
    const delay = state.present ? 600 : state.follow && !connected ? 600 : connected ? 5000 : 2400
    if (active) timer = window.setTimeout(poll, delay)
  }
  void poll()
  window.addEventListener('online', sync)
  return () => {
    active = false
    listeners.delete(watch)
    socket?.close()
    clearTimeout(timer)
    window.removeEventListener('online', sync)
  }
}
