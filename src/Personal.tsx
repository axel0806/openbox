import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Play, Star, Download } from 'lucide-react'
import { clock, mapName, read, save, type Library, type Match } from './model'
import { pct } from './prepEngine'
import {
  personalIndex,
  identity,
  record,
  partition,
  coaching,
  type PersonalRow,
  type MomentRef,
} from './personalEngine'
import { segment, type Playlist } from './playlist'
import './personal.css'

const cache = new Map<string, PersonalRow[]>()
type Props = {
  game: Match
  round: number
  slot: number
  lib: Library
  fetchGame: (id: string) => Promise<Match>
  review: (p: Playlist, s: AbortSignal) => Promise<void>
}
const titles = [
  'Highlights',
  'OpenRating',
  'Map & buy',
  'Weapons',
  'Opponents',
  'Roles',
  'History',
  'Leaderboard',
]
function Ratings({ game, round, replay }: { game: Match; round: number; replay: (n: number) => void }) {
  const [scope, setScope] = useState('current')
  const single = !['All', 'CT', 'T'].includes(scope)
  const n = scope === 'current' ? round : single ? Number(scope) : 0
  const r = game.Rounds[n]
  const scores = single ? r.Impact : r.Ratings?.map((s) => s[scope as 'All' | 'CT' | 'T'])
  const rows = r.Players.map((name, i) => ({ name, score: scores?.[i], side: i < r.CT ? 'CT' : 'T' })).sort(
    (a, b) => (b.score?.Swing ?? 0) - (a.score?.Swing ?? 0),
  )
  return (
    <section className="rating-view">
      <div className="prep-top">
        <strong>OpenRating · {mapName(game.Map)}</strong>
        <select aria-label="OpenRating sample" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="current">Current round · R{round + 1}</option>
          <option value="All">Entire match</option>
          <option value="CT">CT rounds</option>
          <option value="T">T rounds</option>
          {game.Rounds.map((_, i) => (
            <option value={i} key={i}>
              Round {i + 1}
            </option>
          ))}
        </select>
        {single && (
          <button className="btn" onClick={() => replay(n)}>
            Replay R{n + 1}
          </button>
        )}
      </div>
      {!scores?.length ? (
        <p>
          No score for this sample. OpenRating needs a newly parsed 5v5 demo with stable player IDs. Older
          browser imports can be reimported.
        </p>
      ) : (
        <>
          <p>
            Estimated impact from the current demo. Swing is measured in percentage points per round.{' '}
            {single
              ? 'Single-round ratings are experimental. Use Swing to compare individual plays.'
              : 'Side splits follow each player through halftime.'}
          </p>
          <table>
            <thead>
              <tr>
                <th>Player</th>
                <th>{single ? 'Side' : 'Rounds'}</th>
                <th>Swing</th>
                <th>Rating</th>
                <th>KAST</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ name, score: s, side }, i) => (
                <tr key={i}>
                  <td>{name}</td>
                  <td>{single ? side : s?.Rounds}</td>
                  {s?.Rounds ? (
                    <>
                      <td style={{ color: s.Swing > 0 ? 'var(--info-fg)' : undefined }}>
                        {s.Swing > 0 ? '+' : ''}
                        {s.Swing.toFixed(2)} pp
                      </td>
                      <td>{s.Rating.toFixed(2)}</td>
                      <td>{s.KAST.toFixed(0)}%</td>
                    </>
                  ) : (
                    <td colSpan={3}>No rounds</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}
const start = (r: PersonalRow) => ({ row: r, time: 0 })
export default function Personal({ game, round, slot, lib, fetchGame, review }: Props) {
  if (!cache.has(game.id)) cache.set(game.id, personalIndex(game))
  const [favorite, pin] = useState(() => read<string>('myPlayer', ''))
  const [scope, setScope] = useState('all')
  const [map, setMap] = useState('')
  const [side, setSide] = useState('')
  const [equipment, filterEquipment] = useState({ buy: '', enemy: '', gun: '' })
  const [tab, setTab] = useState(titles[0])
  const [error, warn] = useState('')
  const [busy, wait] = useState('')
  const [detail, show] = useState<{ title: string; items: MomentRef[] }>()
  const job = useRef<AbortController | null>(null)
  useEffect(() => () => job.current?.abort(), [])
  const entries = lib.demos.filter((d) => d.id !== 'example' || d.id === game.id)
  const pending = entries.filter((d) => !cache.has(d.id))
  const [id, select] = useState(() =>
    slot >= 0 ? identity(game.Rounds[round], slot) : favorite || cache.get(game.id)?.[0]?.id || '',
  )
  const names = new Map(entries.map((d) => [d.id, d.name]))
  const data = [...cache].filter(([key]) => key === game.id || names.has(key)).flatMap(([, rows]) => rows)
  const roster = partition(data, (r) => r.id)
  const profile = data.find((r) => r.id === id)
  const player = profile?.name ?? 'Saved player'
  const sample = data.filter(
    (r) =>
      (scope === 'all' || scope === r.demo) &&
      (!map || r.map === map) &&
      (!side || r.side === side) &&
      (!equipment.buy || equipment.buy === r.buy) &&
      (!equipment.enemy || equipment.enemy === r.enemy) &&
      (!equipment.gun || equipment.gun === r.gun),
  )
  const rows = sample.filter((r) => r.id === id)
  const totals = record(rows)
  const dates = new Map(entries.map((d) => [d.id, d.mtimeMs]))
  const matches = partition(rows, (r) => r.demo).sort(([a], [b]) => (dates.get(b) ?? 0) - (dates.get(a) ?? 0))
  const duels = rows.flatMap((row) => row.duels.map((d) => ({ ...d, row })))
  const rank = partition(sample, (r) => r.id)
    .map(([key, items]) => ({ key, items, t: record(items) }))
    .sort((a, b) => b.t.kpr - a.t.kpr || b.items.length - a.items.length)
  function reset() {
    filterEquipment({ buy: '', enemy: '', gun: '' })
    show(undefined)
    setMap('')
    setSide('')
    setScope('all')
  }
  function selectPlayer(key: string) {
    select(key)
    show(undefined)
    setTab(titles[0])
  }
  async function run(task: (s: AbortSignal) => Promise<void>) {
    const c = new AbortController()
    job.current = c
    warn('')
    wait('Loading rounds')
    try {
      await task(c.signal)
    } catch (e) {
      if (!c.signal.aborted) warn((e as Error).message)
    } finally {
      if (!c.signal.aborted) wait('')
    }
  }
  function scan() {
    void run(async (s) => {
      const errors: string[] = []
      for (const [i, d] of pending.entries()) {
        s.throwIfAborted()
        wait('Analyzing demo ' + (i + 1) + ' of ' + pending.length)
        try {
          const g = await fetchGame(d.id)
          s.throwIfAborted()
          cache.set(g.id, personalIndex(g))
        } catch {
          if (!s.aborted) errors.push(d.name)
        }
      }
      if (errors.length) warn('Could not read ' + errors.join(', ') + '. Retry with Analyze library.')
    })
  }
  function watch(items: MomentRef[]) {
    void run((signal) =>
      review(
        {
          title: 'Player report',
          map: items[0].row.map,
          items: items.map(({ row, time, until }) => ({
            demo: row.demo,
            match: row.key,
            round: row.n,
            teams: row.teams,
            time,
            until,
            note: player + ' · ' + (detail?.title ?? 'Round ' + (row.n + 1)),
          })),
        },
        signal,
      ),
    )
  }
  function split(
    title: string,
    groups: ReturnType<typeof partition<PersonalRow>>,
    at = (r: PersonalRow, label: string) => 0,
  ) {
    return (
      <section>
        <h4>
          {title}
          <small>Wins / rounds · K / D</small>
        </h4>
        {groups.map(([label, items]) => {
          const t = record(items)
          return (
            <button
              disabled={!items.length}
              key={label}
              className="prep-split"
              onClick={() =>
                show({ title: label, items: items.map((row) => ({ row, time: at(row, label) })) })
              }
            >
              <span>{label}</span>
              <i>
                <i style={{ width: pct(t.wins, t.rounds) }} />
              </i>
              <b>
                {t.wins} / {t.rounds}
              </b>
              <b>
                {t.kills} / {t.deaths}
              </b>
              <Play size={11} />
            </button>
          )
        })}
        {!groups.length && <p>No recorded events in this sample.</p>}
      </section>
    )
  }
  function download() {
    const report = [
      [
        equipment.buy || 'All buys',
        equipment.enemy || 'All enemy buys',
        equipment.gun || 'All starting weapons',
      ].join(' · '),
      player + ' · ' + (map ? mapName(map) : 'All maps') + ' · ' + (side || 'Both sides'),
      rows.length +
        ' rounds · ' +
        totals.kills +
        ' kills · ' +
        totals.deaths +
        ' deaths · ADR ' +
        (totals.adr ?? '—'),
      ...coaching(rows).map((c) => c.title + ' · ' + c.items.length),
      '',
      ...matches.map(([key, items]) =>
        [
          names.get(key),
          mapName(items[0].map),
          record(items).wins + ' / ' + items.length + ' rounds won',
        ].join(' · '),
      ),
      '',
      ...duels.map((d) =>
        [
          names.get(d.row.demo),
          'R' + (d.row.n + 1),
          clock(d.time),
          d.won ? 'Killed' : 'Died to',
          d.opponent,
          d.weapon,
        ].join(' · '),
      ),
    ]
    const a = document.createElement('a')
    a.download = 'openbox-player-report.txt'
    a.href = URL.createObjectURL(new Blob([report.join('\n')], { type: 'text/plain' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <div className="prep personal">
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
            Stop
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={!!busy}>
        {tab !== 'OpenRating' && (
          <>
            <div className="prep-top">
              <select aria-label="Profile player" value={id} onChange={(e) => selectPlayer(e.target.value)}>
                {!profile && <option value={id}>Pick a player</option>}
                {roster.map(([key, items]) => (
                  <option key={key} value={key}>
                    {items[0].name}
                    {key === favorite ? ' ★' : ''}
                  </option>
                ))}
              </select>
              <button
                className="icon"
                title={id === favorite ? 'Forget my player' : 'Remember my player'}
                disabled={!profile}
                onClick={() => {
                  const next = id === favorite ? '' : id
                  pin(next)
                  save('myPlayer', next)
                }}
              >
                <Star size={16} fill={id === favorite ? 'currentColor' : 'none'} />
              </button>
              <select
                aria-label="Report sample"
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value)
                  show(undefined)
                }}
              >
                <option value="all">All analyzed demos</option>
                {entries
                  .filter((d) => cache.has(d.id))
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
              <select
                aria-label="Profile map"
                value={map}
                onChange={(e) => {
                  setMap(e.target.value)
                  show(undefined)
                }}
              >
                <option value="">All maps</option>
                {[...new Set(data.map((r) => r.map))].map((m) => (
                  <option key={m} value={m}>
                    {mapName(m)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Profile side"
                value={side}
                onChange={(e) => {
                  setSide(e.target.value)
                  show(undefined)
                }}
              >
                <option value="">Both sides</option>
                <option>CT</option>
                <option>T</option>
              </select>
              <button className="btn" disabled={!pending.length} onClick={scan}>
                {pending.length ? 'Analyze library · ' + pending.length : 'Library analyzed'}
              </button>
              <button
                className="icon"
                title="Export player report"
                disabled={!rows.length}
                onClick={download}
              >
                <Download size={16} />
              </button>
            </div>
            <div className="prep-top personal-equipment">
              {(['buy', 'enemy', 'gun'] as const).map((field, i) => {
                const label = ['Team buy', 'Enemy buy', 'Starting weapon'][i]
                return (
                  <select
                    key={field}
                    aria-label={'Profile ' + label.toLowerCase()}
                    value={equipment[field]}
                    onChange={(e) => {
                      filterEquipment({ ...equipment, [field]: e.target.value })
                      show(undefined)
                    }}
                  >
                    <option value="">{label} · Any</option>
                    {[...new Set(data.map((row) => row[field]))].sort().map((v) => (
                      <option key={v} value={v}>
                        {label} · {v}
                      </option>
                    ))}
                  </select>
                )
              })}
              <button className="btn" onClick={reset}>
                Reset sample
              </button>
            </div>
            <p>
              {matches.length} {matches.length === 1 ? 'demo' : 'demos'} · {rows.length}{' '}
              {rows.length === 1 ? 'round' : 'rounds'} · {totals.wins} {totals.wins === 1 ? 'win' : 'wins'} ·{' '}
              {pct(totals.wins, rows.length)} win rate {rows.length < 10 ? ' · Small sample' : ''}{' '}
              {id.startsWith('name:') ? ' · Matched by name' : ' · Matched by Steam ID'}
            </p>
            <div className="personal-kpis">
              {[
                ['Kills / deaths', totals.kills + ' / ' + totals.deaths],
                ['Kills per round', totals.kpr.toFixed(2)],
                ['ADR', totals.adr ?? '—'],
                ['KAST', pct(totals.kast, totals.kastRounds)],
                ['Headshots', pct(totals.headshots, totals.recordedHeadshots)],
                ['Opening duels', totals.openWins + ' / ' + (totals.openWins + totals.openLosses)],
              ].map(([label, v]) => (
                <div key={label}>
                  <small>{label}</small>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="prep-tabs">
          {titles.map((t) => (
            <button
              key={t}
              aria-pressed={tab === t && !detail}
              onClick={() => {
                setTab(t)
                show(undefined)
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="prep-scroll" key={detail?.title ?? tab}>
          {tab === 'OpenRating' ? (
            <Ratings
              key={game.id}
              game={game}
              round={round}
              replay={(n) => {
                void run((signal) =>
                  review(
                    {
                      title: 'OpenRating',
                      map: game.Map,
                      items: [segment({ game, n }, { time: 0, note: 'OpenRating · Round ' + (n + 1) })],
                    },
                    signal,
                  ),
                )
              }}
            />
          ) : detail ? (
            <>
              <h4>
                <button className="btn" onClick={() => show(undefined)}>
                  <ArrowLeft size={14} />
                  Back
                </button>
                {detail.title}
                <small>{detail.items.length} moments</small>
              </h4>
              {partition(detail.items, (h) => h.row.map).map(([m, items]) => (
                <section key={m}>
                  <h4>
                    {mapName(m)}
                    <button className="btn" onClick={() => watch(items)}>
                      Review all · {items.length}
                    </button>
                  </h4>
                  {items.map(({ row, time }, i) => (
                    <button className="prep-split" key={i} onClick={() => watch([items[i]])}>
                      <b>R{row.n + 1}</b>
                      <span>{names.get(row.demo)}</span>
                      {row.side} · {row.buy} vs {row.enemy}
                      <b>{row.won ? 'Won' : 'Lost'}</b>
                      {clock(time)}
                      <Play size={11} />
                    </button>
                  ))}
                </section>
              ))}
            </>
          ) : tab === 'Leaderboard' ? (
            <>
              <p>Local players ranked by kills per round. Select a name to open their report.</p>
              <table>
                <thead>
                  <tr>
                    {['Player', 'Rounds', 'K / D', 'KPR', 'ADR', 'KAST', 'Openings', 'Trades'].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rank.map(({ key, items, t }) => (
                    <tr key={key}>
                      <td>
                        <button onClick={() => selectPlayer(key)}>{items[0].name}</button>
                      </td>
                      <td>{items.length}</td>
                      <td>
                        {t.kills} / {t.deaths}
                      </td>
                      <td>{t.kpr.toFixed(2)}</td>
                      <td>{t.adr ?? '—'}</td>
                      <td>{pct(t.kast, t.kastRounds)}</td>
                      <td>
                        {t.openWins} / {t.openWins + t.openLosses}
                      </td>
                      <td>{t.tradeKills}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : !rows.length ? (
            <>
              <p>Player missing from this sample. Choose another player or analyze more demos.</p>
              <button className="btn" onClick={reset}>
                Clear filters
              </button>
            </>
          ) : tab === 'Highlights' ? (
            <>
              <div className="personal-grid">
                {coaching(rows).map((c) => (
                  <button key={c.title} disabled={!c.items.length} onClick={() => show(c)}>
                    <b>{c.items.length}</b>
                    <div>
                      {c.title}
                      <small>{c.description}</small>
                    </div>
                    <Play size={12} />
                  </button>
                ))}
              </div>
              <p>
                Data coverage · ADR {totals.damageRounds}/{rows.length} rounds · KAST {totals.kastRounds}/
                {rows.length} rounds · Headshots {totals.recordedHeadshots}/{totals.kills} kills
              </p>
            </>
          ) : tab === 'Map & buy' ? (
            <>
              {split(
                'Map and side',
                partition(rows, (r) => mapName(r.map) + ' · ' + r.side),
              )}
              {split(
                'Team vs opponent buys',
                partition(rows, (r) => r.buy + ' vs ' + r.enemy),
              )}
            </>
          ) : tab === 'Weapons' || tab === 'Opponents' ? (
            <>
              <section>
                <h4>
                  {tab === 'Weapons' ? 'Weapons used for kills and against you' : 'Head-to-head duels'}
                  <small>Kills / deaths</small>
                </h4>
                {partition(duels, (d) => (tab === 'Weapons' ? d.weapon : d.opponent)).map(([name, items]) => (
                  <button className="prep-split" key={name} onClick={() => show({ title: name, items })}>
                    <span>{name}</span>
                    <i>
                      <i style={{ width: pct(items.filter((d) => d.won).length, items.length) }} />
                    </i>
                    <b>
                      {items.filter((d) => d.won).length} / {items.filter((d) => !d.won).length}
                    </b>
                    <Play size={12} />
                  </button>
                ))}
                {!duels.length && <p>No enemy duels recorded.</p>}
              </section>
              {tab === 'Weapons' &&
                split(
                  'Starting primary weapon',
                  partition(rows, (r) => r.gun),
                )}
            </>
          ) : tab === 'Roles' ? (
            <>
              <p>
                Observed actions can overlap. These describe what happened during rounds and do not assign a
                permanent role.
              </p>
              {split(
                'Role situations',
                [
                  ['Opening duelist', rows.filter((r) => r.opening !== undefined)],
                  ['AWP at start', rows.filter((r) => r.gun.toUpperCase() === 'AWP')],
                  ['Trade fragger', rows.filter((r) => r.tradeKills)],
                  ['Last alive', rows.filter((r) => r.clutch)],
                  ['Support · 2+ throws', rows.filter((r) => r.utility.length >= 2)],
                ],
                (r, label) =>
                  label === 'Opening duelist'
                    ? r.opening!
                    : label === 'Trade fragger'
                      ? r.duels.find((d) => d.trade)!.time
                      : label === 'Last alive'
                        ? r.clutch!.time
                        : label.startsWith('Support')
                          ? r.utility[0].time
                          : 0,
              )}
              {split(
                'Positions around 12s',
                partition(rows, (r) => (r.position ? mapName(r.map) + ' · ' + r.position : '')),
                () => 12,
              )}
              {split(
                'Last alive',
                partition(rows, (r) => (r.clutch ? '1 vs ' + r.clutch.against : '')),
                (r) => r.clutch!.time,
              )}
            </>
          ) : (
            <>
              <h4>
                Round history <small>Newest file first · Select a round to replay</small>
              </h4>
              {matches.map(([key, items]) => (
                <section key={key}>
                  <button
                    className="prep-split"
                    onClick={() => show({ title: names.get(key) ?? key, items: items.map(start) })}
                  >
                    <span>{names.get(key) ?? items[0].teams}</span>
                    {mapName(items[0].map)} · {record(items).wins} / {items.length} won ·{' '}
                    {record(items).kills} K · {record(items).deaths} D<Play size={12} />
                  </button>
                  <div className="personal-rounds">
                    {items.map((row) => {
                      const outcome = row.won ? 'Win' : 'Loss'
                      const label =
                        'Round ' +
                        (row.n + 1) +
                        ' · ' +
                        row.side +
                        ' · ' +
                        outcome +
                        ' · ' +
                        row.kills +
                        ' kills · ' +
                        row.buy +
                        ' vs ' +
                        row.enemy
                      return (
                        <button
                          key={row.n}
                          title={label}
                          aria-label={label}
                          onClick={() => watch([start(row)])}
                        >
                          <small>R{row.n + 1}</small>
                          <strong>{row.won ? 'W' : 'L'}</strong>
                          <span>{row.kills}K</span>
                        </button>
                      )
                    })}
                  </div>
                </section>
              ))}
            </>
          )}
        </div>
      </fieldset>
    </div>
  )
}
