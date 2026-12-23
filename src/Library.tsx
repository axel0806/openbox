import { FileAge, recentFile } from './FileAge'
import { localWeb } from './browser'
import { browserMatch, removeDemo } from './browserLibrary'
import { useEffect, useRef, useState } from 'react'
import maps from './maps.json'
import {
  Star,
  Folder,
  Search,
  Check,
  Plus,
  ChevronRight,
  FileVideo,
  SlidersHorizontal,
  X,
  DatabaseBackup,
  Clock3,
  Layers3,
  MessageSquare,
} from 'lucide-react'
import {
  api,
  read,
  save,
  mapName,
  matchDetails,
  matchingComments,
  clock,
  type Pin,
  type Entry,
  type Library,
  type Match,
} from './model'
import type { Catalog, CatalogItem } from './workspace'
export function matchLabel(m: CatalogItem, blind: boolean) {
  const teams = m.teams ?? []
  if (blind || !Array.isArray(m.score) || m.score.length !== 2) return teams.join(' vs ')
  return teams.join('  ' + m.score.join('–') + '  ')
}
export async function fetchMatch(id: string, opened = true) {
  const data = localWeb ? await browserMatch(id) : await api<Match>('demo?id=' + encodeURIComponent(id))
  if (!Object.hasOwn(maps, data.Map) || data.Map === 'rush_001')
    throw Error('Radar unavailable for ' + data.Map)
  const game = { ...data, id }
  const catalog = read<Catalog>('catalog', {})
  const prior = catalog[game.id]
  if (
    prior?.score &&
    prior?.map === game.Map &&
    prior.rounds === game.Rounds.length &&
    (!opened || Date.now() - (prior.lastOpened ?? 0) < 60000)
  )
    return game
  save('catalog', {
    ...catalog,
    [game.id]: {
      ...prior,
      ...matchDetails(game.Map, game.Rounds.length, game.Rounds[game.Rounds.length - 1]),
      ...(opened ? { lastOpened: Date.now() } : {}),
    },
  })
  return game
}
type Props = {
  lib: Library
  current: string
  compare: boolean
  open: (d: Entry, pin?: Pin) => void
  recovery: () => void
}
export function Collection({ lib, current, open, compare, recovery }: Props) {
  const [days, setDays] = useState(0)
  const [query, search] = useState('')
  const [filter, choose] = useState('All demos')
  const [source, sourceBy] = useState('')
  const [sort, order] = useState('Newest')
  const [catalog, set] = useState<Catalog>(() => read('catalog', {}))
  const [editing, edit] = useState('')
  const [progress, report] = useState('')
  const [errors, failures] = useState<string[]>([])
  const stop = useRef(false)
  useEffect(
    () => () => {
      stop.current = true
    },
    [],
  )
  const blind = read('hideFuture', false)
  const pins = read<Record<string, Pin[]>>('pins', {})
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const hits = new Map<string, Pin[]>()
  function update(id: string, patch: CatalogItem) {
    const latest = read<Catalog>('catalog', {})
    const changed = { ...latest, [id]: { ...latest[id], ...patch } }
    save('catalog', changed)
    set(changed)
  }
  const all = lib.demos.filter((d) => !compare || current !== d.id)
  const folders = [...new Set(all.map((d) => catalog[d.id]?.folder).filter((s): s is string => !!s))].sort()
  const categories = [
    { key: 'All demos', icon: Layers3 },
    { key: 'Favorites', icon: Star },
    { key: 'Recently opened', icon: Clock3 },
    ...(!compare ? [{ key: 'Commented', icon: MessageSquare }] : []),
    ...folders.map((f) => ({ key: 'folder:' + f, icon: Folder })),
  ]
  const matches = (d: Entry, s: string) => {
    if (s === 'Commented') return !!pins[d.id]?.length
    const m = catalog[d.id]
    return (
      s === 'All demos' ||
      (s === 'Favorites'
        ? m?.favorite
        : s === 'Recently opened'
          ? m?.lastOpened
          : 'folder:' + m?.folder === s)
    )
  }
  const demos = all
    .filter((d) => {
      if (!matches(d, filter) || !recentFile(d.mtimeMs, days) || (source && d.source !== source)) return false
      const m = { ...catalog[d.id], ...d.details }
      const haystack = [
        d.name,
        d.source,
        m?.folder,
        m?.map && mapName(m.map),
        m?.map,
        ...(m?.teams ?? []),
        ...(m?.tags ?? []),
      ]
        .join(' ')
        .toLowerCase()
      const missing = terms.filter((word) => !haystack.includes(word))
      if (!compare && pins[d.id]?.length && (missing.length || filter === 'Commented')) {
        const found = matchingComments(pins[d.id], missing)
        if (found.length) hits.set(d.id, found)
      }
      return !missing.length || hits.has(d.id)
    })
    .sort((a, b) =>
      filter === 'Recently opened'
        ? (catalog[b.id]?.lastOpened ?? 0) - (catalog[a.id]?.lastOpened ?? 0)
        : sort === 'Name'
          ? a.name.localeCompare(b.name)
          : sort === 'Largest'
            ? b.size - a.size
            : b.mtimeMs - a.mtimeMs,
    )
  const missing = demos.filter((d) => !d.details && !catalog[d.id]?.score && d.id !== 'example')
  async function indexVisible() {
    stop.current = false
    failures([])
    for (const [i, d] of missing.entries()) {
      if (stop.current) break
      report('Indexing ' + (i + 1) + ' / ' + missing.length + ' · ' + d.name)
      try {
        await fetchMatch(d.id, false)
        set(read<Catalog>('catalog', {}))
      } catch (e) {
        failures((list) => [...list, d.name + ' · ' + (e as Error).message])
      }
    }
    report('')
  }
  return (
    <section className="collection">
      <aside>
        {categories.map(({ key, icon: Icon }) => (
          <button
            key={key}
            aria-pressed={key === filter}
            onClick={() => {
              choose(key)
              edit('')
            }}
          >
            <Icon size={15} />
            <span>{key.replace(/^folder:/, '')}</span>
            <small>{all.filter((d) => matches(d, key)).length}</small>
          </button>
        ))}
        <button className="lib-backup" onClick={recovery}>
          <DatabaseBackup size={15} />
          Backup & restore
        </button>
      </aside>
      <div className="lib-content">
        <div className="lib-tools">
          <label>
            <Search size={15} />
            <input
              aria-label="Search library"
              placeholder={compare ? 'Teams, maps, tags or files' : 'Teams, maps, files or comments'}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <button title="Clear search" onClick={() => search('')}>
                <X size={14} />
              </button>
            )}
          </label>
          <FileAge days={days} set={setDays} />
          <select aria-label="Demo source" value={source} onChange={(e) => sourceBy(e.target.value)}>
            <option value="">All sources</option>
            {[...new Set(all.map((d) => d.source))].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {filter !== 'Recently opened' && (
            <select aria-label="Sort library" value={sort} onChange={(e) => order(e.target.value)}>
              {['Newest', 'Name', 'Largest'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
        </div>
        <div className="lib-rows">
          {!demos.length && (
            <div className="lib-empty">
              <FileVideo size={24} />
              <strong>No matching demos</strong>
              <button
                className="btn"
                onClick={() => {
                  choose('All demos')
                  setDays(0)
                  sourceBy('')
                  search('')
                }}
              >
                Reset filters
              </button>
            </div>
          )}
          {demos.map((d) => {
            const m = { ...catalog[d.id], ...d.details }
            return (
              <div key={d.id} className="lib-item">
                <div className="lib-row">
                  <button
                    title={m.favorite ? 'Remove favorite' : 'Add favorite'}
                    aria-pressed={!!m.favorite}
                    className="icon"
                    onClick={() => update(d.id, { favorite: !m.favorite })}
                  >
                    <Star fill={m.favorite ? 'currentColor' : 'none'} />
                  </button>
                  <button className="lib-open" onClick={() => open(d)} title={d.name}>
                    {m.map && /^\w+$/.test(m.map) ? (
                      <img
                        alt=""
                        loading="lazy"
                        src={
                          (/^de_(ancient|anubis|cache|cbble|dust2|inferno|mirage|nuke|overpass|train|vertigo)$/.test(
                            m.map,
                          )
                            ? './thumb/'
                            : './radars/') +
                          m.map +
                          '.png'
                        }
                      />
                    ) : (
                      <FileVideo size={21} />
                    )}
                    <div>
                      <strong title="Score after the last complete round">
                        {matchLabel(m, blind) || d.name}
                      </strong>
                      <small>
                        {[
                          m.map && mapName(m.map),
                          m.rounds && m.rounds + ' rounds',
                          !!pins[d.id]?.length &&
                            pins[d.id].length + (pins[d.id].length === 1 ? ' comment' : ' comments'),
                          d.source,
                          d.mtimeMs ? new Date(d.mtimeMs).toLocaleDateString() : '',
                          d.size ? Math.ceil(d.size / 1e6) + ' MB' : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                      {m.folder || m.tags?.length ? (
                        <small className="lib-tags">
                          {[m.folder, ...(m.tags ?? []).map((t) => '#' + t)].filter(Boolean).join('  ·  ')}
                        </small>
                      ) : null}
                    </div>
                    {d.id === current ? (
                      <Check size={16} />
                    ) : compare ? (
                      <Plus size={16} />
                    ) : (
                      <ChevronRight size={16} />
                    )}
                  </button>
                  <button
                    className="icon"
                    title="Organize demo"
                    aria-expanded={editing === d.id}
                    onClick={() => edit(editing === d.id ? '' : d.id)}
                  >
                    <SlidersHorizontal />
                  </button>
                </div>
                {hits.has(d.id) && (
                  <div className="lib-comments">
                    {hits.get(d.id)!.map((p) => (
                      <button key={p.id} title={p.text} onClick={() => open(d, p)}>
                        <small>
                          R{p.round + 1} · {clock(p.time)}
                        </small>
                        <span>{p.text}</span>
                      </button>
                    ))}
                  </div>
                )}
                {editing === d.id && (
                  <form
                    className="lib-edit"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const fields = new FormData(e.currentTarget)
                      const folder = String(fields.get('folder')).trim()
                      const tags = [
                        ...new Set(
                          String(fields.get('tags'))
                            .split(',')
                            .map((t) => t.trim())
                            .filter(Boolean),
                        ),
                      ]
                      update(d.id, { folder, tags })
                      if (filter.startsWith('folder:')) choose(folder ? 'folder:' + folder : 'All demos')
                      edit('')
                    }}
                  >
                    <small>{d.name}</small>
                    <input
                      name="folder"
                      list="folders"
                      aria-label="Folder"
                      placeholder="Folder"
                      maxLength={60}
                      defaultValue={m.folder}
                    />
                    <datalist id="folders">
                      {folders.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </datalist>
                    <input
                      name="tags"
                      aria-label="Tags"
                      placeholder="Tags, comma separated"
                      maxLength={240}
                      defaultValue={m.tags?.join(', ')}
                    />
                    {localWeb && d.id !== 'example' && (
                      <button
                        type="button"
                        className="btn"
                        onClick={async () => {
                          if (
                            confirm(
                              'Remove ' +
                                d.name +
                                ' from this browser? Your original file and notes will stay intact.',
                            )
                          ) {
                            await removeDemo(d.id)
                            location.reload()
                          }
                        }}
                      >
                        Remove demo
                      </button>
                    )}
                    <button className="btn primary">Save</button>
                  </form>
                )}
              </div>
            )
          })}
        </div>
        <div className="lib-index">
          <small role="status">{progress || demos.length + ' of ' + all.length + ' demos'}</small>
          {progress ? (
            <button
              className="btn"
              onClick={() => {
                stop.current = true
              }}
            >
              Stop after this match
            </button>
          ) : (
            missing.length > 0 && (
              <button
                className="btn"
                title="Read teams, map and score for the visible demos without opening them"
                onClick={indexVisible}
              >
                Index {missing.length} {missing.length === 1 ? 'demo' : 'demos'}
              </button>
            )
          )}
        </div>
        {errors.length > 0 && (
          <div className="import-errors" role="alert">
            {errors.map((error, i) => (
              <p key={i}>{error}</p>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
