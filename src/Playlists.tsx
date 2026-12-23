import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { snapshot, subscribe } from './workspace'
import {
  Check,
  ClipboardList,
  ArrowUp,
  ArrowDown,
  Download,
  Upload,
  Plus,
  Trash2,
  Play,
  ListVideo,
  X,
} from 'lucide-react'
import { clock, mapName, read, save } from './model'
import type { Clip } from './searchEngine'
import {
  decodePlaylist,
  encodePlaylist,
  segment,
  maxSegments,
  matchKey,
  type Hit,
  type Playlist,
  type Segment,
} from './playlist'
import './playlists.css'

type Book = Record<string, Playlist>
type Props = {
  clips: Clip[]
  current: number
  time: number
  range?: Omit<Hit, 'index'>
  queue: Hit[]
  onReview: (list: Playlist, signal: AbortSignal) => Promise<void>
}

export default function Playlists({ clips, current, time, queue, range, onReview }: Props) {
  const book = (useSyncExternalStore(subscribe, snapshot).playlists ?? {}) as Book
  const [selected, select] = useState(() => read('lastPlaylist', ''))
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [removing, remove] = useState(false)
  const rows = useRef<HTMLOListElement>(null)
  const [added, setAdded] = useState<number>()
  useEffect(() => {
    if (added === undefined) return
    rows.current?.children[added]?.scrollIntoView({ block: 'nearest' })
    const timer = setTimeout(() => setAdded(undefined), 1600)
    return () => clearTimeout(timer)
  }, [added])
  const file = useRef<HTMLInputElement>(null)
  const loading = useRef<AbortController | null>(null)
  useEffect(() => () => loading.current?.abort(), [])
  const list = Object.hasOwn(book, selected) ? book[selected] : undefined
  const map = clips[current].game.Map
  const [unresolved, onlyOpen] = useState(false)
  const [filter, search] = useState('')
  const [copied, copy] = useState(false)
  const visible = (list?.items ?? [])
    .map((row, i) => ({ row, i }))
    .filter(
      ({ row }) =>
        (!unresolved || !row.done) &&
        [row.teams, row.owner, row.note, 'R' + (row.round + 1)]
          .join(' ')
          .toLowerCase()
          .includes(filter.trim().toLowerCase()),
    )
  function patch(i: number, value: Partial<Segment>) {
    if (list) edit({ items: list.items.map((row, k) => (i === k ? { ...row, ...value } : row)) })
  }
  async function brief() {
    if (!list) return
    const lines = visible.map(({ row, i }) =>
      [
        (row.done ? '☑' : '☐') + ' ' + (i + 1) + '. ' + (row.owner?.trim() || 'Team'),
        row.teams +
          ' · R' +
          (row.round + 1) +
          ' · ' +
          clock(row.time) +
          (row.until !== undefined ? '–' + clock(row.until) : ''),
        row.note,
      ]
        .filter(Boolean)
        .join(' — '),
    )
    try {
      await navigator.clipboard.writeText([list.title + ' · ' + mapName(list.map), ...lines].join('\n'))
      copy(true)
      setTimeout(() => copy(false), 1800)
    } catch {
      setError('Allow clipboard access to copy this review.')
    }
  }
  const canAdd = list?.map === map
  function choose(id: string) {
    if (id !== selected) {
      setAdded(undefined)
      onlyOpen(false)
      search('')
    }
    select(id)
    remove(false)
    setError('')
    try {
      save('lastPlaylist', id)
    } catch {}
  }
  function commit(next: Book, id = selected) {
    try {
      save('playlists', next)
      choose(id)
    } catch {
      setError('Browser storage is full. Export a playlist before removing older clips.')
    }
  }
  function create(newList: Playlist) {
    const id = crypto.randomUUID()
    commit({ [id]: newList, ...book }, id)
    setTitle('')
  }
  function edit(changes: Partial<Playlist>) {
    if (list) commit({ ...book, [selected]: { ...list, ...changes } })
  }
  function append(items: Segment[]) {
    if (!list || !canAdd) return
    if (list.items.length + items.length > maxSegments)
      return setError('A playlist can hold up to ' + maxSegments + ' clips.')
    onlyOpen(false)
    search('')
    edit({ items: [...list.items, ...items] })
    setAdded(list.items.length)
  }
  function move(i: number, d: number) {
    const items = [...list!.items]
    items.splice(i + d, 0, ...items.splice(i, 1))
    edit({ items })
  }
  async function review(items: Segment[]) {
    if (!list || pending) return
    setPending(true)
    setError('')
    loading.current = new AbortController()
    try {
      await onReview({ ...list, items }, loading.current.signal)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPending(false)
    }
  }
  function download() {
    if (!list) return
    const a = document.createElement('a')
    a.download = (list.title.replace(/[^\w-]+/g, '-') || 'review') + '.openbox.json'
    a.href = URL.createObjectURL(new Blob([encodePlaylist(list)], { type: 'application/json' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  async function upload(f: File) {
    try {
      if (f.size > 6 * 1024 * 1024) throw Error('Playlist files must be smaller than 6 MB.')
      const imported = decodePlaylist(await f.text())
      const matches = new Map(
        clips
          .map(({ game }) => game)
          .filter((game, i, games) => games.indexOf(game) === i)
          .map((game) => [matchKey(game), game.id]),
      )
      create({ ...imported, items: imported.items.map((s) => ({ ...s, demo: matches.get(s.match) })) })
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Choose a valid Openbox playlist file.' : (e as Error).message)
    }
  }

  return (
    <div className="pl">
      <form
        className="pl-line"
        onSubmit={(e) => {
          e.preventDefault()
          if (title.trim()) create({ title: title.trim(), map, items: [] })
        }}
      >
        <input
          placeholder="New playlist name"
          aria-label="New playlist name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
        />
        <button className="btn" disabled={!title.trim()}>
          <Plus size={15} />
          Create
        </button>
        <input
          ref={file}
          type="file"
          hidden
          accept=".json"
          aria-label="Import playlist file"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void upload(f)
            e.target.value = ''
          }}
        />
        <button type="button" className="btn" onClick={() => file.current?.click()}>
          <Upload size={15} />
          Import
        </button>
      </form>
      {range && (
        <div className="pl-line clip-save">
          <strong>Selected clip · R{clips[current].n + 1}</strong>
          <time>
            {clock(range.time)} – {clock(range.until!)} · {(range.until! - range.time).toFixed(2)}s
          </time>
          {canAdd ? (
            <button className="btn primary" onClick={() => append([segment(clips[current], range)])}>
              Add selection
            </button>
          ) : (
            <span>Create or select a {mapName(map)} playlist</span>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="pl-layout">
        <aside aria-label="Saved playlists">
          {Object.entries(book).map(([id, l]) => (
            <button key={id} aria-pressed={id === selected} onClick={() => choose(id)}>
              <strong>{l.title}</strong>
              <small>
                {mapName(l.map)} · {l.items.length} {l.items.length === 1 ? 'clip' : 'clips'}
              </small>
            </button>
          ))}
          {!Object.keys(book).length && <small>Saved on this device</small>}
        </aside>
        {list ? (
          <section>
            <div className="pl-line">
              <input
                key={selected}
                className="pl-title"
                aria-label="Playlist title"
                defaultValue={list.title}
                maxLength={80}
                onBlur={(e) => {
                  const next = e.target.value.trim() || list.title
                  if (next !== list.title) edit({ title: next })
                  e.target.value = next
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
              <button className="icon" title="Export playlist" onClick={download}>
                <Download />
              </button>
              <button className="icon" title="Delete playlist" onClick={() => remove(!removing)}>
                <Trash2 />
              </button>
            </div>
            {removing && (
              <div className="pl-line pl-warn">
                <span>Delete this playlist and its notes?</span>
                <button className="btn" onClick={() => remove(false)}>
                  Cancel
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    const next = { ...book }
                    delete next[selected]
                    commit(next, Object.keys(next)[0] ?? '')
                  }}
                >
                  Delete
                </button>
              </div>
            )}
            <div className="pl-line pl-actions">
              <button
                className="btn"
                disabled={!canAdd}
                onClick={() => append([segment(clips[current], { time })])}
              >
                <Plus size={14} />
                Moment
              </button>
              <button
                className="btn"
                disabled={!canAdd}
                onClick={() => append([segment(clips[current], { time: 0 })])}
              >
                <Plus size={14} />
                Round
              </button>
              <button
                className="btn"
                disabled={!canAdd || !queue.length}
                onClick={() => append(queue.map((hit) => segment(clips[hit.index], hit)))}
              >
                <ListVideo size={15} />
                Add queue{queue.length ? ' (' + queue.length + ')' : ''}
              </button>
              <button
                className="btn primary"
                disabled={!visible.length || pending}
                onClick={() => review(visible.map(({ row }) => row))}
              >
                <Play size={14} />
                {pending ? 'Loading…' : 'Review'}
              </button>
            </div>
            {!canAdd && <p>Open a {mapName(list.map)} match to add clips to this playlist.</p>}
            {list.items.length ? (
              <>
                <div className="pl-line pl-filter">
                  <input
                    aria-label="Filter clips"
                    placeholder="Find player, round or note"
                    value={filter}
                    onChange={(e) => search(e.target.value)}
                  />
                  <button className="btn" aria-pressed={unresolved} onClick={() => onlyOpen(!unresolved)}>
                    Open only · {list.items.filter((row) => !row.done).length}
                  </button>
                  <button
                    className="btn"
                    title="Copy visible clips as a checklist"
                    disabled={!visible.length}
                    onClick={brief}
                  >
                    <ClipboardList size={14} />
                    {copied ? 'Copied' : 'Copy brief'}
                  </button>
                </div>
                <datalist id="clip-owners">
                  {Array.from(new Set(clips.flatMap(({ game, n }) => game.Rounds[n].Players))).map(
                    (player) => (
                      <option key={player} value={player} />
                    ),
                  )}
                </datalist>
                <ol key={selected} ref={rows}>
                  {!visible.length && (
                    <div className="pl-empty">
                      No clips match these filters.
                      <button
                        className="btn"
                        onClick={() => {
                          search('')
                          onlyOpen(false)
                        }}
                      >
                        Show all clips
                      </button>
                    </div>
                  )}
                  {visible.map(({ row, i }) => (
                    <li key={i} className={added === i ? 'added-clip' : undefined}>
                      <button
                        className="icon"
                        title={'Review clip ' + (i + 1)}
                        disabled={pending}
                        onClick={() => review([row])}
                      >
                        <Play />
                      </button>
                      <div>
                        <div className="pl-line">
                          <strong>R{row.round + 1}</strong>
                          <span>{row.teams}</span>
                          <time>
                            {row.until !== undefined
                              ? clock(row.time) + '–' + clock(row.until)
                              : row.time
                                ? clock(row.time)
                                : 'Full round'}
                          </time>
                        </div>
                        <div className="pl-line pl-assignment">
                          <input
                            aria-label={'Clip ' + (i + 1) + ' assignment'}
                            list="clip-owners"
                            placeholder="Assign player"
                            value={row.owner ?? ''}
                            maxLength={80}
                            onChange={(e) => patch(i, { owner: e.target.value })}
                          />
                          <input
                            aria-label={'Clip ' + (i + 1) + ' note'}
                            value={row.note}
                            placeholder="Add a coaching note"
                            maxLength={1500}
                            onChange={(e) => patch(i, { note: e.target.value })}
                          />
                        </div>
                      </div>
                      <button
                        className="icon pl-done"
                        title={'Clip ' + (i + 1) + ' complete'}
                        aria-pressed={!!row.done}
                        onClick={() => patch(i, { done: !row.done })}
                      >
                        <Check />
                      </button>
                      <button
                        className="icon"
                        title="Move clip up"
                        disabled={!i || visible.length !== list.items.length}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        className="icon"
                        title="Move clip down"
                        disabled={i === list.items.length - 1 || visible.length !== list.items.length}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown />
                      </button>
                      <button
                        className="icon"
                        title="Remove clip"
                        onClick={() => edit({ items: list.items.filter((_, k) => k !== i) })}
                      >
                        <X />
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <div className="pl-empty">
                <ListVideo />
                <strong>Add your first clip</strong>
                <span>Save this moment, the whole round or an active review queue.</span>
              </div>
            )}
            <small>
              Export includes all clips, assignments, progress and notes. Teammates need the same demos.
            </small>
          </section>
        ) : (
          <div className="pl-empty">
            <ListVideo />
            <strong>Build a team review</strong>
            <span>Create a playlist for {mapName(map)} or open one shared by a teammate.</span>
          </div>
        )}
      </div>
    </div>
  )
}
