import { mapName, clock, type Library } from './model'
import { breakdown, pct, type Row } from './prepEngine'
import { pistolReport, pace, loadout } from './pistols'

export const pistolDefaults = { second: 12, exact: false, threshold: 20, player: '' }
type Props = {
  rows: Row[]
  rosterRows: Row[]
  past: Row[]
  lib: Library
  query: typeof pistolDefaults
  update: (q: typeof pistolDefaults) => void
  inspect: (title: string, items: Row[], time?: (r: Row) => number | undefined) => void
}
export function PistolReport({ rows, rosterRows, past, lib, query, update, inspect }: Props) {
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
            <option value="exact">Exact callouts</option>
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
          plant. Add demos of the same team to find repeats.
        </p>
      </section>
      {sets.map(({ title, items }) => {
        const { map, side } = items[0]
        const report = pistolReport(items, second, exact)
        const baseline = pistolReport(
          past.filter((r) => r.map === map && r.side === side),
          second,
          exact,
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
                    : 'Ranked by frequency among complete formations.'}{' '}
                  {count < 5 ? 'Small sample.' : ''}
                </p>
                <table>
                  <thead>
                    <tr>
                      <th>Setup at +{second}s</th>
                      <th>Share</th>
                      <th>Wins</th>
                      {baseline.names.size > 0 && <th>Comparison</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {report.groups.map((g) => {
                      const prev = baseline.groups.find((x) => x.title === g.title)?.items.length ?? 0
                      return (
                        <tr key={g.title}>
                          <td>
                            <button onClick={() => review(g.title + ' +' + second + 's', g.items, at)}>
                              ▶ {g.title}
                            </button>
                          </td>
                          <td>
                            {g.items.length}/{count} · {pct(g.items.length, count)}
                          </td>
                          <td>
                            {g.wins}/{g.items.length}
                          </td>
                          {baseline.names.size > 0 && (
                            <td>
                              {prev}/{baseline.names.size}
                            </td>
                          )}
                        </tr>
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
                    {r.win ? 'W' : 'L'} · R{r.n + 1} · {name ?? 'Incomplete'} {repeat ? ' · Repeat' : ''} ·{' '}
                    {files.get(r.id)?.name ?? r.teams}
                  </summary>
                  <p>{report.spots.get(r)?.join(' / ')}</p>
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
