import { FileAge, recentFile } from './FileAge'
import { localWeb } from './browser'
import { removeDemo } from './browserLibrary'
import { useState } from 'react'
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
} from 'lucide-react'
import { read, save, mapName, type Entry, type Library, type Match } from './model'
import type { Catalog, CatalogItem } from './workspace'
export function indexMatch(game: Match) {
  const catalog = read<Catalog>('catalog', {})
  const prior = catalog[game.id]
  if (
    prior?.map === game.Map &&
    prior.rounds === game.Rounds.length &&
    Date.now() - (prior.lastOpened ?? 0) < 60000
  )
    return
  save('catalog', {
    ...catalog,
    [game.id]: {
      ...prior,
      teams: game.Rounds[0].Teams,
      map: game.Map,
      rounds: game.Rounds.length,
      lastOpened: Date.now(),
    },
  })
}
type Props = {
  lib: Library
  current: string
  compare: boolean
  open: (d: Entry) => void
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
  function update(id: string, patch: CatalogItem) {
    const changed = { ...catalog, [id]: { ...catalog[id], ...patch } }
    save('catalog', changed)
    set(changed)
  }
  const all = lib.demos.filter((d) => !compare || current !== d.id)
  const folders = [...new Set(all.map((d) => catalog[d.id]?.folder).filter((s): s is string => !!s))].sort()
  const categories = [
    { key: 'All demos', icon: Layers3 },
    { key: 'Favorites', icon: Star },
    { key: 'Recently opened', icon: Clock3 },
    ...folders.map((f) => ({ key: 'folder:' + f, icon: Folder })),
  ]
  const matches = (d: Entry, s: string) => {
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
      const m = catalog[d.id]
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
      return (
        matches(d, filter) &&
        recentFile(d.mtimeMs, days) &&
        (!source || d.source === source) &&
        query
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((word) => haystack.includes(word))
      )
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
              placeholder="Search teams, maps, tags or files"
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
            const m = catalog[d.id] ?? {}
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
                      <strong>{m.teams?.join(' vs ') || d.name}</strong>
                      <small>
                        {[
                          m.map && mapName(m.map),
                          m.rounds && m.rounds + ' rounds',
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
        <small>
          {demos.length} of {all.length} demos · Open a demo to index its teams and map.
        </small>
      </div>
    </section>
  )
}
