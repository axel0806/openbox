import { useState, useSyncExternalStore } from 'react'
import { Play, ListPlus } from 'lucide-react'
import { clock, mapName, read, save } from './model'
import { clipWindow, mergeClips, type ClipMode, type Playlist } from './playlist'
import type { Row } from './prepEngine'
import { flush, snapshot, status, subscribe } from './workspace'

type Moment = { row: Row; time: number }
type Props = {
  items: Moment[]
  finding: string
  report: string
  title: (id: string) => string
  watch: (list: Playlist) => void
}
type Book = Record<string, Playlist>

export default function PrepClips({ items, finding, report, title, watch }: Props) {
  const map = items[0].row.map
  const [picked, pick] = useState(() => items.map(() => true))
  const [mode, timing] = useState<ClipMode>('moment')
  const [editing, edit] = useState(false)
  const [destination, target] = useState('')
  const [name, rename] = useState(() => [report, finding].filter(Boolean).join(' · ').slice(0, 80))
  const [note, annotate] = useState(finding.slice(0, 500))
  const [message, notify] = useState('')
  const [saving, pending] = useState(false)
  const book = (useSyncExternalStore(subscribe, snapshot).playlists ?? {}) as Book
  const selected = items.filter((_, i) => picked[i])
  const clips = (rows: Moment[]): Playlist => ({
    title: name.trim() || finding,
    map,
    items: rows.map(({ row, time }) => ({
      match: row.key,
      demo: row.id,
      round: row.n,
      teams: row.teams.slice(0, 256),
      ...clipWindow(time, row.duration, mode),
      note: note.trim(),
    })),
  })
  async function store() {
    pending(true)
    notify('')
    try {
      const current = read<Book>('playlists', {})
      const incoming = clips(selected)
      const prior = destination ? current[destination] : { ...incoming, items: [] }
      if (!prior) throw Error('This playlist was removed. Choose another one.')
      const next = mergeClips(prior, incoming)
      const count = next.items.length - prior.items.length
      if (!count) return notify('These clips are already in the playlist.')
      const id = destination || crypto.randomUUID()
      save('playlists', { ...current, [id]: next })
      target(id)
      await flush()
      if (status() !== 'Saved locally') return notify(status())
      save('lastPlaylist', id)
      notify('Saved ' + count + (count === 1 ? ' clip' : ' clips') + ' to ' + next.title)
      edit(false)
    } catch (e) {
      notify((e as Error).message)
    } finally {
      pending(false)
    }
  }
  return (
    <section className="prep-clips">
      <h4>
        {mapName(map)}
        <small>
          {selected.length} of {items.length} selected
        </small>
      </h4>
      <div className="prep-clip-tools">
        <select
          aria-label="Select evidence rounds"
          value=""
          onChange={(e) => {
            const value = e.target.value
            pick(items.map(({ row }) => value === 'all' || value === (row.win ? 'wins' : 'losses')))
          }}
        >
          <option value="" disabled>
            Select…
          </option>
          <option value="all">All rounds</option>
          <option value="wins">Wins only</option>
          <option value="losses">Losses only</option>
          <option value="none">Clear selection</option>
        </select>
        <select aria-label="Clip timing" value={mode} onChange={(e) => timing(e.target.value as ClipMode)}>
          <option value="moment">Key moment</option>
          <option value="context">10s before and after</option>
          <option value="round">Full round</option>
        </select>
        <button className="btn" disabled={!selected.length} onClick={() => watch(clips(selected))}>
          <Play size={13} /> Review {selected.length}
        </button>
        <button
          className="btn"
          disabled={saving}
          aria-expanded={editing}
          onClick={() => {
            edit(!editing)
            notify('')
          }}
        >
          <ListPlus size={14} /> Save to playlist
        </button>
      </div>
      {editing && (
        <fieldset disabled={saving} className="prep-save">
          <select
            aria-label="Destination playlist"
            value={destination}
            onChange={(e) => target(e.target.value)}
          >
            <option value="">New playlist</option>
            {Object.entries(book)
              .filter(([, p]) => p.map === map)
              .map(([id, p]) => (
                <option key={id} value={id}>
                  {p.title} · {p.items.length} clips
                </option>
              ))}
          </select>
          {!destination && (
            <input
              aria-label="New playlist name"
              placeholder="Playlist name"
              maxLength={80}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          )}
          <input
            aria-label="Note for selected clips"
            placeholder="Note for each clip"
            maxLength={500}
            value={note}
            onChange={(e) => annotate(e.target.value)}
          />
          <button
            className="btn"
            disabled={!selected.length || (!destination && !name.trim())}
            onClick={store}
          >
            {destination ? 'Append clips' : 'Create playlist'}
          </button>
        </fieldset>
      )}
      {message && <p aria-live="polite">{message}</p>}
      {items.map((h, i) => (
        <div className="prep-clip-row" key={h.row.id + '/' + h.row.n}>
          <input
            type="checkbox"
            checked={picked[i]}
            aria-label={'Include round ' + (h.row.n + 1) + ' from ' + title(h.row.id)}
            onChange={() => pick(picked.map((v, j) => (i === j ? !v : v)))}
          />
          <button className="prep-split evidence" onClick={() => watch(clips([h]))}>
            <b>R{h.row.n + 1}</b>
            <span title={title(h.row.id)}>{title(h.row.id)}</span>
            {h.row.side} · {h.row.buy} vs {h.row.enemy}
            <b>{h.row.win ? 'Won' : 'Lost'}</b>
            {mode === 'round' ? 'Full' : clock(h.time)}
            <Play size={11} />
          </button>
        </div>
      ))}
    </section>
  )
}
