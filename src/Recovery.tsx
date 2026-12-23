import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { DatabaseBackup, Download, History, Upload, ChevronRight, HardDrive, Check } from 'lucide-react'
import { isStroke, parseBook } from './Stratbook'
import { decodePlaylist } from './playlist'
import { validBoard } from './prepEngine'
import {
  snapshot,
  inspect,
  exportWorkspace,
  replace,
  subscribe,
  status,
  flush,
  legacy,
  type Workspace,
  type Revision,
} from './workspace'
import './library.css'

const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const strings = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === 'string')
const demo = /^(example|[a-f0-9]{20})$/
function valid(data: unknown): data is Workspace {
  if (!object(data)) return false
  for (const [key, group] of Object.entries(data)) {
    if (!object(group)) return false
    if (key === 'strats') {
      parseBook(JSON.stringify(group))
      continue
    }
    if (key === 'prep') {
      if (Object.entries(group).some(([id, board]) => !/^[a-f0-9-]{36}$/.test(id) || !validBoard(board)))
        return false
      continue
    }
    if (!['pins', 'drawings', 'playlists', 'catalog'].includes(key)) return false
    for (const [id, v] of Object.entries(group)) {
      if (key === 'playlists') {
        if (!/^[a-z0-9_-]+$/i.test(id)) return false
        if (!object(v)) return false
        const playlist = decodePlaylist(JSON.stringify({ ...v, version: 1 }))
        if (
          !Array.isArray(v.items) ||
          v.items.some((s) => s.demo !== undefined && !demo.test(s.demo)) ||
          !playlist.title
        )
          return false
      } else if (key === 'drawings') {
        if (!/^(example|[a-f0-9]{20})\/\d+$/.test(id) || !Array.isArray(v) || !v.every(isStroke)) return false
      } else if (!demo.test(id)) return false
      else if (key === 'pins') {
        if (
          !Array.isArray(v) ||
          v.some(
            (p) =>
              !p ||
              typeof p.text !== 'string' ||
              typeof p.id !== 'string' ||
              !Number.isInteger(p.round) ||
              p.round < 0 ||
              !Number.isFinite(p.time) ||
              p.time < 0 ||
              ![p.x, p.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1024),
          )
        )
          return false
      } else if (
        !object(v) ||
        ['folder', 'map'].some((k) => v[k] !== undefined && typeof v[k] !== 'string') ||
        ['teams', 'tags'].some((k) => v[k] !== undefined && !strings(v[k])) ||
        (v.score !== undefined &&
          (!Array.isArray(v.score) ||
            v.score.length !== 2 ||
            !v.score.every((n) => Number.isSafeInteger(n) && n >= 0))) ||
        ['rounds', 'lastOpened'].some((k) => v[k] !== undefined && !Number.isFinite(v[k])) ||
        (v.favorite !== undefined && typeof v.favorite !== 'boolean')
      )
        return false
    }
  }
  return true
}
const labels: Record<string, string> = {
  pins: 'Comments',
  drawings: 'Drawings',
  playlists: 'Playlists',
  strats: 'Strategies',
  catalog: 'Library entries',
  prep: 'Match prep reports',
}
function count(data: Workspace, key: string) {
  const values = Object.values(data[key] ?? {})
  if (key === 'strats') return (data.strats?.entries as unknown[])?.length ?? 0
  if (key === 'pins' || key === 'drawings') return values.flat().length
  return values.length
}
export function SaveWarning({ open }: { open: () => void }) {
  const message = useSyncExternalStore(subscribe, status)
  return message === 'Saving…' || message === 'Saved locally' ? null : (
    <button className="toast" onClick={open}>
      Unsaved changes · {message} Open recovery
    </button>
  )
}
export function Recovery() {
  const [history, setHistory] = useState<Revision[]>([])
  const [candidate, preview] = useState<{ data: Workspace; title: string }>()
  const [selected, select] = useState<string[]>([])
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const state = useSyncExternalStore(subscribe, status)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    inspect()
      .then((r) => setHistory(r.history))
      .catch((e) => warn(e.message))
  }, [state])
  async function prepare(title: string, load: () => Promise<unknown>) {
    warn('')
    wait(true)
    try {
      const data = await load()
      if (!valid(data) || !Object.keys(data).length) throw Error()
      select(Object.keys(data))
      preview({ title, data })
    } catch {
      warn('This backup is empty or invalid. Nothing changed.')
    } finally {
      wait(false)
    }
  }
  async function restore() {
    if (!candidate) return
    wait(true)
    try {
      const data = { ...snapshot() }
      for (const key of selected) data[key] = candidate.data[key] ?? {}
      await replace(data)
    } catch (e) {
      warn((e as Error).message)
      wait(false)
    }
  }
  return (
    <section className="recovery">
      <div className="lib-tools">
        <HardDrive size={17} />
        <strong>{state}</strong>
        {state !== 'Saved locally' && (
          <button className="btn" onClick={() => flush()}>
            Retry
          </button>
        )}
        <button className="btn" onClick={exportWorkspace}>
          <Download size={15} />
          Export backup
        </button>
        <button className="btn primary" disabled={busy} onClick={() => file.current?.click()}>
          <Upload size={15} />
          Import
        </button>
        <input
          hidden
          ref={file}
          type="file"
          aria-label="Workspace backup file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f)
              void prepare(f.name, async () => {
                if (f.size > 25 * 1024 * 1024) throw Error()
                const v = JSON.parse(await f.text())
                if (v.openbox !== 1) throw Error()
                return v.data
              })
          }}
        />
      </div>
      <p>
        Stored on this PC. Backups include review work and library organization. Demo and audio files are
        separate.
      </p>
      {error && <p role="alert">{error}</p>}
      {candidate ? (
        <>
          <h3>Restore from {candidate.title}</h3>
          <p>Selected categories replace current data. A recovery point keeps the previous version.</p>
          {Object.entries(labels).map(([key, label]) => (
            <label key={key} className="recovery-row">
              <input
                type="checkbox"
                checked={selected.includes(key)}
                onChange={() =>
                  select(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key])
                }
              />
              <strong>{label}</strong>
              {count(snapshot(), key)} → {count(candidate.data, key)}
            </label>
          ))}
          <div className="lib-tools">
            <button className="btn" onClick={() => preview(undefined)}>
              Cancel
            </button>
            <button className="btn primary" disabled={!selected.length || busy} onClick={restore}>
              <Check size={16} />
              Restore and reload
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="recovery-counts">
            {Object.entries(labels).map(([k, label]) => (
              <div key={k}>
                <strong>{count(snapshot(), k)}</strong>
                {label}
              </div>
            ))}
          </div>
          <h3>
            <History size={16} /> Recovery points
          </h3>
          <div className="recovery-history">
            {history.slice(1).map((r) => (
              <button
                key={r.rev}
                disabled={busy}
                className="recovery-row"
                onClick={() => prepare('revision ' + r.rev, async () => (await inspect(r.rev)).data)}
              >
                <strong>{new Date(r.created).toLocaleString()}</strong>Revision {r.rev}
                <ChevronRight size={14} />
              </button>
            ))}
            {history.length < 2 && (
              <p>Previous versions appear after you edit your workspace. Up to 25 are kept.</p>
            )}
          </div>
          <button
            className="btn"
            disabled={busy}
            onClick={() => prepare('this browser', async () => legacy())}
          >
            <DatabaseBackup size={15} />
            Recover legacy browser data
          </button>
        </>
      )}
    </section>
  )
}
export async function migrate() {
  if (!Object.keys(snapshot()).length) {
    const old = legacy()
    if (Object.keys(old).length) {
      if (!valid(old)) throw Error('Legacy data needs review. Browser originals are unchanged.')
      return old
    }
  }
}
