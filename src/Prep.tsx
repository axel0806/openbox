import PrepClips from './PrepClips'
import { Setups, opening } from './Setups'
import { Veto } from './Veto'
import { PistolReport, pistolDefaults, savedSpots } from './PistolReport'
import { pistolReport, failureGroups } from './pistols'
import { FileAge, recentFile } from './FileAge'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Download, Play, Plus, Trash2, X } from 'lucide-react'
import { mapName, read, save, type Library, type Match } from './model'
import { buyTypes } from './statsEngine'
import {
  summarize,
  contactOrder,
  locations,
  finishes,
  selectRows,
  metrics,
  leaders,
  pct,
  breakdown,
  suggest,
  rosterMatch,
  type Board,
  type Row,
  type Summary,
} from './prepEngine'
import type { Playlist } from './playlist'
import type { Catalog } from './workspace'
import './prep.css'

const cache = new Map<string, Summary>()
type Reports = Record<string, Board>
type Evidence = { title: string; items: { row: Row; time: number }[] }
type Props = {
  game: Match
  lib: Library
  fetchGame: (id: string) => Promise<Match>
  review: (list: Playlist, signal: AbortSignal) => Promise<void>
}
const empty = (game: Match): Board => ({
  title: game.Rounds[0].Teams[0].slice(0, 70) + ' prep',
  sources: [{ id: game.id, team: 0, baseline: false }],
  side: '',
  map: '',
  buy: '',
  enemy: '',
  notes: '',
})
let session: { id: string; board: Board; tab: string } | undefined
const winning = (items: Row[]) => pct(items.filter((r) => r.win).length, items.length)
const ratio = (a: number, b: number) => pct(a, b) + ' (' + a + '/' + b + ')'
export default function Prep({ game, lib, fetchGame, review }: Props) {
  const [tracker, track] = useState('')
  const [setup, setSetup] = useState(opening)
  const [pistol, setPistol] = useState(pistolDefaults)
  const [custom, rename] = useState(savedSpots)
  const [from, fromAt] = useState(0),
    [until, untilAt] = useState(20)
  const [prePlant, before] = useState(true)
  const [book, setBook] = useState<Reports>(() => read('prep', {}))
  const [id, select] = useState(() => session?.id ?? '')
  const [board, set] = useState(() => session?.board ?? empty(game))
  const [tab, view] = useState(session?.tab ?? 'Report')
  const [evidence, show] = useState<Evidence>()
  const [busy, wait] = useState('')
  const [error, warn] = useState('')
  const [remove, confirm] = useState(false)
  const [choice, choose] = useState('')
  const [days, setDays] = useState(0)
  const [folder, setFolder] = useState('')
  const [found, results] = useState<
    {
      id: string
      team: 0 | 1
      count: number
      players: string[]
      names: number
      selected: boolean
    }[]
  >()
  const [pending, check] = useState('')
  const [, refresh] = useState(0)
  const job = useRef<AbortController | null>(null)
  useEffect(() => () => job.current?.abort(), [])
  if (!cache.has(game.id)) cache.set(game.id, summarize(game))
  const names = new Map(lib.demos.map((d) => [d.id, d.name]))
  const catalog = read<Catalog>('catalog', {})
  const title = (key: string) => names.get(key) ?? (key === game.id ? 'Current match' : 'Missing demo')
  const sources = board.sources
  const folders = [...new Set(lib.demos.flatMap((d) => catalog[d.id]?.folder || []))].sort()
  const candidates = lib.demos.filter(
    (d) =>
      recentFile(d.mtimeMs, days) &&
      (!folder || catalog[d.id]?.folder === folder) &&
      !sources.some((s) => s.id === d.id),
  )
  const scan = candidates.filter((d) => d.id !== 'example')
  const selected = found?.filter((item) => item.selected) ?? []
  const maps = [...new Set(sources.map((s) => cache.get(s.id)?.map).filter((v): v is string => !!v))]
  const pistols = tab === 'Pistols'
  const sample = pistols ? { ...board, buy: 'Pistol', enemy: 'Pistol' } : board
  const allRows = selectRows(sample, cache, false)
  const pistolPlayer =
    pistols && pistol.player && allRows.some((r) => r.players.some((p) => p.id === pistol.player))
      ? pistol.player
      : ''
  const withPlayer = (r: Row) => !pistolPlayer || r.players.some((p) => p.id === pistolPlayer)
  const rows = allRows.filter(withPlayer)
  const past = selectRows(sample, cache, true).filter(withPlayer)
  const totals = metrics(rows),
    previous = metrics(past)
  const players = leaders(rows)
  const regions = tab === 'Positions' ? locations(rows, from, until, tracker, prePlant) : []
  const comparisons = sources.some((s) => s.baseline)
  const missing = sources.filter((s) => !cache.has(s.id))
  const omitted = sources.reduce((sum, s) => {
    const data = cache.get(s.id)
    return sum + (data ? data.rounds - data.sides.filter((r) => r.group === s.team).length : 0)
  }, 0)
  const pick = (key: string, next: Board) => {
    results(undefined)
    set(next)
    select(key)
    warn('')
    show(undefined)
    check('')
    confirm(false)
    choose('')
    session = { id: key, board: next, tab }
  }
  function change(patch: Partial<Board>) {
    if (patch.sources) results(undefined)
    const next = { ...board, ...patch }
    set(next)
    show(undefined)
    confirm(false)
    session = { id, board: next, tab }
    if (id) {
      const updated = { ...book, [id]: next }
      setBook(updated)
      save('prep', updated)
    }
  }
  function store() {
    const key = crypto.randomUUID()
    const updated = { ...book, [key]: board }
    setBook(updated)
    save('prep', updated)
    pick(key, board)
  }
  async function run(label: string, task: (s: AbortSignal) => Promise<void>) {
    if (busy) return
    const ctl = new AbortController()
    job.current = ctl
    wait(label)
    warn('')
    try {
      await task(ctl.signal)
    } catch (e) {
      if (!ctl.signal.aborted) warn((e as Error).message)
    } finally {
      if (!ctl.signal.aborted) wait('')
    }
  }
  async function index(key: string, signal: AbortSignal) {
    if (!cache.has(key)) {
      const match = await fetchGame(key)
      signal.throwIfAborted()
      cache.set(key, summarize(match))
      refresh((n) => n + 1)
    }
    return cache.get(key)!
  }
  function loadSaved(key: string) {
    if (!key) return pick('', empty(game))
    const b = book[key]
    pick(key, b)
    void run('Preparing report', async (signal) => {
      const failed: string[] = []
      for (const [i, s] of b.sources.entries()) {
        wait('Reading ' + (i + 1) + ' / ' + b.sources.length)
        try {
          await index(s.id, signal)
        } catch {
          signal.throwIfAborted()
          failed.push(title(s.id))
        }
      }
      if (failed.length) warn('Unavailable demos · ' + failed.join(', '))
    })
  }
  function add(key: string, team: 0 | 1) {
    change({ sources: [...sources, { id: key, team, baseline: false }] })
    choose('')
    check('')
  }
  function findRoster() {
    void run('Finding roster', async (signal) => {
      results(undefined)
      choose('')
      check('')
      const first = sources[0]
      const anchor = await index(first.id, signal)
      const matches: NonNullable<typeof found> = []
      const failed: string[] = []
      for (const [i, d] of scan.entries()) {
        signal.throwIfAborted()
        wait('Checking roster ' + (i + 1) + ' / ' + scan.length)
        try {
          const next = await index(d.id, signal)
          const match = rosterMatch(anchor, first.team, next)
          if (match) matches.push({ id: d.id, ...match, selected: true })
        } catch {
          signal.throwIfAborted()
          failed.push(d.name)
        }
      }
      signal.throwIfAborted()
      results(matches.sort((a, b) => b.count - a.count))
      if (failed.length) warn('Unavailable demos · ' + failed.join(', '))
    })
  }
  function inspect(title: string, items: Row[], time: (r: Row) => number | undefined = () => 0) {
    show({ title, items: items.map((row) => ({ row, time: time(row) ?? 0 })) })
  }
  const split = (
    label: string,
    groups: ReturnType<typeof breakdown>,
    at?: (r: Row) => number | undefined,
  ) => (
    <section>
      <h4>
        {label}
        <small>Wins / rounds</small>
      </h4>
      {groups.map((g) => (
        <button className="prep-split" key={g.title} onClick={() => inspect(g.title, g.items, at)}>
          <span>{g.title}</span>
          <i>
            <i style={{ width: pct(g.wins, g.items.length) }} />
          </i>
          <b>
            {g.wins} / {g.items.length}
          </b>
          <Play size={11} />
        </button>
      ))}
      {!groups.length && <p>No eligible rounds.</p>}
    </section>
  )
  function download() {
    const lines = [
      board.title,
      '',
      'Main sample · ' + rows.length + ' rounds · ' + winning(rows) + ' won',
      'Comparison · ' + past.length + ' rounds · ' + winning(past) + ' won',
      [sample.map && mapName(sample.map), sample.side, sample.buy, sample.enemy && 'vs ' + sample.enemy]
        .filter(Boolean)
        .join(' · ') || 'All situations',
      '',
      ...sources.map(
        (s) =>
          (s.baseline ? 'Comparison' : 'Main') +
          ' · ' +
          title(s.id) +
          ' · ' +
          (cache.get(s.id)?.teams[s.team] ?? 'Unavailable'),
      ),
      '',
      ...totals.map(
        (m, i) =>
          m.title +
          ' · ' +
          ratio(m.hits.length, m.eligible.length) +
          (comparisons ? ' vs ' + ratio(previous[i].hits.length, previous[i].eligible.length) : ''),
      ),
      '',
      ...breakdown(rows, (r) => mapName(r.map) + ' · ' + r.side).map(
        (g) => g.title + ' · ' + ratio(g.wins, g.items.length),
      ),
      '',
      ...players.map(
        (p) =>
          p.name +
          ' · ' +
          p.kills +
          ' K / ' +
          p.deaths +
          ' D · ' +
          p.rounds +
          ' rounds · ADR ' +
          (p.adr ?? '—'),
      ),
      '',
      ...(pistols
        ? [
            'Pistol formations at +' +
              pistol.second +
              's · ' +
              (pistol.exact ? 'Exact callouts' : 'Grouped callouts'),
            ...(pistolPlayer ? ['With ' + rows[0].players.find((p) => p.id === pistolPlayer)?.name] : []),
            ...breakdown(rows, (r) => mapName(r.map) + ' · ' + r.side).flatMap((g) => {
              const report = pistolReport(g.items, pistol.second, pistol.exact, custom)
              return [
                g.title + ' · ' + report.names.size + ' / ' + g.items.length + ' complete',
                ...report.groups.flatMap((t) => [
                  t.title +
                    ' · Share ' +
                    ratio(t.items.length, report.names.size) +
                    ' · Won ' +
                    ratio(t.wins, t.items.length),
                  ...breakdown(t.items, (r) => r.opponent).map(
                    (o) => '  vs ' + o.title + ' · Won ' + ratio(o.wins, o.items.length),
                  ),
                  ...failureGroups(t.items).map(
                    (f) => '  ' + f.label + ' · Lost ' + ratio(f.losses.length, f.sample.length),
                  ),
                ]),
              ]
            }),
            '',
          ]
        : []),
      'Plant destinations by economy',
      ...breakdown(rows, (r) => [mapName(r.map), r.side, r.buy + ' vs ' + r.enemy].join(' · ')).map(
        (g) =>
          g.title +
          ' · A / B / other ' +
          finishes(g.items)
            .map((set) => set.length)
            .join(' / '),
      ),
      board.notes,
      '',
      'Round references',
      ...rows.map(
        (r) =>
          title(r.id) +
          ' · R' +
          (r.n + 1) +
          ' · ' +
          r.side +
          ' · ' +
          r.buy +
          ' vs ' +
          r.enemy +
          ' · ' +
          (r.win ? 'W' : 'L'),
      ),
    ]
    const a = document.createElement('a')
    a.download = (board.title.replace(/[^\w-]+/g, '-') || 'prep') + '.txt'
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const filters = [
    ['map', 'All maps', maps],
    ['side', 'Both sides', ['CT', 'T']],
    ['buy', 'Team buy', buyTypes],
    ['enemy', 'Opponent buy', buyTypes],
  ] as const
  const tabs = ['Report', 'Pistols', 'Map pool', 'Players', 'Playbook', 'Positions', 'Setups', 'Veto']
  return (
    <div className="prep">
      {busy && (
        <div role="status">
          {busy}
          <button
            className="btn"
            onClick={() => {
              job.current?.abort()
              wait('')
            }}
          >
            Cancel
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={!!busy}>
        <div className="prep-top">
          <select aria-label="Saved reports" value={id} onChange={(e) => loadSaved(e.target.value)}>
            <option value="">New report</option>
            {Object.entries(book).map(([k, b]) => (
              <option key={k} value={k}>
                {b.title || 'Untitled'}
              </option>
            ))}
          </select>
          <input
            aria-label="Report name"
            value={board.title}
            maxLength={100}
            onChange={(e) => change({ title: e.target.value })}
          />
          {!id ? (
            <button className="btn primary" disabled={!board.title.trim()} onClick={store}>
              Save report
            </button>
          ) : (
            <>
              <small>Autosave on</small>
              <button className="btn" onClick={() => pick('', empty(game))}>
                New report
              </button>
            </>
          )}
          <button
            className="btn"
            disabled={!rows.length || !!missing.length}
            title="Includes demo names, stats, notes and round references"
            onClick={download}
          >
            <Download size={14} />
            Export brief
          </button>
          {id && (
            <button className="icon" title="Delete report" onClick={() => confirm(!remove)}>
              <Trash2 size={15} />
            </button>
          )}
        </div>
        {remove && (
          <div className="prep-top">
            Delete this saved report?
            <button className="btn" onClick={() => confirm(false)}>
              Cancel
            </button>
            <button
              className="btn"
              onClick={() => {
                const updated = { ...book }
                delete updated[id]
                setBook(updated)
                save('prep', updated)
                pick('', empty(game))
              }}
            >
              Delete
            </button>
          </div>
        )}
        <div className="prep-body">
          <aside>
            <h4>
              Match selection<small>{sources.length} demos</small>
            </h4>
            <label>
              Files modified{' '}
              <FileAge
                days={days}
                set={(n) => {
                  setDays(n)
                  results(undefined)
                  choose('')
                  check('')
                }}
              />
            </label>
            {folders.length > 0 && (
              <select
                aria-label="Library folder"
                value={folder}
                onChange={(e) => {
                  setFolder(e.target.value)
                  choose('')
                  check('')
                  results(undefined)
                }}
              >
                <option value="">All folders</option>
                {folders.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
            <div className="prep-add">
              <select
                aria-label="Add demo to report"
                value={choice}
                onChange={(e) => {
                  choose(e.target.value)
                  check('')
                }}
              >
                <option value="">Choose a demo…</option>
                {candidates.map((d) => (
                  <option key={d.id} value={d.id}>
                    {[(d.details ?? catalog[d.id])?.teams?.join(' vs '), d.name].filter(Boolean).join(' · ')}
                  </option>
                ))}
              </select>
              <button
                title="Add selected demo"
                className="icon"
                disabled={!choice}
                onClick={() =>
                  run('Reading demo', async (signal) => {
                    const next = await index(choice, signal)
                    const anchor = cache.get(sources[0].id)
                    const team = anchor ? suggest(anchor, sources[0].team, next) : undefined
                    if (team === undefined) check(choice)
                    else add(choice, team as 0 | 1)
                  })
                }
              >
                <Plus size={16} />
              </button>
            </div>
            {scan.length > 0 && !found && (
              <button
                className="btn prep-find"
                onClick={findRoster}
                title="Look for at least three players from the first selected team in the other demos"
              >
                Find roster in {scan.length} {scan.length === 1 ? 'demo' : 'demos'}
              </button>
            )}
            {found && (
              <div className="prep-results">
                <h4>
                  {found.length ? 'Shared players' : 'No roster matches'}
                  <button className="icon" title="Dismiss roster results" onClick={() => results(undefined)}>
                    <X size={14} />
                  </button>
                </h4>
                <small>
                  3+ players from {cache.get(sources[0].id)?.teams[sources[0].team]} in the opening round
                </small>
                {found.map((item) => (
                  <label key={item.id}>
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={() =>
                        results(
                          found.map((other) =>
                            other === item ? { ...item, selected: !item.selected } : other,
                          ),
                        )
                      }
                    />
                    <span>
                      {cache.get(item.id)!.teams[item.team]} · {mapName(cache.get(item.id)!.map)}
                      <small>
                        {item.count} shared
                        {item.names ? ' · ' + item.names + ' by name' : ' by ID'}
                      </small>
                      <small>{item.players.join(', ')}</small>
                      <small>{title(item.id)}</small>
                    </span>
                  </label>
                ))}
                {found.length > 0 && (
                  <button
                    className="btn"
                    disabled={!selected.length}
                    onClick={() => {
                      change({
                        sources: [
                          ...sources,
                          ...selected.map(({ id, team }) => ({ id, team, baseline: false })),
                        ],
                      })
                      choose('')
                      check('')
                    }}
                  >
                    Add {selected.length} to report
                  </button>
                )}
              </div>
            )}
            {pending && (
              <div className="prep-pick">
                Which team are you scouting?
                {cache.get(pending)?.teams.map((name, i) => (
                  <button key={i} className="btn" onClick={() => add(pending, i as 0 | 1)}>
                    {name}
                  </button>
                ))}
              </div>
            )}
            <div className="prep-sources">
              {sources.map((s, i) => {
                const data = cache.get(s.id)
                return (
                  <div key={s.id}>
                    <div>
                      <strong title={title(s.id)}>{title(s.id)}</strong>
                      {sources.length > 1 && (
                        <button
                          className="icon"
                          title="Remove demo from report"
                          onClick={() => change({ sources: sources.filter((x) => x !== s), map: '' })}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                    {data ? (
                      <>
                        <small>
                          {mapName(data.map)} · {data.rounds} rounds
                        </small>
                        <select
                          aria-label={'Team in demo ' + (i + 1)}
                          value={s.team}
                          onChange={(e) =>
                            change({
                              sources: sources.map((x) =>
                                x === s ? { ...s, team: Number(e.target.value) as 0 | 1 } : x,
                              ),
                            })
                          }
                        >
                          {data.teams.map((t, j) => (
                            <option value={j} key={j}>
                              {t} · starts {j ? 'T' : 'CT'}
                            </option>
                          ))}
                        </select>
                        <label>
                          <input
                            type="checkbox"
                            checked={s.baseline}
                            onChange={() =>
                              change({
                                sources: sources.map((x) => (x === s ? { ...s, baseline: !s.baseline } : x)),
                              })
                            }
                          />
                          Comparison group
                        </label>
                      </>
                    ) : (
                      <button
                        className="btn"
                        onClick={() =>
                          run('Loading demo', async (signal) => {
                            await index(s.id, signal)
                          })
                        }
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
            <textarea
              aria-label="Game plan"
              maxLength={8000}
              value={board.notes}
              placeholder="Game plan, counters and practice priorities…"
              onChange={(e) => change({ notes: e.target.value })}
            />
          </aside>
          <main>
            {tab !== 'Veto' && (
              <div className="prep-top">
                {filters
                  .filter(([k]) => !pistols || k === 'map' || k === 'side')
                  .map(([k, label, options]) => (
                    <select
                      aria-label={label}
                      key={k}
                      value={board[k]}
                      onChange={(e) => change({ [k]: e.target.value })}
                    >
                      <option value="">{label}</option>
                      {options.map((v) => (
                        <option key={v} value={v}>
                          {k === 'map' ? mapName(v) : v}
                        </option>
                      ))}
                    </select>
                  ))}
                {!pistols && (
                  <select
                    aria-label="Quick buy matchup"
                    value=""
                    onChange={(e) => {
                      const [buy, enemy] = e.target.value.split('|')
                      change({ buy, enemy })
                    }}
                  >
                    <option disabled value="">
                      Matchups
                    </option>
                    <option value="|">All buys</option>
                    <option value="Pistol|Pistol">Pistols</option>
                    <option value="Half buy|Full buy">Half vs full</option>
                    <option value="Full buy|Half buy">Full vs half</option>
                    <option value="Force buy|Full buy">Force vs full</option>
                    <option value="Full buy|Force buy">Full vs force</option>
                    <option value="Full buy|Full buy">Full vs full</option>
                  </select>
                )}
                <button
                  className="btn"
                  onClick={() => {
                    if (pistols) {
                      setPistol(pistolDefaults)
                      change({ side: '', map: '' })
                    } else change({ side: '', map: '', buy: '', enemy: '' })
                  }}
                >
                  Reset
                </button>
              </div>
            )}
            <div className="prep-tabs">
              {tabs.map((t) => (
                <button
                  key={t}
                  aria-pressed={!evidence && tab === t}
                  onClick={() => {
                    view(t)
                    show(undefined)
                    session = { id, board, tab: t }
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="prep-scroll" key={evidence?.title ?? tab}>
              {tab !== 'Veto' && missing.length > 0 && (
                <p role="alert">Partial report · {missing.length} unavailable demos</p>
              )}
              {tab !== 'Veto' && omitted > 0 && (
                <p>{omitted} rounds excluded for uncertain team or outcome.</p>
              )}
              {tab === 'Veto' ? (
                <Veto teams={game.Rounds[0].Teams} />
              ) : evidence ? (
                <>
                  <h4>
                    <button className="btn" onClick={() => show(undefined)}>
                      <ArrowLeft size={14} />
                      Back
                    </button>
                    {evidence.title}
                    <small>{evidence.items.length} rounds</small>
                  </h4>
                  {[...new Set(evidence.items.map((h) => h.row.map))].map((map) => {
                    const items = evidence.items.filter((h) => h.row.map === map)
                    return (
                      <PrepClips
                        key={map}
                        items={items}
                        finding={evidence.title}
                        report={board.title}
                        title={title}
                        watch={(list) => void run('Opening rounds', (signal) => review(list, signal))}
                      />
                    )
                  })}
                </>
              ) : !rows.length ? (
                <p>
                  {pistols
                    ? 'No pistol rounds for this sample. Check map, side and team selection.'
                    : 'No main rounds. Keep at least one demo outside the comparison group and check your filters.'}
                </p>
              ) : (
                <>
                  <p>
                    {rows.length} main rounds ·{' '}
                    {comparisons
                      ? past.length + ' comparison rounds'
                      : 'Check team selections before comparing demos'}
                    {rows.length < 10 ? ' · Small sample' : ''}
                  </p>
                  {pistols && (
                    <PistolReport
                      rows={rows}
                      rosterRows={allRows}
                      custom={custom}
                      rename={rename}
                      past={past}
                      lib={lib}
                      query={pistol}
                      update={setPistol}
                      inspect={inspect}
                    />
                  )}
                  {tab === 'Setups' && (
                    <Setups rows={rows} past={past} query={setup} update={setSetup} inspect={inspect} />
                  )}
                  {tab === 'Report' && (
                    <>
                      <div className="prep-metrics">
                        {totals.map((m, i) => {
                          const prev = previous[i]
                          const delta =
                            m.rate !== null && prev.rate !== null
                              ? Math.round((m.rate - prev.rate) * 100)
                              : null
                          return (
                            <section key={m.title}>
                              <h4>{m.title}</h4>
                              <strong>{pct(m.hits.length, m.eligible.length)}</strong>{' '}
                              <small>
                                {m.hits.length} / {m.eligible.length}
                                {m.eligible.length > 0 && m.eligible.length < 10 ? ' · Small sample' : ''}
                              </small>
                              {comparisons && (
                                <button
                                  className="prep-baseline"
                                  disabled={!prev.eligible.length}
                                  title="Review comparison rounds"
                                  onClick={() =>
                                    inspect(m.title + ' · Comparison', prev.eligible, (r) =>
                                      m.at === 'round' ? 0 : r[m.at],
                                    )
                                  }
                                >
                                  Comparison {ratio(prev.hits.length, prev.eligible.length)}{' '}
                                  {delta !== null ? ' · ' + (delta > 0 ? '+' : '') + delta + ' pp' : ''}
                                  <Play size={10} />
                                </button>
                              )}
                              <div className="prep-links">
                                {[m.hits, m.eligible.filter((row) => !m.hits.includes(row))].map(
                                  (items, j) => (
                                    <button
                                      key={j}
                                      disabled={!items.length}
                                      onClick={() =>
                                        inspect(m.title + (j ? ' · No' : ' · Yes'), items, (r) =>
                                          m.at === 'round' ? 0 : r[m.at],
                                        )
                                      }
                                    >
                                      {j ? 'No' : 'Yes'} · {items.length}
                                      <Play size={10} />
                                    </button>
                                  ),
                                )}
                              </div>
                            </section>
                          )
                        })}
                      </div>
                      <p>
                        Opening duels count identifiable enemy kills. Trades use five seconds. Comparison
                        changes are percentage points.
                      </p>
                    </>
                  )}
                  {tab === 'Map pool' && (
                    <>
                      {split(
                        'Win rate by map and side',
                        breakdown(rows, (r) => mapName(r.map) + ' · ' + r.side),
                      )}
                      {split(
                        'Economy matchups',
                        breakdown(rows, (r) => r.buy + ' vs ' + r.enemy),
                      )}
                      {split(
                        'Plant outcomes',
                        breakdown(rows, (r) =>
                          r.site ? mapName(r.map) + ' · ' + r.side + ' · ' + r.site : '',
                        ),
                        (r) => r.plantTime,
                      )}
                    </>
                  )}
                  {tab === 'Players' && (
                    <>
                      <table>
                        <thead>
                          <tr>
                            {['Player', 'Rnds', 'K / D', 'KPR', 'ADR', 'KAST', 'Opening + / −', 'Trades'].map(
                              (h) => (
                                <th key={h}>{h}</th>
                              ),
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {players.map((p) => (
                            <tr key={p.id}>
                              <td>
                                <button
                                  onClick={() =>
                                    inspect(
                                      p.name,
                                      rows.filter((r) => r.players.some((x) => x.id === p.id)),
                                      (r) => r.players.find((x) => x.id === p.id)?.firstKill,
                                    )
                                  }
                                >
                                  {p.name}
                                </button>
                              </td>
                              <td>{p.rounds}</td>
                              <td>
                                {p.kills} / {p.deaths}
                              </td>
                              <td>{p.kpr.toFixed(2)}</td>
                              <td title={p.damageRounds + ' rounds with damage data'}>{p.adr ?? '—'}</td>
                              <td title={p.kastRounds + ' rounds with KAST data'}>
                                {pct(p.kast, p.kastRounds)}
                              </td>
                              <td>
                                {p.openWins} / {p.openLosses}
                              </td>
                              <td>{p.tradeKills}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p>
                        Ranked by kills per round. Select a player to review their first kill or round start.
                        Steam IDs identify players when available. Older demos use names.
                      </p>
                    </>
                  )}

                  {tab === 'Playbook' && (
                    <>
                      <p>
                        Each row counts rounds once. Fast means three living attackers were recorded together
                        on a bombsite within 25 seconds. A and B use confirmed plants. A fast round can also
                        have a plant.
                      </p>
                      {breakdown(rows, (r) =>
                        [mapName(r.map), r.side, r.buy + ' vs ' + r.enemy].join(' · '),
                      ).map((g) => {
                        const attacks = g.items[0].side === 'T'
                        const quick = g.items.filter((r) => r.fast)
                        return (
                          <section key={g.title}>
                            <h4>
                              {g.title}
                              <small>{g.items.length} rounds</small>
                            </h4>
                            <div className="prep-cuts">
                              {[...finishes(g.items), ...(attacks ? [quick] : [])].map((set, i) => {
                                const label = ['A plant', 'B plant', 'No known plant', 'Fast'][i]
                                return (
                                  <button
                                    key={label}
                                    disabled={!set.length}
                                    onClick={() =>
                                      inspect(g.title + ' · ' + label, set, (r) =>
                                        i === 3 ? r.fast?.time : r.plantTime,
                                      )
                                    }
                                  >
                                    {label}
                                    <strong>{ratio(set.length, g.items.length)}</strong>
                                  </button>
                                )
                              })}
                            </div>
                            {g.items.some((r) => r.firstDamage !== undefined) && (
                              <>
                                <p>
                                  First enemy damage vs this team's first throw ·{' '}
                                  {g.items.filter((r) => r.firstDamage !== undefined).length} rounds with
                                  damage timing
                                </p>
                                <div className="prep-cuts">
                                  {breakdown(g.items, contactOrder).map((bucket) => (
                                    <button
                                      key={bucket.title}
                                      onClick={() =>
                                        inspect(
                                          g.title + ' · ' + bucket.title,
                                          bucket.items,
                                          (r) => r.firstDamage,
                                        )
                                      }
                                    >
                                      {bucket.title}
                                      <strong>
                                        {bucket.items.length} · {winning(bucket.items)} won
                                      </strong>
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </section>
                        )
                      })}
                    </>
                  )}
                  {tab === 'Positions' && (
                    <>
                      <div className="prep-window">
                        <select
                          aria-label="Track player"
                          value={tracker}
                          onChange={(e) => track(e.target.value)}
                        >
                          <option value="">Entire lineup</option>
                          {players.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                        <label>
                          From{' '}
                          <input
                            type="number"
                            min={0}
                            max={180}
                            value={from}
                            onChange={(e) => fromAt(Math.max(0, Math.min(180, +e.target.value)))}
                          />
                          s
                        </label>
                        <label>
                          To{' '}
                          <input
                            type="number"
                            min={from}
                            max={180}
                            value={until}
                            onChange={(e) => untilAt(Math.max(0, Math.min(180, +e.target.value)))}
                          />
                          s
                        </label>
                        <button
                          className="btn"
                          onClick={() => {
                            fromAt(0)
                            untilAt(180)
                          }}
                        >
                          Full round
                        </button>
                        <button
                          className="btn"
                          onClick={() => {
                            fromAt(30)
                            untilAt(45)
                          }}
                        >
                          1:25–1:10
                        </button>
                        <label>
                          <input
                            type="checkbox"
                            checked={prePlant}
                            onChange={(e) => before(e.target.checked)}
                          />
                          Before plant
                        </label>
                      </div>
                      <p>
                        Elapsed time from freeze end. Counts living players observed in each location, once
                        per round. Presence does not establish control. Select any count to replay its rounds
                        at first entry.
                      </p>
                      {from > until ? (
                        <p>Choose an end time after the start.</p>
                      ) : (
                        <>
                          <div className="prep-places">
                            <b>Location</b>
                            <b>Reached</b>
                            <b>A plant</b>
                            <b>B plant</b>
                            <b>Other</b>
                          </div>
                          {regions.map((g) => (
                            <div key={g.key} className="prep-places">
                              <span>
                                {g.place}
                                <small>
                                  {mapName(g.map)} · {g.side}
                                </small>
                              </span>
                              {[g.items, ...finishes(g.items)].map((set, i) => (
                                <button
                                  key={i}
                                  disabled={!set.length}
                                  title={
                                    g.place +
                                    ' · ' +
                                    ['All visits', 'A plant', 'B plant', 'No known plant'][i]
                                  }
                                  onClick={() =>
                                    inspect(
                                      g.key +
                                        ' · ' +
                                        ['All visits', 'A plant', 'B plant', 'No known plant'][i],
                                      set,
                                      (r) => g.times.get(r),
                                    )
                                  }
                                >
                                  {set.length}
                                  <small>{pct(set.length, i ? g.items.length : g.total)}</small>
                                </button>
                              ))}
                            </div>
                          ))}
                          {!regions.length && (
                            <p>
                              No location samples in this interval. Try a wider time window or another player.
                            </p>
                          )}
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </main>
        </div>
      </fieldset>
    </div>
  )
}
