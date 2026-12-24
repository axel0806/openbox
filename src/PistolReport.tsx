import { Fragment } from 'react'
import { radarFloor, radarPoint } from './landmarks'
import { mapName, clock, read, save, type Library } from './model'
import { breakdown, pct, type Row } from './prepEngine'
import { pistolReport, pace, loadout, failureGroups, opposition, type SpotName } from './pistols'

export const pistolDefaults = { second: 12, exact: true, threshold: 20, player: '', sort: 'frequency' }
export function savedSpots() {
  return read<SpotName[]>('pistolSpots', [])
}
function PositionMap({ row, second }: { row: Row; second: number }) {
  const points = row.snapshots[second]?.coords?.map((p) => radarPoint(row.map, p)) ?? []
  if (row.map === 'rush_001') return null
  const missing = points.flatMap((p, i) => (p ? [] : [row.players[i].name]))
  const axis = Array.from({ length: 20 }, (_, i) => i)
  return (
    <div className="scout-row">
      {missing.length > 0 && <small>Outside radar bounds · {missing.join(', ')}</small>}
      {[...new Set(points.flatMap((p) => (p ? [p.floor] : [])))].map((floor) => (
        <svg
          key={floor}
          role="img"
          aria-label={'Pistol positions ' + floor}
          viewBox="-20 -20 422 440"
          style={{ width: 350, maxWidth: '100%', margin: 'auto' }}
        >
          <image
            href={'./radars/' + row.map + (floor === 'lower' ? '_lower' : '') + '.png'}
            width="400"
            height="400"
          />
          {axis.map((i) => (
            <g key={i} fontSize={11} fill="currentColor" textAnchor="middle">
              <path d={'M0 ' + i * 20 + 'h400 M' + i * 20 + ' 0v400'} stroke="currentColor" opacity=".14" />
              <text x={10 + i * 20} y="-5">
                {String.fromCharCode(65 + i)}
              </text>
              <text x="-10" y={14 + i * 20}>
                {i + 1}
              </text>
            </g>
          ))}
          <text x="200" y="415" fill="currentColor" textAnchor="middle">
            {floor}
          </text>
          {points.map(
            (p, i) =>
              p?.floor === floor && (
                <g key={i} transform={'translate(' + p.x + ' ' + p.y + ')'}>
                  <title>{row.players[i].name}</title>
                  <circle r="8" fill={row.side === 'CT' ? '#86c6ff' : '#ffce87'} stroke="#101214" />
                  <text y="4" fontSize="11" fontWeight="bold" textAnchor="middle" fill="#101214">
                    {i + 1}
                  </text>
                </g>
              ),
          )}
        </svg>
      ))}
    </div>
  )
}
type Props = {
  rows: Row[]
  rosterRows: Row[]
  custom: SpotName[]
  rename: (spots: SpotName[]) => void
  past: Row[]
  lib: Library
  query: typeof pistolDefaults
  update: (q: typeof pistolDefaults) => void
  inspect: (title: string, items: Row[], time?: (r: Row) => number | undefined) => void
}
export function PistolReport({ rows, rosterRows, past, lib, query, update, inspect, custom, rename }: Props) {
  function store(next: SpotName[]) {
    save('pistolSpots', next)
    window.dispatchEvent(new Event('openbox:spots'))
    rename(next)
  }
  const files = new Map(lib.demos.map((d) => [d.id, d]))
  const { second, exact, threshold } = query
  const change = (patch: Partial<typeof query>) => update({ ...query, ...patch })
  const roster = new Map(rosterRows.flatMap((r) => r.players.map((p) => [p.id, p.name] as const)))
  const player = roster.has(query.player) ? query.player : ''
  const sets = breakdown(rows, (r) => mapName(r.map) + ' · ' + r.side)
  const modified = (r: Row) => files.get(r.id)?.mtimeMs ?? 0
  return (
    <>
      <section className="scout">
        <div className="scout-row">
          <strong>Pistol openings</strong>
          <select
            aria-label="Pistol grouping"
            value={exact ? 'exact' : 'area'}
            onChange={(e) => change({ exact: e.target.value === 'exact' })}
          >
            <option value="area">Group nearby callouts</option>
            <option value="exact">Detailed positions</option>
          </select>
          <select
            aria-label="Sort pistol setups"
            value={query.sort}
            onChange={(e) => change({ sort: e.target.value })}
          >
            <option value="frequency">Most common</option>
            <option value="positions">By position</option>
            <option value="losses">Most losses</option>
            <option value="rate">Highest win rate</option>
          </select>
          <select
            aria-label="Require pistol player"
            value={player}
            onChange={(e) => change({ player: e.target.value })}
          >
            <option value="">All lineups</option>
            {[...roster].map(([id, name]) => (
              <option key={id} value={id}>
                With {name}
              </option>
            ))}
          </select>
        </div>
        <div className="scout-row">
          <label htmlFor="pistol-second">
            Formation at {clock(115 - second)} · +{second}s
          </label>
          <input
            id="pistol-second"
            type="range"
            min="1"
            max="45"
            value={second}
            onChange={(e) => change({ second: +e.target.value })}
          />
          <select
            aria-label="Early pistol cutoff"
            value={threshold}
            onChange={(e) => change({ threshold: +e.target.value })}
          >
            {[10, 15, 20, 25, 30, 45].map((n) => (
              <option key={n} value={n}>
                Early ≤ {n}s
              </option>
            ))}
          </select>
        </div>
        <p>
          Rounds 1 and 13 by score. Formations require five living teammates with known positions before the
          plant. Upper and lower floors count separately. Add demos of the same team to find repeats.
        </p>
        {exact && (
          <p>
            Positions combine recorded callouts with approximate radar landmarks. Round history includes grid
            references (A–T from left, 1–20 from top). Boosted means standing on a teammate in a newly parsed
            demo. Name a spot in Round history to group nearby positions across demos.
          </p>
        )}
        {custom.length > 0 && (
          <details>
            <summary>Saved position names · {custom.length}</summary>
            {custom.map((s, i) => (
              <div className="scout-row" key={i}>
                <span>
                  {[mapName(s.map), radarFloor(s.map, s), s.name].filter(Boolean).join(' · ')} ({s.X}, {s.Y}, Z {s.Z})
                </span>
                <button onClick={() => store(custom.filter((x) => x !== s))}>Remove name</button>
              </div>
            ))}
          </details>
        )}
      </section>
      {sets.map(({ title, items }) => {
        const { map, side } = items[0]
        const report = pistolReport(items, second, exact, custom)
        const ranked = [...report.groups].sort((a, b) => {
          if (query.sort === 'positions')
            return a.title.replace(/\d+ /g, '').localeCompare(b.title.replace(/\d+ /g, ''))
          if (query.sort === 'losses') return b.items.length - b.wins - (a.items.length - a.wins)
          if (query.sort === 'rate') return b.wins / b.items.length - a.wins / a.items.length
          return 0
        })
        const baseline = pistolReport(
          past.filter((r) => r.map === map && r.side === side),
          second,
          exact,
          custom,
        )
        const count = report.names.size
        const at = (r: Row) => r.snapshots[second]?.time
        const review = (name: string, rs: Row[], time?: (r: Row) => number | undefined) =>
          inspect(title + ' · Pistol · ' + name, rs, time)
        const timeline = [...items].sort((a, b) => modified(b) - modified(a) || b.n - a.n)
        const profile = breakdown(items, loadout)
        const times: [string, Row[], (r: Row) => number | undefined][] = [
          ['First damage', items.filter((r) => r.hasContacts), (r) => r.firstDamage],
          ['Opening kill', items, (r) => r.openingTime],
          ['Team utility', items, (r) => r.firstThrow?.Time],
        ]
        return (
          <section className="scout pistol-report" key={title}>
            <h4>
              {title}
              <small>
                {items.length} pistols · {count} complete
              </small>
            </h4>
            <div className="scout-row">
              <button onClick={() => review('All', timeline)}>Review all pistols</button>
              {report.missing.length > 0 && (
                <button onClick={() => review('Incomplete formation', report.missing)}>
                  Excluded from ranking · {report.missing.length}
                </button>
              )}
            </div>
            {count === 0 ? (
              <p>Try an earlier time to capture all five players.</p>
            ) : (
              <>
                <p>
                  {report.groups[0].items.length === 1
                    ? 'No repeated setup at this time.'
                    : 'Share of complete formations.'}{' '}
                  {count < 5 ? 'Small sample.' : ''}
                </p>
                <table>
                  <thead>
                    <tr>
                      <th>Setup at +{second}s</th>
                      <th>Share</th>
                      <th>Win rate</th>
                      {baseline.names.size > 0 && <th>Comparison</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((g) => {
                      const prev = baseline.groups.find((x) => x.title === g.title)?.items.length ?? 0
                      const opponents = breakdown(g.items, (r) => r.opponent)
                      const lost = g.items.filter((r) => !r.win)
                      const cases = failureGroups(g.items)
                      const matchups = breakdown(g.items, (r) => opposition(r, second, exact, custom))
                      return (
                        <Fragment key={g.title}>
                          <tr>
                            <td>
                              <button onClick={() => review(g.title + ' +' + second + 's', g.items, at)}>
                                ▶ {g.title}
                              </button>
                            </td>
                            <td>
                              {g.items.length}/{count} · {pct(g.items.length, count)}
                            </td>
                            <td>
                              {pct(g.wins, g.items.length)} · {g.wins}/{g.items.length}
                            </td>
                            {baseline.names.size > 0 && (
                              <td>
                                {prev}/{baseline.names.size}
                              </td>
                            )}
                          </tr>
                          <tr className="pistol-breakdown">
                            <td colSpan={baseline.names.size ? 4 : 3}>
                              <details>
                                <summary>
                                  vs{' '}
                                  {opponents
                                    .slice(0, 2)
                                    .map((o) => o.title)
                                    .join(' / ')}
                                  {opponents.length > 2 ? ' +' + (opponents.length - 2) : ''} · {lost.length}{' '}
                                  {lost.length === 1 ? 'loss' : 'losses'}
                                </summary>
                                {opponents.map((o) => (
                                  <button
                                    key={o.title}
                                    onClick={() => review(g.title + ' vs ' + o.title, o.items, at)}
                                  >
                                    <span>▶ vs {o.title}</span>
                                    <b>
                                      {pct(o.wins, o.items.length)} won · {o.wins}/{o.items.length}
                                    </b>
                                  </button>
                                ))}
                                {matchups.length > 0 && (
                                  <>
                                    <h4>
                                      Facing at +{second}s <small>Your win rate</small>
                                    </h4>
                                    {matchups.map((m) => (
                                      <button
                                        key={m.title}
                                        onClick={() => review(g.title + ' facing ' + m.title, m.items, at)}
                                      >
                                        <span>▶ {m.title}</span>
                                        <b>
                                          {pct(m.wins, m.items.length)} won · {m.wins}/{m.items.length}
                                        </b>
                                      </button>
                                    ))}
                                  </>
                                )}
                                {!!lost.length && (
                                  <>
                                    <h4>
                                      Loss situations <small>Losses / rounds in each situation</small>
                                    </h4>
                                    {cases.map((c) => (
                                      <button
                                        key={c.label}
                                        onClick={() =>
                                          review(g.title + ' · Loss · ' + c.label, c.losses, (r) =>
                                            c.label.endsWith('plant')
                                              ? (r.plantTime ?? at(r))
                                              : c.label.startsWith('Damage')
                                                ? r.firstDamage
                                                : r.openingTime,
                                          )
                                        }
                                      >
                                        <span>▶ {c.label}</span>
                                        <b>
                                          {pct(c.losses.length, c.sample.length)} lost · {c.losses.length}/
                                          {c.sample.length}
                                        </b>
                                      </button>
                                    ))}
                                    <p>Situations can overlap. Select a row to replay its losses.</p>
                                    <button onClick={() => review(g.title + ' · Losses', lost, at)}>
                                      ▶ Review all losses
                                    </button>
                                    {lost.map((r) => (
                                      <button
                                        key={r.id + ':' + r.n}
                                        onClick={() =>
                                          review(
                                            g.title + ' vs ' + r.opponent,
                                            [r],
                                            (x) => x.openingTime ?? at(x),
                                          )
                                        }
                                      >
                                        <span>
                                          R{r.n + 1} vs {r.opponent} ·{' '}
                                          {r.duel
                                            ? r.duel.killer +
                                              ' → ' +
                                              r.duel.victim +
                                              ' (' +
                                              r.duel.weapon +
                                              ')'
                                            : 'No recorded opening kill'}{' '}
                                          ·{' '}
                                          {r.site === 'A' || r.site === 'B'
                                            ? r.site + ' plant'
                                            : 'No confirmed plant'}
                                          <br />
                                          Facing {opposition(r, second, exact, custom) || 'unknown formation'}
                                        </span>
                                      </button>
                                    ))}
                                  </>
                                )}
                              </details>
                            </td>
                          </tr>
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
                {report.mapped.size > 0 && (
                  <details>
                    <summary>How callouts were grouped</summary>
                    <p>
                      {[...report.mapped].map(([p, v]) => p + ' → ' + v).join(' · ')}. Other locations keep
                      their names. Areas describe positions, not intended destinations.
                    </p>
                  </details>
                )}
              </>
            )}
            <h4>
              Opening pace <small>First {threshold} seconds</small>
            </h4>
            <table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Early</th>
                  <th>Later</th>
                  <th>None</th>
                </tr>
              </thead>
              <tbody>
                {times.map(([name, rs, time]) => (
                  <tr key={name}>
                    <td>{name}</td>
                    {rs.length === 0 ? (
                      <td colSpan={3}>Unavailable</td>
                    ) : (
                      pace(rs, time, threshold).map((bucket, i) => {
                        const target = name + ' · ' + ['Early', 'Later', 'None'][i]
                        return (
                          <td key={i}>
                            {bucket.length ? (
                              <button aria-label={target} onClick={() => review(target, bucket, time)}>
                                {bucket.length}/{rs.length}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                        )
                      })
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Damage and kills include either side. Utility tracks the selected team’s first throw. Only
              rounds with damage tracking enter the first row.
            </p>
            <details>
              <summary>Starting armor, kits and utility · {profile.length} combinations</summary>
              {profile.length === 0 && <p>No complete starting inventories.</p>}
              {profile.map((g) => (
                <button key={g.title} className="prep-split" onClick={() => review(g.title, g.items)}>
                  <span>{g.title}</span>
                  <b>
                    {g.items.length} / {items.length}
                  </b>
                  ▶
                </button>
              ))}
            </details>
            <h4>
              Round history <small>Newest file first</small>
            </h4>
            {timeline.map((r, i) => {
              const name = report.names.get(r)
              const older = timeline[i + 1]
              const repeat =
                older && modified(r) > modified(older) && name && name === report.names.get(older)
              return (
                <details key={r.id + ':' + r.n}>
                  <summary>
                    {r.win ? 'W' : 'L'} · R{r.n + 1} · {name ?? 'Incomplete'} {repeat ? ' · Repeat' : ''} · vs{' '}
                    {r.opponent} · {files.get(r.id)?.name ?? r.teams}
                  </summary>
                  {name && <PositionMap row={r} second={second} />}
                  {report.spots.get(r)?.map((label, j) => {
                    const spot = r.snapshots[second].coords?.[j]
                    return (
                      <form
                        className="scout-row"
                        key={j}
                        onSubmit={(e) => {
                          e.preventDefault()
                          const name = String(new FormData(e.currentTarget).get('position') ?? '').trim()
                          if (!spot || !name) return
                          store([
                            ...custom.filter(
                              (s) => !(s.map === map && s.X === spot.X && s.Y === spot.Y && s.Z === spot.Z),
                            ),
                            { map, X: spot.X, Y: spot.Y, Z: spot.Z, name },
                          ])
                          e.currentTarget.reset()
                        }}
                      >
                        <span>
                          {j + 1}. {label}
                        </span>
                        {spot && exact && (
                          <>
                            <input
                              aria-label={'Name spot for ' + r.players[j].name}
                              name="position"
                              placeholder="Custom position"
                              maxLength={36}
                              required
                            />
                            <button type="submit">Save name</button>
                          </>
                        )}
                      </form>
                    )
                  })}
                  {r.pistol?.gear.map(
                    (g, j) =>
                      g && (
                        <p key={j}>
                          <b>{g.name}</b> ·{' '}
                          {[g.gun || 'Gun unknown', g.armor ? 'Armor' : '', g.kit ? 'Kit' : '', ...g.utility]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      ),
                  )}
                  <div className="scout-row">
                    <button onClick={() => review('Round ' + (r.n + 1), [r])}>Round start</button>
                    {name && <button onClick={() => review(name, [r], at)}>At setup</button>}
                    {r.firstThrow && (
                      <button onClick={() => review('First throw', [r], (x) => x.firstThrow?.Time)}>
                        {r.firstThrow.Player} · {r.firstThrow.Weapon} +{Math.round(r.firstThrow.Time)}s
                      </button>
                    )}
                  </div>
                </details>
              )
            })}
          </section>
        )
      })}
    </>
  )
}
