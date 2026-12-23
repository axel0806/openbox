import { useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Download,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react'
import { clock, read, save } from './model'
import './stratbook.css'
import Builder from './Builder'
import { isPlan, position, type Plan } from './animation'

export type Stroke = {
  kind: 'pen' | 'arrow' | 'circle'
  color: string
  points: [number, number][]
}

export type Snapshot = {
  plan?: Plan
  demo: string
  map: string
  round: number
  time: number
  players: string[]
  teams: string[]
  strokes: Stroke[]
}

type Side = 'T' | 'CT'
type Role = { player: string; assignment: string }
type Strat = {
  id: string
  title: string
  side: Side
  notes: string
  roles: Role[]
  snapshot: Snapshot
}

type Notice = { text: string; error?: boolean }
type Props = {
  draft: Snapshot
  lineup?: Omit<Strat, 'id' | 'roles'>
  onLoad: (snapshot: Snapshot) => void
  onClose: () => void
}

const maxBookBytes = 4 * 1024 * 1024
const mapPattern = /^[a-z0-9][a-z0-9_-]{0,79}$/i
const colorPattern =
  /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([\da-z.%, /+()-]+\))$/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max
}

export function isStroke(value: unknown): value is Stroke {
  return (
    isRecord(value) &&
    (value.kind === 'pen' || value.kind === 'arrow' || value.kind === 'circle') &&
    isText(value.color, 120) &&
    colorPattern.test(value.color) &&
    CSS.supports('color', value.color) &&
    Array.isArray(value.points) &&
    value.points.length > 0 &&
    value.points.every(
      (point) =>
        Array.isArray(point) &&
        point.length === 2 &&
        point.every(
          (coordinate) =>
            typeof coordinate === 'number' &&
            Number.isFinite(coordinate) &&
            coordinate >= 0 &&
            coordinate <= 1024,
        ),
    )
  )
}

function isSnapshot(value: unknown): value is Snapshot {
  return (
    isRecord(value) &&
    isText(value.demo, 2048) &&
    value.demo.trim().length > 0 &&
    isText(value.map, 80) &&
    mapPattern.test(value.map) &&
    typeof value.round === 'number' &&
    Number.isSafeInteger(value.round) &&
    value.round >= 1 &&
    typeof value.time === 'number' &&
    Number.isFinite(value.time) &&
    value.time >= 0 &&
    Array.isArray(value.players) &&
    value.players.every((player) => isText(player, 256)) &&
    (value.plan === undefined || isPlan(value.plan, value.players.length)) &&
    Array.isArray(value.teams) &&
    value.teams.every((team) => isText(team, 256)) &&
    Array.isArray(value.strokes) &&
    value.strokes.every(isStroke)
  )
}

function isRole(value: unknown): value is Role {
  return (
    isRecord(value) &&
    isText(value.player, 256) &&
    value.player.trim().length > 0 &&
    isText(value.assignment, 160) &&
    value.assignment.trim().length > 0
  )
}

function isStrat(value: unknown): value is Strat {
  return (
    isRecord(value) &&
    isText(value.id, 128) &&
    /^[a-z0-9_-]+$/i.test(value.id) &&
    isText(value.title, 100) &&
    value.title.trim().length > 0 &&
    (value.side === 'T' || value.side === 'CT') &&
    isText(value.notes, 4000) &&
    Array.isArray(value.roles) &&
    value.roles.every(isRole) &&
    new Set(value.roles.map(({ player }) => player)).size === value.roles.length &&
    isSnapshot(value.snapshot)
  )
}

export function parseBook(source: string): Strat[] {
  const book: unknown = JSON.parse(source)
  if (!isRecord(book) || book.version !== 1 || !Array.isArray(book.entries) || !book.entries.every(isStrat)) {
    throw new Error('Invalid stratbook')
  }
  const entries = book.entries
  if (new Set(entries.map(({ id }) => id)).size !== entries.length) throw new Error('Duplicate strats')

  return entries.map(({ id, title, side, notes, roles, snapshot }) => ({
    id,
    title,
    side,
    notes,
    roles: roles.map(({ player, assignment }) => ({ player, assignment })),
    snapshot: copySnapshot(snapshot),
  }))
}

function readBook(): Strat[] {
  const source = JSON.stringify(read('strats', null))
  return source === 'null' ? [] : parseBook(source)
}

function writeBook(entries: Strat[]): void {
  const source = JSON.stringify({ version: 1, entries })
  if (new Blob([source]).size > maxBookBytes) throw new Error('Stratbook is too large')
  save('strats', JSON.parse(source))
}

function copySnapshot({ demo, map, round, time, players, teams, strokes, plan }: Snapshot): Snapshot {
  return {
    ...(plan ? { plan: structuredClone(plan) } : {}),
    demo,
    map,
    round,
    time,
    players: [...players],
    teams: [...teams],
    strokes: strokes.map(({ kind, color, points }) => ({
      kind,
      color,
      points: points.map(([x, y]) => [x, y]),
    })),
  }
}

function SideLabel({ side }: { side: Side }) {
  return (
    <span className="sb-side" data-side={side}>
      {side}
    </span>
  )
}

function RadarStroke({ stroke }: { stroke: Stroke }) {
  const { kind, points, color } = stroke
  const first = points[0]
  const last = points.at(-1)
  if (!first || !last) return null

  const dx = last[0] - first[0]
  const dy = last[1] - first[1]
  const distance = Math.hypot(dx, dy)
  if (points.length === 1 || (kind !== 'pen' && distance === 0)) {
    return <circle cx={first[0]} cy={first[1]} r="5" fill={color} stroke="none" />
  }
  if (kind === 'circle') return <circle cx={first[0]} cy={first[1]} r={distance} stroke={color} />
  const line = <polyline stroke={color} points={points.join(' ')} />
  if (kind === 'pen') return line

  const head = Math.min(34, distance * 0.6)
  const ux = dx / distance
  const uy = dy / distance
  const baseX = last[0] - ux * head
  const baseY = last[1] - uy * head
  const wing = head * 0.58
  return (
    <>
      {line}
      <path
        stroke={color}
        d={`M ${baseX - uy * wing} ${baseY + ux * wing}
    L ${last[0]} ${last[1]} L ${baseX + uy * wing} ${baseY - ux * wing}`}
      />
    </>
  )
}

function SnapshotPreview({ snapshot, replace }: { snapshot: Snapshot; replace?: () => void }) {
  const [unavailable, setUnavailable] = useState(false)
  const map = mapPattern.test(snapshot.map) ? snapshot.map : ''
  return (
    <section className="sb-snapshot" aria-label="Round snapshot">
      <div className="sb-radar">
        {map && !unavailable ? (
          <img src={`./radars/${map}.png`} alt={`${map} radar`} onError={() => setUnavailable(true)} />
        ) : (
          <span className="sb-radar-missing">
            <MapPin size={20} /> Radar unavailable
          </span>
        )}
        <svg
          viewBox="0 0 1024 1024"
          aria-hidden="true"
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {snapshot.strokes.map((stroke, index) => (
            <RadarStroke key={index} stroke={stroke} />
          ))}
        </svg>
      </div>
      <div className="sb-snapshot-meta">
        <strong>{snapshot.map || 'No map'}</strong>
        <span>
          Round {snapshot.round} · {clock(snapshot.time)} elapsed
        </span>
      </div>
      {replace && (
        <button type="button" className="sb-button sb-replace" onClick={replace}>
          <RefreshCw size={14} /> Replace snapshot
        </button>
      )}
    </section>
  )
}

export default function Stratbook({ draft, lineup, onLoad, onClose }: Props) {
  const [initial] = useState(() => {
    try {
      return { entries: readBook(), notice: null }
    } catch {
      return { entries: [], notice: { text: 'Could not open the saved stratbook.', error: true } }
    }
  })
  const [entries, setEntries] = useState<Strat[]>(initial.entries)
  const [selectedId, setSelectedId] = useState<string>()
  const [editor, setEditor] = useState<Strat | null>(() =>
    lineup ? { ...lineup, id: crypto.randomUUID(), roles: [] } : null,
  )
  const [building, build] = useState(false)
  const [deletePending, setDeletePending] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(initial.notice)
  const [importing, setImporting] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const selected = entries.find(({ id }) => id === selectedId) ?? entries[0]

  function startCreate() {
    setNotice(null)
    setDeletePending(false)
    setEditor({
      id:
        crypto.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join('-'),
      title: '',
      side: 'T',
      notes: '',
      roles: [],
      snapshot: copySnapshot(draft),
    })
  }

  function saveStrat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const saved = {
      ...editor,
      title: editor.title.trim(),
      notes: editor.notes.trim(),
      roles: editor.roles
        .filter(({ assignment }) => assignment.trim())
        .map(({ player, assignment }) => ({ player, assignment: assignment.trim() })),
    }
    if (!saved.title) {
      setNotice({ text: 'Enter a strat title.', error: true })
      return
    }
    if (!isStrat(saved)) {
      setNotice({ text: 'The current round or its drawings could not be saved.', error: true })
      return
    }
    try {
      const current = readBook()
      const next = [saved, ...current.filter(({ id }) => id !== saved.id)]
      writeBook(next)
      setEntries(next)
      setSelectedId(saved.id)
      setEditor(null)
      setNotice({ text: 'Strat saved.' })
    } catch {
      setNotice({ text: 'Could not save the strat to this browser.', error: true })
    }
  }

  function deleteStrat(strat: Strat) {
    try {
      const next = readBook().filter(({ id }) => id !== strat.id)
      writeBook(next)
      setEntries(next)
      setSelectedId(undefined)
      setDeletePending(false)
      setNotice({ text: 'Strat deleted.' })
    } catch {
      setNotice({ text: 'Could not delete the strat from this browser.', error: true })
    }
  }

  function exportBook() {
    try {
      const current = readBook()
      const file = new Blob([JSON.stringify({ version: 1, entries: current })], { type: 'application/json' })
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = 'openbox-stratbook.json'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice({ text: 'Stratbook download started.' })
    } catch {
      setNotice({ text: 'Could not export the stratbook.', error: true })
    }
  }

  async function importBook(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    setImporting(true)
    try {
      let incoming: Strat[]
      try {
        if (file.size > maxBookBytes) throw new Error('File is too large')
        incoming = parseBook(await file.text())
      } catch {
        setNotice({ text: 'Choose a valid Openbox stratbook JSON file under 4 MB.', error: true })
        return
      }

      const current = readBook()
      const existing = new Set(current.map(({ id }) => id))
      const added = incoming.filter(({ id }) => !existing.has(id))
      const next = [...current, ...added]
      if (added.length) writeBook(next)
      setEntries(next)
      const skipped = incoming.length - added.length
      const imported = `${added.length} ${added.length === 1 ? 'strat' : 'strats'} imported.`
      setNotice({ text: skipped ? `${imported} Kept ${skipped} existing.` : imported })
    } catch {
      setNotice({ text: 'Could not save the imported strats to this browser.', error: true })
    } finally {
      setImporting(false)
    }
  }

  const players = editor
    ? [
        ...new Set([
          ...editor.snapshot.players.filter((player) => player.trim()),
          ...editor.roles.map(({ player }) => player),
        ]),
      ]
    : []

  const active = editor ?? selected
  if (building && active)
    return (
      <div className="stratbook">
        <Builder
          snapshot={active.snapshot}
          title={active.title}
          side={active.side}
          roles={active.roles}
          editable={!!editor}
          lineups={entries.flatMap(({ snapshot: s, title }) => {
            const p = s.plan
            return p && s.map === active.snapshot.map
              ? p.cues
                  .filter((c) => c.kind !== 'Move')
                  .map((cue) => ({
                    name: title + ' · ' + s.players[cue.slot] + ' · ' + cue.kind + ' ' + cue.at + 's',
                    origin: position(p, cue.slot, cue.at),
                    cue,
                  }))
              : []
          })}
          drawing={active.snapshot.strokes.map((stroke, i) => (
            <RadarStroke key={i} stroke={stroke} />
          ))}
          done={(plan) => {
            if (editor && plan) setEditor({ ...editor, snapshot: { ...editor.snapshot, plan } })
            build(false)
          }}
        />
      </div>
    )
  return (
    <div className="stratbook">
      <div className="sb-toolbar">
        <div className="sb-share">
          <input ref={fileInput} type="file" accept=".json,application/json" onChange={importBook} hidden />
          <button
            type="button"
            className="sb-button"
            onClick={() => fileInput.current?.click()}
            disabled={importing}
          >
            <Upload size={15} /> {importing ? 'Importing…' : 'Import'}
          </button>
          <button type="button" className="sb-button" onClick={exportBook} disabled={!entries.length}>
            <Download size={15} /> Export
          </button>
        </div>
        <button
          type="button"
          className="sb-button sb-primary"
          onClick={startCreate}
          disabled={!!editor || !draft.demo || draft.round < 1}
        >
          <Plus size={16} /> New strat
        </button>
      </div>

      {notice && (
        <p className="sb-notice" role={notice.error ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      <div className="sb-layout">
        <section className="sb-library" aria-label="Saved strats">
          <div className="sb-library-heading">
            <h3>Saved strats</h3>
            <span>{entries.length}</span>
          </div>
          {entries.length ? (
            <ul className="sb-list">
              {entries.map((strat) => (
                <li key={strat.id}>
                  <button
                    type="button"
                    className="sb-list-item"
                    aria-current={
                      selected?.id === strat.id && (!editor || editor.id === strat.id) ? 'true' : undefined
                    }
                    disabled={!!editor}
                    onClick={() => {
                      setSelectedId(strat.id)
                      setDeletePending(false)
                      setNotice(null)
                    }}
                  >
                    <span className="sb-list-text">
                      <strong>{strat.title}</strong>
                      <small>{strat.snapshot.map}</small>
                    </span>
                    <SideLabel side={strat.side} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sb-list-empty">No saved strats</p>
          )}
        </section>

        {editor ? (
          <form className="sb-detail" onSubmit={saveStrat}>
            <h3>{entries.some(({ id }) => id === editor.id) ? 'Edit strat' : 'New strat'}</h3>
            <button
              type="button"
              className="sb-button"
              disabled={!editor.snapshot.players.length}
              onClick={() => build(true)}
            >
              Build animation
              {editor.snapshot.plan?.cues.length ? ' · ' + editor.snapshot.plan.cues.length + ' cues' : ''}
            </button>
            <div className="sb-detail-grid">
              <div className="sb-fields">
                <div className="sb-field-row">
                  <label>
                    Title
                    <input
                      autoFocus
                      required
                      maxLength={100}
                      value={editor.title}
                      onChange={(event) => setEditor({ ...editor, title: event.target.value })}
                    />
                  </label>
                  <label>
                    Side
                    <select
                      value={editor.side}
                      onChange={(event) =>
                        setEditor({ ...editor, side: event.target.value === 'CT' ? 'CT' : 'T' })
                      }
                    >
                      <option value="T">T</option>
                      <option value="CT">CT</option>
                    </select>
                  </label>
                </div>
                <label>
                  Notes
                  <textarea
                    rows={3}
                    maxLength={4000}
                    value={editor.notes}
                    onChange={(event) => setEditor({ ...editor, notes: event.target.value })}
                  />
                </label>
                {players.length > 0 && (
                  <fieldset className="sb-role-fields">
                    <legend>Role assignments</legend>
                    {players.map((player) => (
                      <label className="sb-role-field" key={player}>
                        <span title={player}>{player}</span>
                        <input
                          aria-label={`Role for ${player}`}
                          maxLength={160}
                          value={editor.roles.find((role) => role.player === player)?.assignment ?? ''}
                          onChange={(event) =>
                            setEditor({
                              ...editor,
                              roles: [
                                ...editor.roles.filter((role) => role.player !== player),
                                { player, assignment: event.target.value },
                              ],
                            })
                          }
                        />
                      </label>
                    ))}
                  </fieldset>
                )}
              </div>
              <SnapshotPreview
                key={editor.snapshot.map}
                snapshot={editor.snapshot}
                replace={
                  draft.demo && draft.round >= 1
                    ? () => {
                        if (
                          editor.snapshot.plan?.cues.length &&
                          !window.confirm('Replace this snapshot and clear its animation?')
                        )
                          return
                        setEditor({ ...editor, snapshot: copySnapshot(draft) })
                      }
                    : undefined
                }
              />
            </div>
            <div className="sb-actions">
              <button
                type="button"
                className="sb-button"
                onClick={() => {
                  setEditor(null)
                  setNotice(null)
                }}
              >
                Cancel
              </button>
              <button type="submit" className="sb-button sb-primary">
                Save strat
              </button>
            </div>
          </form>
        ) : selected ? (
          <section className="sb-detail" aria-label="Strat details">
            <div className="sb-detail-title">
              <SideLabel side={selected.side} />
              <h3>{selected.title}</h3>
              {!!selected.snapshot.plan?.cues.length && (
                <button type="button" className="sb-button" onClick={() => build(true)}>
                  View animation
                </button>
              )}
            </div>
            <div className="sb-detail-grid">
              <div className="sb-fields">
                <div className="sb-copy">
                  <h4>Notes</h4>
                  <p>{selected.notes || 'No notes yet.'}</p>
                </div>
                {selected.roles.length > 0 && (
                  <div className="sb-copy">
                    <h4>Role assignments</h4>
                    <dl className="sb-roles">
                      {selected.roles.map(({ player, assignment }) => (
                        <div key={player}>
                          <dt>{player}</dt>
                          <dd>{assignment}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </div>
              <SnapshotPreview key={selected.snapshot.map} snapshot={selected.snapshot} />
            </div>
            {deletePending ? (
              <div className="sb-actions">
                <span className="sb-delete-question">Delete this strat?</span>
                <button type="button" className="sb-button" onClick={() => setDeletePending(false)}>
                  Cancel
                </button>
                <button type="button" className="sb-button sb-danger" onClick={() => deleteStrat(selected)}>
                  Delete strat
                </button>
              </div>
            ) : (
              <div className="sb-actions">
                <button
                  type="button"
                  className="sb-button sb-icon-button"
                  aria-label="Delete strat"
                  title="Delete strat"
                  onClick={() => setDeletePending(true)}
                >
                  <Trash2 size={16} />
                </button>
                <button
                  type="button"
                  className="sb-button"
                  onClick={() => {
                    setEditor(selected)
                    setNotice(null)
                  }}
                >
                  <Pencil size={14} /> Edit
                </button>
                <button
                  type="button"
                  className="sb-button sb-primary"
                  onClick={() => {
                    onLoad(copySnapshot(selected.snapshot))
                    onClose()
                  }}
                >
                  <ArrowUpRight size={16} /> Load in viewer
                </button>
              </div>
            )}
          </section>
        ) : (
          <div className="sb-empty">
            <BookOpen size={25} />
            <p>
              {draft.demo && draft.round >= 1
                ? 'Save the current round as a strat, or import your team’s stratbook.'
                : 'Open a demo to start a strat, or import your team’s stratbook.'}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
