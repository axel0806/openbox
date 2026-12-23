import { localWeb, hosted, takeInvite } from './browser'
import { useEffect, useState, type ReactNode } from 'react'
import { Users, RefreshCw, Radio, ArrowUpRight, Copy } from 'lucide-react'
import {
  broadcast,
  call,
  fingerprint,
  follow,
  join,
  createTeam,
  leave,
  post,
  resolve,
  switchProject,
  sync,
  teamState,
  useTeam,
  type Change,
  type Post,
  type Link,
} from './teamClient'
import { uploadReplay, downloadReplay } from './teamReplay'
import { api, clock, mapName, read, type Match, type Pin, type Library } from './model'
import { parseBook, type Stroke } from './Stratbook'
import { matchKey, type Playlist } from './playlist'
import './teams.css'

type Props = {
  game?: Match
  lib: Library
  round: number
  time: number
  notes: Pin[]
  strokes: Stroke[]
  draft?: Partial<Post>
  fetchGame: (id: string) => Promise<Match>
  review: (match: Match, links: Link[], post: Post) => void
  importDemo: () => void
}
export function exportData(name: string, data: unknown) {
  const a = document.createElement('a')
  a.download = 'openbox-' + name + '.json'
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export default function Teams(props: Props) {
  const { game, lib, round, time, notes, strokes, draft } = props
  const state = useTeam(),
    { session, data, project, pending, error } = state
  const [tab, go] = useState(draft && state.data?.me.role !== 'viewer' ? 'Share' : 'Activity')
  const [message, tell] = useState('')
  const [busy, wait] = useState(false)
  const [invite, code] = useState('')
  const [history, versions] = useState<Change[]>([])
  const [search, filter] = useState('')
  const [scope, setScope] = useState('Open')
  const [preview, prepare] = useState<Post>()
  const [editing, edit] = useState<Change>()
  const [thread, expand] = useState('')
  const [reply, respond] = useState('')
  const [url, host] = useState('http://127.0.0.1:5275')
  const [invitation] = useState(takeInvite)
  const [mode, setMode] = useState('Join')
  type Hub = { host: string; canCreate: boolean; running?: boolean; error?: string }
  const [config, configure] = useState<Hub>()
  const controlHub =
    config?.canCreate && !hosted && !localWeb ? (
      <div className="team-row">
        <small>{config.running ? 'Hosting on ' + config.host : config.error || 'Local hub stopped'}</small>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              if (
                config.running &&
                !confirm('Stop the hub and disconnect all connected teammates? Saved work stays on this PC.')
              )
                return
              configure(await api<Hub>('team-hub', JSON.stringify({ enabled: !config.running })))
              if (!config.running) await sync()
            })
          }
        >
          {config.running ? 'Stop hub' : 'Start hub'}
        </button>
      </div>
    ) : null
  useEffect(() => {
    if (localWeb) {
      configure({ host: 'http://127.0.0.1:5275', canCreate: false })
      return
    }
    if (hosted) {
      configure({ host: location.origin, canCreate: false })
      return
    }
    void api<Hub>('team-config')
      .then((c) => {
        configure(c)
        host(c.host)
      })
      .catch(() => tell('Update or restart the local viewer to use Teams.'))
  }, [])
  const custom = mode === 'Custom host',
    creating = mode === 'Host here'
  const supportsLinks =
    session?.url === 'https://openbox-teams.openbox-sync-f19f2b.workers.dev' ||
    (!localWeb && config?.canCreate === false && session?.url === config.host)
  const [kind, choose] = useState<Post['kind']>(draft?.kind ?? (hosted ? 'task' : 'match'))
  const [text, write] = useState(draft?.text || '')
  const [assignee, assign] = useState('')
  const [source, pick] = useState(draft?.pin?.id ?? '')
  const [replace, setReplace] = useState<Change>()
  const [bundle, include] = useState(false)
  const [frozen, freeze] = useState<{ game: Match; project: string }>()
  async function run(fn: () => Promise<void>) {
    wait(true)
    tell('')
    try {
      await fn()
    } catch (e) {
      tell(
        e instanceof TypeError
          ? 'Could not reach the team host. Check the address and connection.'
          : (e as Error).message,
      )
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (!hosted || !data || !session || busy || !location.hash.startsWith('#review=')) return
    const params = new URLSearchParams(location.hash.slice(1))
    const target = params.get('project')
    if (target && target !== project && data.projects.some((p) => p.id === target)) {
      switchProject(target)
      return
    }
    const match = data.changes.find(
      (c) =>
        c.body.kind === 'match' && !c.body.deleted && c.body.bundle && c.body.digest === params.get('review'),
    )
    window.history.replaceState(null, '', location.pathname)
    if (!match || target !== project) {
      tell('This replay is unavailable in your project. Ask the sender to check access.')
      return
    }
    void run(() => view(match.body, [{ n: Number(params.get('round')) - 1, time: Number(params.get('t')) }]))
  }, [data, project, session, busy])
  const status = (
    <>
      {(message || error) && (
        <p role="status" className="team-message">
          {message || error}
        </p>
      )}
    </>
  )
  if (!session)
    return (
      <div className="teams team-connect">
        {!hosted && <Users size={25} />}
        <h3>{hosted ? 'Join your team' : 'Work with your team'}</h3>

        <p>
          {hosted
            ? invitation
              ? 'Invitation ready. Enter your name to join.'
              : 'Open shared matches, review tasks and follow live playback.'
            : 'Only items you publish are shared. Your demos and voice recordings stay on this device.'}
        </p>
        {!hosted && (
          <div className="team-tabs">
            {['Join', ...(config?.canCreate ? ['Host here'] : []), 'Custom host'].map((m) => (
              <button
                key={m}
                disabled={busy}
                aria-pressed={mode === m}
                onClick={() => {
                  setMode(m)
                  tell('')
                }}
              >
                {m}
              </button>
            ))}
          </div>
        )}
        {creating && (
          <>
            <p>
              Create a new team on this PC. The hub starts with Openbox until you stop it. Remote teammates
              need an HTTPS proxy to the hub port only.
            </p>
            {controlHub}
          </>
        )}
        <form
          key={mode}
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            const name = String(f.get('name')).trim(),
              project = String(f.get('project') || '').trim()
            void run(() =>
              creating
                ? createTeam(name, project).then(() => configure((c) => c && { ...c, running: true }))
                : join(!hosted ? url.trim() : config!.host, String(f.get('code')).trim(), name, project),
            )
          }}
        >
          {!hosted && !creating && (
            <label>
              Team host
              <input type="url" required value={url} onChange={(e) => host(e.target.value)} />
            </label>
          )}
          <label>
            Display name
            <input name="name" required maxLength={70} placeholder="Your name" />
          </label>
          {!creating && (
            <label>
              {custom ? 'Invitation or owner key' : 'Invitation or member key'}
              <input
                name="code"
                defaultValue={invitation}
                type="password"
                autoComplete="off"
                required
                placeholder="Paste your private code"
              />
            </label>
          )}
          {(creating || custom) && (
            <label>
              First project
              <input name="project" required defaultValue="Match review" maxLength={80} />
            </label>
          )}
          <button className="btn primary" disabled={busy || (!custom && !config)}>
            {busy ? 'Connecting…' : creating ? 'Create team' : hosted ? 'Join team' : 'Connect to team'}
          </button>
        </form>
        {status}
        <p>
          {custom
            ? 'Use only a host you trust.'
            : creating
              ? 'Use Join with your private member key to return to an existing team. Each creation starts a separate team.'
              : invitation
                ? 'This invitation works once. Save your private access key from Members after joining.'
                : 'Ask your team owner for a single-use invitation. Returning members can paste their saved key.'}
        </p>
      </div>
    )
  if (!data)
    return (
      <div className="teams">
        {status}
        {controlHub}
        <p>Connecting to project…</p>
        <button className="btn" onClick={() => void sync()}>
          Retry sync
        </button>
        <button className="btn" onClick={leave}>
          Disconnect
        </button>
      </div>
    )
  const { members, me, changes, projects, live } = data
  const owner = me.role === 'owner',
    editor = me.role !== 'viewer'
  const name = (id?: string) => members.find((m) => m.id === id)?.name ?? 'Former member'
  const records = changes.filter((c) => !c.body.deleted).reverse()
  const digest = game ? fingerprint(game, lib.demos) : ''
  const shared = (d?: string) => records.find((c) => c.body.kind === 'match' && c.body.digest === d)
  const mine = records.filter((c) => c.body.kind === 'task' && c.body.assignee === me.id && !c.body.done)
  const queue = pending.filter((p) => p.project === project)
  const lists = Object.values(read<Record<string, Playlist>>('playlists', {})).filter(
    (l) => game && l.items.some((i) => i.match === matchKey(game)),
  )
  const book =
    read<{ entries: ReturnType<typeof parseBook> }>('strats', { entries: [] })?.entries?.filter(
      (e) => e.snapshot.demo === game?.id,
    ) ?? []
  const current = shared(digest)
  const save = (value: Post, prior?: Change) => {
    post(value, prior)
    tell('')
    assign('')
    pick('')
    include(false)
    go('Activity')
    prepare(undefined)
    setReplace(undefined)
    edit(undefined)
    write('')
    choose(hosted ? 'task' : 'match')
    filter('')
  }
  function build(): Post {
    if (!game || !digest) throw Error('Refresh the library to identify this match.')
    const base = { kind, digest, map: game.Map, n: round, time, text: text.trim() }
    if (kind === 'match')
      return {
        ...base,
        n: 0,
        time: 0,
        schema: 1,
        starts: game.Rounds.map((r) => Math.round(r.Start * 64)),
        bundle: bundle || current?.body.bundle,
        text: game.Rounds[0].Teams.join(' vs ') + ' / ' + mapName(game.Map),
      }
    if (kind === 'pin') {
      const pin = notes.find((p) => p.id === source)
      if (!pin) throw Error('Choose a comment or right-click the radar to create one.')
      return {
        ...base,
        kind: assignee ? 'task' : 'pin',
        assignee: assignee || undefined,
        text: pin.text,
        n: pin.round,
        time: pin.time,
        pin,
      }
    }
    if (kind === 'drawing') {
      if (!strokes.length) throw Error('Draw on the current round first.')
      return { ...base, strokes, text: base.text || 'Round ' + (round + 1) + ' drawing' }
    }
    if (kind === 'playlist') {
      const list = lists[Number(source)]
      if (!list) throw Error('Choose a playlist.')
      const links = list.items
        .filter((i) => i.match === matchKey(game))
        .map(({ round: n, time, until, note }) => ({ n, time, until, note }))
      return { ...base, text: list.title, n: links[0].n, time: links[0].time, links }
    }
    if (kind === 'strat') {
      const item = book.find((x) => x.id === source)
      if (!item) throw Error('Choose a saved strategy from this match.')
      const strategy = { ...item, snapshot: { ...item.snapshot, demo: 'team-' + digest } }
      return {
        ...base,
        text: item.title,
        n: item.snapshot.round - 1,
        time: item.snapshot.time,
        book: JSON.stringify({ version: 1, entries: [strategy] }),
        strokes: item.snapshot.strokes,
      }
    }
    if (!base.text) throw Error('Add a description first.')
    if (kind === 'finding' && draft?.links) {
      if (draft.digest !== digest) throw Error('Reopen the original match to share this finding.')
      return {
        ...base,
        links: draft.links,
        n: draft.links[0]?.n ?? round,
        time: draft.links[0]?.time ?? time,
      }
    }
    return { ...base, assignee: assignee || undefined, done: false }
  }
  async function view(body: Post, links?: Link[]) {
    const local = lib.demos.find((d) => d.digest === body.digest)
    const manifest = shared(body.digest)?.body
    const match =
      digest === body.digest
        ? game
        : local
          ? await props.fetchGame(local.id)
          : manifest?.bundle
            ? await downloadReplay(manifest, tell)
            : null
    if (!match && hosted) throw Error('Ask an editor to include the 2D replay first.')
    if (!match) throw Error('Import the matching demo or ask an editor to share its 2D replay.')
    const hits = links ?? [{ n: body.n ?? 0, time: body.time ?? 0 }]
    if (
      hits.some(
        (h) =>
          !Number.isInteger(h.n) ||
          !match.Rounds[h.n] ||
          !Number.isFinite(h.time) ||
          h.time < 0 ||
          h.time > match.Rounds[h.n].Duration + 1,
      )
    )
      throw Error('Replay timestamps do not match.')
    if (teamState().project !== project) throw Error('Project changed.')
    tell('')
    props.review(match, hits, body)
  }
  function role(id: string, role: string, participate = false) {
    if (role === 'remove' && !confirm('Remove ' + name(id) + ' from all team projects?')) return
    void run(async () => {
      await call('member', { id, role, participate })
      await sync()
    })
  }
  function card(c: Change): ReactNode {
    const { body: b, entity } = c
    const replies = records.filter((x) => x.body.parent === entity).reverse()
    const matching =
      digest === b.digest || lib.demos.some((d) => d.digest === b.digest) || shared(b.digest)?.body.bundle
    const canReply = editor || !!me.participate
    const links = b.links || []
    return (
      <article key={entity}>
        <div className="team-row">
          <b>{b.kind}</b>
          <span>{name(c.author)}</span>
          {b.n !== undefined && b.kind !== 'match' && (
            <small>
              R{b.n + 1} · {clock(b.time ?? 0)}
            </small>
          )}
          <small>{new Date(c.created).toLocaleString()}</small>
          {b.assignee && <span>Assigned to {name(b.assignee)}</span>}
          {b.kind === 'task' && <small>{b.done ? 'Resolved' : 'Open'}</small>}
        </div>
        <h4>{b.text}</h4>
        {b.kind === 'match' && (
          <p>
            {b.starts?.length} rounds · {b.bundle ? '2D replay included' : 'Reference only'}
          </p>
        )}
        <div className="team-row">
          {matching ? (
            <button
              className="btn primary"
              disabled={busy}
              onClick={() =>
                void run(() => view(b, links.length ? links.filter((l) => !l.exception) : undefined))
              }
            >
              {links.length
                ? 'Review ' + links.filter((l) => !l.exception).length + ' moments'
                : 'Open replay'}{' '}
              <ArrowUpRight size={13} />
            </button>
          ) : hosted ? (
            <small>Ask an editor to include the 2D replay.</small>
          ) : (
            <button className="btn" onClick={props.importDemo}>
              Import matching demo
            </button>
          )}
          {matching && links.some((l) => l.exception) && (
            <button
              className="btn"
              onClick={() =>
                void run(() =>
                  view(
                    b,
                    links.filter((l) => l.exception),
                  ),
                )
              }
            >
              Counterexamples
            </button>
          )}
          {b.book && (
            <button
              className="btn"
              onClick={() =>
                void run(async () => exportData('strategy', { version: 1, entries: parseBook(b.book!) }))
              }
            >
              Download strat
            </button>
          )}
          {b.kind === 'task' && (editor || (canReply && b.assignee === me.id)) && (
            <button className="btn" onClick={() => post({ ...b, done: !b.done }, c)}>
              {b.done ? 'Reopen' : 'Resolve'}
            </button>
          )}
          <button
            className="btn"
            onClick={() => {
              expand(thread === entity ? '' : entity)
              respond('')
            }}
          >
            {replies.length} replies
          </button>
          {editor && b.digest === digest && ['strat', 'playlist', 'drawing'].includes(b.kind) && (
            <button
              className="btn"
              onClick={() => {
                setReplace(c)
                edit(undefined)
                choose(b.kind)
                pick('')
                prepare(undefined)
                go('Share')
              }}
            >
              New revision
            </button>
          )}
          {editor && game && (
            <button
              className="btn"
              onClick={() => {
                setReplace(undefined)
                edit(c)
                write(b.text)
                assign(b.assignee || '')
                prepare(undefined)
                go('Share')
              }}
            >
              Edit
            </button>
          )}
          <button
            className="btn"
            onClick={() => void run(async () => versions(await call<Change[]>('history', { entity })))}
          >
            History
          </button>
          {editor && (
            <button
              className="btn"
              onClick={() => {
                if (confirm('Remove this item from the team feed?')) post({ ...b, deleted: true }, c)
              }}
            >
              Remove
            </button>
          )}
        </div>
        {links.length > 0 && (
          <details>
            <summary>Round links</summary>
            {links.map((l, i) => (
              <button
                key={i}
                className="btn"
                disabled={!matching}
                onClick={() => void run(() => view(b, [l]))}
              >
                {l.exception ? 'Exception · ' : ''}R{l.n + 1} · {clock(l.time)} {l.note}
              </button>
            ))}
          </details>
        )}
        {thread === entity && (
          <div className="team-thread">
            {replies.map((x) => (
              <p key={x.entity}>
                <b>{name(x.author)}</b> {x.body.text}
              </p>
            ))}
            {canReply && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (reply.trim()) {
                    post({ kind: 'reply', parent: entity, text: reply.trim() })
                    respond('')
                  }
                }}
              >
                <input
                  aria-label="Reply"
                  value={reply}
                  placeholder="Reply to this thread"
                  maxLength={2000}
                  onChange={(e) => respond(e.target.value)}
                />
                <button className="btn">Reply</button>
              </form>
            )}
          </div>
        )}
      </article>
    )
  }
  const tabs = ['Activity', 'Tasks', 'Matches', ...(editor && game ? ['Share'] : []), 'Members']
  const visible = records.filter(
    ({ body: b }) =>
      b.kind !== 'reply' &&
      (tab === 'Tasks'
        ? b.kind === 'task' &&
          (scope === 'Mine' ? b.assignee === me.id && !b.done : scope === 'Resolved' ? b.done : !b.done)
        : tab === 'Matches'
          ? b.kind === 'match'
          : true) &&
      b.text.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <div className="teams">
      <div className="team-row">
        <select
          aria-label="Team project"
          value={project}
          disabled={busy}
          onChange={(e) => switchProject(e.target.value)}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <small>
          {me.name} · {me.role} · {members.filter((m) => m.online).length} online
        </small>
        <button className="btn" onClick={() => void sync()}>
          <RefreshCw size={13} />
          {queue.length ? queue.length + ' pending' : error ? 'Retry' : 'Synced'}
        </button>
        {!hosted && current?.body.bundle && supportsLinks && (
          <button
            className="btn"
            title={'Copy browser link to R' + (round + 1) + ' at ' + clock(time)}
            onClick={() =>
              void run(async () => {
                const params = new URLSearchParams({
                  review: digest,
                  project,
                  round: String(round + 1),
                  t: String(Math.round(time * 1000) / 1000),
                })
                await navigator.clipboard.writeText(session.url + '/#' + params)
                tell(
                  'Browser link copied for R' +
                    (round + 1) +
                    ' at ' +
                    clock(time) +
                    '. Only team members can open it.',
                )
              })
            }
          >
            <Copy size={13} />
            Copy browser link
          </button>
        )}
        {editor && current && !state.present && !live && (
          <button className="btn" onClick={() => broadcast(true)}>
            <Radio size={14} />
            Present playback
          </button>
        )}
        {live?.id === me.id && live.offered && (
          <button className="btn primary" onClick={() => broadcast(true)}>
            Accept presentation
          </button>
        )}
        {state.present && (
          <select
            aria-label="Pass presentation"
            value=""
            onChange={(e) => {
              const id = e.target.value
              if (id)
                void run(async () => {
                  await call('handoff', { id })
                  follow(true)
                  await sync()
                })
            }}
          >
            <option value="">Pass to...</option>
            {members
              .filter((m) => m.id !== me.id && m.online && m.role !== 'viewer')
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </select>
        )}
        {state.present && (
          <button className="btn" onClick={() => broadcast(false)}>
            End presentation
          </button>
        )}
        {live && live.id !== me.id && (
          <button
            className="btn"
            onClick={() =>
              void run(async () => {
                if (state.follow) return follow(false)
                if (live.digest !== digest) {
                  const match = shared(live.digest)
                  if (!match) throw Error('Presenter needs to share this match.')
                  await view(match.body, [{ n: live.n, time: live.time }])
                }
                follow(true)
              })
            }
          >
            {state.follow ? 'Stop following' : 'Follow ' + live.name}
          </button>
        )}
      </div>
      <div className="team-tabs">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              go(t)
              tell('')
              versions([])
            }}
          >
            {t}
            {t === 'Tasks' && mine.length ? ' (' + mine.length + ')' : ''}
          </button>
        ))}
      </div>
      {status}
      {queue.map((item) => (
        <div className="team-row" key={item.op}>
          <span>
            {item.error || 'Pending'} · {item.body.text}
          </span>
          {item.error && (
            <>
              {item.conflict && <span>Current version · {item.conflict.body.text}</span>}
              <button className="btn" onClick={() => resolve(item, item.conflict ? 'copy' : 'retry')}>
                {item.conflict ? 'Keep as copy' : 'Retry'}
              </button>
              <button className="btn" onClick={() => resolve(item, 'discard')}>
                Discard mine
              </button>
            </>
          )}
        </div>
      ))}
      {history.length > 0 && (
        <section>
          <button className="btn" onClick={() => versions([])}>
            Close history
          </button>
          {history.map((row) => (
            <p key={row.seq}>
              {new Date(row.created).toLocaleString()} · {name(row.author)} · {row.body.text}
            </p>
          ))}
        </section>
      )}
      {tab === 'Members' ? (
        <>
          {controlHub}
          <small>Connected to {session.url}</small>
          {members.map((m) => (
            <div key={m.id} className="team-row">
              <span>
                {m.online ? '●' : '○'} {m.name}
              </span>
              <small>{m.role}</small>
              {owner && m.id !== me.id && (
                <>
                  <select
                    aria-label={'Role for ' + m.name}
                    value={m.role}
                    onChange={(e) => role(m.id, e.target.value)}
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  {m.role === 'viewer' && (
                    <label>
                      <input
                        type="checkbox"
                        checked={!!m.participate}
                        onChange={(e) => role(m.id, 'viewer', e.target.checked)}
                      />
                      Reply and resolve own tasks
                    </label>
                  )}
                  <button className="btn" onClick={() => role(m.id, 'remove')}>
                    Remove member
                  </button>
                </>
              )}
            </div>
          ))}
          {owner && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  void run(async () =>
                    code(
                      (
                        await call<{ code: string }>('invite', {
                          role: f.get('role'),
                          participate: f.has('reply'),
                        })
                      ).code,
                    ),
                  )
                }}
              >
                <select name="role" aria-label="Invitation role">
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <label>
                  <input type="checkbox" name="reply" />
                  Allow viewer replies and task completion
                </label>
                <button className="btn primary">Create invitation</button>
              </form>
              {invite && (
                <div className="team-row">
                  <input aria-label="Invitation code" readOnly value={invite} />
                  <button className="btn" onClick={() => void navigator.clipboard.writeText(invite)}>
                    <Copy size={14} />
                    Copy code
                  </button>
                  {supportsLinks && (
                    <button
                      className="btn primary"
                      onClick={() =>
                        void run(async () => {
                          await navigator.clipboard.writeText(session.url + '/#invite=' + invite)
                          tell('Invitation link copied. Send it privately to one teammate.')
                        })
                      }
                    >
                      <Copy size={14} />
                      Copy invite link
                    </button>
                  )}
                  <small>
                    Single use · 24 hours ·{' '}
                    {supportsLinks
                      ? 'Opens directly in a browser'
                      : session.url.startsWith('http:')
                        ? 'Send with the public HTTPS address of your hub. The loopback URL only works here.'
                        : 'Send privately with ' + session.url}
                  </small>
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const name = new FormData(e.currentTarget).get('name')
                  void run(async () =>
                    switchProject((await call<{ project: string }>('project', { name })).project),
                  )
                }}
              >
                <input name="name" placeholder="Opponent or project" required maxLength={80} />
                <button className="btn">New project</button>
              </form>
            </>
          )}
          <p>
            {(data.bytes / 1048576).toFixed(1)} MB used of {Math.round(data.quota / 1048576)} MB for replay
            data
          </p>
          <div className="team-row">
            <button className="btn" onClick={() => exportData('project', { members, changes })}>
              Export project records
            </button>
            {owner && projects.length > 1 && (
              <button
                className="btn"
                onClick={() => {
                  if (confirm('Permanently delete this project and all its replays?'))
                    void run(async () => {
                      await call('delete-project')
                      switchProject('')
                    })
                }}
              >
                Delete project
              </button>
            )}
            <button
              className="btn"
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText('member:' + session.token)
                  tell('Private access key copied. Keep this secret to reconnect.')
                })
              }
            >
              Copy my private access key
            </button>
            <button
              className="btn"
              onClick={() => {
                if (confirm('Save your private access key first. Disconnect from this browser?')) leave()
              }}
            >
              Disconnect
            </button>
          </div>
        </>
      ) : tab === 'Share' && editor && game ? (
        <section>
          <h3>
            {replace ? 'Replace ' + replace.body.text : editing ? 'Revise shared item' : 'Share with team'}
          </h3>
          {!preview ? (
            <form
              className="team-compose"
              onSubmit={(e) => {
                e.preventDefault()
                void run(async () => {
                  const value = editing
                    ? {
                        ...editing.body,
                        text: text.trim(),
                        pin: editing.body.pin ? { ...editing.body.pin, text: text.trim() } : undefined,
                        assignee: assignee || undefined,
                      }
                    : build()
                  freeze({ game, project })
                  prepare(value)
                })
              }}
            >
              {!editing && (
                <select
                  aria-label="Share type"
                  value={kind}
                  disabled={!!replace}
                  onChange={(e) => {
                    choose(e.target.value as Post['kind'])
                    pick('')
                    write('')
                    assign('')
                    setReplace(undefined)
                  }}
                >
                  {!hosted && <option value="match">Current match</option>}
                  <option value="pin">Pinned comment</option>
                  <option value="task">Review task</option>
                  <option value="drawing">Current drawing</option>
                  <option value="playlist">Playlist</option>
                  <option value="strat">Strategy</option>
                  <option value="finding">Scouting finding</option>
                </select>
              )}
              <p>
                {game.Rounds[0].Teams.join(' vs ')} · {mapName(game.Map)} · R{round + 1} · {clock(time)}
              </p>
              {!editing && kind === 'match' && (
                <label>
                  <input type="checkbox" checked={bundle} onChange={(e) => include(e.target.checked)} />
                  Include 2D replay for browser access
                </label>
              )}
              {!editing && ['pin', 'playlist', 'strat'].includes(kind) && (
                <select
                  aria-label="Shared item"
                  value={source}
                  onChange={(e) => pick(e.target.value)}
                  required
                >
                  <option value="">Choose from this match</option>
                  {kind === 'pin'
                    ? notes.map((p) => (
                        <option key={p.id} value={p.id}>
                          R{p.round + 1} · {p.text}
                        </option>
                      ))
                    : kind === 'playlist'
                      ? lists.map((l, i) => (
                          <option key={i} value={i}>
                            {l.title}
                          </option>
                        ))
                      : book.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title}
                          </option>
                        ))}
                </select>
              )}
              {(editing || kind === 'task' || kind === 'finding' || kind === 'drawing') && (
                <textarea
                  placeholder="What should the team review?"
                  value={text}
                  maxLength={12000}
                  required={kind !== 'drawing'}
                  onChange={(e) => write(e.target.value)}
                />
              )}
              {(editing ? editing.body.kind === 'task' : ['pin', 'task'].includes(kind)) && (
                <select value={assignee} aria-label="Assign to" onChange={(e) => assign(e.target.value)}>
                  <option value="">Unassigned</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="team-row">
                <button className="btn primary">Preview share</button>
                {(editing || replace) && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setReplace(undefined)
                      edit(undefined)
                      write('')
                    }}
                  >
                    Cancel edit
                  </button>
                )}
              </div>
            </form>
          ) : (
            <>
              <h4>{preview.text}</h4>
              <p>
                Visible to all {members.length} team members in {projects.find((p) => p.id === project)?.name}
                . Original files, voice and private workspace stay local.
              </p>
              {preview.kind === 'match' && !preview.bundle && (
                <p>Reference only. Browser viewers need the 2D replay to watch this match.</p>
              )}
              {preview.bundle && !editing && (
                <p>
                  All {game.Rounds.length} rounds including player names, positions, equipment and events ·{' '}
                  {[...new Set(game.Rounds.flatMap((r) => r.Players))].join(', ')}
                </p>
              )}
              {preview.kind === 'playlist' && <p>Only clips from this match are included.</p>}
              <details>
                <summary>Inspect shared fields</summary>
                <pre>{JSON.stringify(preview, null, 2)}</pre>
              </details>
              <div className="team-row">
                <button
                  disabled={busy}
                  className="btn primary"
                  onClick={() =>
                    void run(async () => {
                      if (!frozen || frozen.project !== project || frozen.game !== game)
                        throw Error('Match changed. Preview again.')
                      if (preview.bundle && !editing) await uploadReplay(game, digest, tell)
                      if (teamState().project !== project) throw Error('Project changed.')
                      save(preview, replace ?? editing ?? (preview.kind === 'match' ? current : undefined))
                    })
                  }
                >
                  Publish to team
                </button>
                <button disabled={busy} className="btn" onClick={() => prepare(undefined)}>
                  Back
                </button>
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          <div className="team-row">
            <input
              type="search"
              placeholder="Search shared items"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
            {tab === 'Tasks' && (
              <select value={scope} onChange={(e) => setScope(e.target.value)}>
                <option>Open</option>
                <option>Mine</option>
                <option>Resolved</option>
              </select>
            )}
          </div>
          {!visible.length && (
            <p>
              {tab === 'Tasks'
                ? 'No tasks in this view.'
                : hosted
                  ? 'No shared items yet. Ask an editor to publish a match with its 2D replay.'
                  : 'No shared items yet. Editors can publish a match, comment or finding from Share.'}
            </p>
          )}
          {visible.map(card)}
        </>
      )}
    </div>
  )
}
