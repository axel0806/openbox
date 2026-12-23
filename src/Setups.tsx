import { mapName } from './model'
import { formation } from './setupEngine'
import { finishes, pct, type Row } from './prepEngine'

export const opening = { second: 12, zones: ['B Site'], intact: true, map: '', side: 'CT' }
type Props = {
  rows: Row[]
  past: Row[]
  query: typeof opening
  update: (q: typeof opening) => void
  inspect: (title: string, items: Row[], time: (r: Row) => number) => void
}
export function Setups({ rows, past, query, update, inspect }: Props) {
  const { second, zones, intact } = query
  const maps = [...new Set(rows.map((r) => r.map))]
  const map = maps.includes(query.map) ? query.map : maps[0]
  const sides = [...new Set(rows.filter((r) => r.map === map).map((r) => r.side))]
  const side = sides.find((s) => s === query.side) ?? sides[0]
  const filter = (r: Row) => r.map === map && r.side === side
  const sample = rows.filter(filter)
  const places = [
    ...new Set(
      sample.flatMap((r) =>
        r.players.flatMap((p) => p.visits.filter((v) => v.from <= 45.5).map((v) => v.place)),
      ),
    ),
  ].sort()
  const main = formation(sample, second, zones, intact)
  const comparison = formation(past.filter(filter), second, zones, intact)
  const count = main.eligible.length
  const clock = 115 - second
  const label =
    side +
    ' · ' +
    zones.join(' / ') +
    ' · ' +
    Math.floor(clock / 60) +
    ':' +
    String(clock % 60).padStart(2, '0')
  const review = (title: string, items: Row[]) =>
    inspect(label + ' · ' + title, items, (r) => r.snapshots[second].time)
  const change = (patch: Partial<typeof opening>) => update({ ...query, ...patch })
  const { stacked, other: others } = main
  const hasArea = zones.some((z) => places.includes(z))
  return (
    <>
      <section className="scout">
        <div className="scout-row">
          <strong>Opening setup</strong>
          <select
            aria-label="Setup map"
            value={map}
            onChange={(e) => change({ map: e.target.value, zones: ['B Site'] })}
          >
            {maps.map((m) => (
              <option key={m} value={m}>
                {mapName(m)}
              </option>
            ))}
          </select>
          <select aria-label="Setup side" value={side} onChange={(e) => change({ side: e.target.value })}>
            {sides.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label>
            <input type="checkbox" checked={intact} onChange={(e) => change({ intact: e.target.checked })} />{' '}
            All five alive
          </label>
        </div>
        <div className="scout-row">
          <input
            aria-label="Setup seconds after freeze"
            type="range"
            min={0}
            max={45}
            value={second}
            onChange={(e) => change({ second: +e.target.value })}
          />
          <b>
            {label.split(' · ').at(-1)} · +{second}s
          </b>
        </div>
        <p>Combine callouts into one area. Each player counts once at the selected time.</p>
        <div className="scout-row">
          {zones.map((z) => (
            <button key={z} onClick={() => change({ zones: zones.filter((v) => v !== z) })}>
              {z} ×
            </button>
          ))}
          <select
            aria-label="Add setup callout"
            value=""
            onChange={(e) => change({ zones: [...zones, e.target.value] })}
          >
            <option value="" disabled>
              Add callout…
            </option>
            {places
              .filter((p) => !zones.includes(p))
              .map((p) => (
                <option key={p}>{p}</option>
              ))}
          </select>
        </div>
        {hasArea && (
          <>
            <p>Rounds with 3+ players together · Select a time after freeze</p>
            <div className="setup-timing">
              {Array.from({ length: 10 }, (_, i) => {
                const s = i * 5
                const { eligible, stacked } = formation(sample, s, zones, intact)
                const rate = pct(stacked.length, eligible.length)
                const hint = '+' + s + 's · ' + stacked.length + ' / ' + eligible.length + ' rounds'
                return (
                  <button
                    key={s}
                    title={hint}
                    aria-label={hint}
                    aria-pressed={s === second}
                    onClick={() => change({ second: s })}
                  >
                    <span>{rate}</span>
                    <i>
                      <i style={{ height: eligible.length ? rate : '0%' }} />
                    </i>
                    <span>+{s}s</span>
                  </button>
                )
              })}
            </div>
          </>
        )}
      </section>
      {!hasArea ? (
        <p>Choose an observed callout on this map.</p>
      ) : !count ? (
        <p>No usable frames. Try an earlier time or relax the alive filter.</p>
      ) : (
        <>
          <section className="scout">
            <h4>
              Three or more together{' '}
              <small>
                {stacked.length} / {count} · {pct(stacked.length, count)}
              </small>
            </h4>
            {comparison.eligible.length > 0 && (
              <p>
                Comparison group · {comparison.stacked.length} / {comparison.eligible.length} (
                {pct(comparison.stacked.length, comparison.eligible.length)})
              </p>
            )}
            <div className="scout-row">
              <button disabled={!stacked.length} onClick={() => review('3+ players', stacked)}>
                Review 3+ · {stacked.length}
              </button>
              <button disabled={!others.length} onClick={() => review('0–2 players', others)}>
                Review 0–2 · {others.length}
              </button>
            </div>
            <p>
              {count} of {sample.length} rounds eligible · Pre-plant only · Requires complete positions
              {count < 10 ? ' · Small sample' : ''}
            </p>
            <table>
              <thead>
                <tr>
                  <th>Players in area</th>
                  <th>Rounds</th>
                  <th>Frequency</th>
                  <th>Wins</th>
                </tr>
              </thead>
              <tbody>
                {[...main.groups]
                  .sort(([a], [b]) => b - a)
                  .map(([n, items]) => (
                    <tr key={n}>
                      <td>
                        <button onClick={() => review(n + ' in area', items)}>▶ {n} in area</button>
                      </td>
                      <td>{items.length}</td>
                      <td>{pct(items.length, count)}</td>
                      <td>
                        {items.filter((r) => r.win).length} / {items.length}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <h4>Where the bomb gets planted</h4>
            <table>
              <thead>
                <tr>
                  <th>Setup</th>
                  <th>A</th>
                  <th>B</th>
                  <th>Unconfirmed</th>
                </tr>
              </thead>
              <tbody>
                {[stacked, others].map((items, i) => {
                  const name = i ? '0–2 players' : '3+ players'
                  return (
                    <tr key={name}>
                      <td>{name}</td>
                      {finishes(items).map((matches, index) => {
                        const site = ['A', 'B', ''][index]
                        return (
                          <td key={site}>
                            {matches.length ? (
                              <button
                                onClick={() =>
                                  review(name + ' · ' + (site ? 'Plant ' + site : 'Unconfirmed'), matches)
                                }
                              >
                                {matches.length} / {items.length}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {main.lineups.length > 0 && (
              <>
                <h4>Players in the area</h4>
                {main.lineups.map(([names, items]) => (
                  <button className="prep-split" key={names} onClick={() => review(names, items)}>
                    <span>{names}</span>
                    <i>
                      <i style={{ width: pct(items.length, count) }} />
                    </i>
                    <b>
                      {items.length} / {count}
                    </b>
                    ▶
                  </button>
                ))}
              </>
            )}
          </section>
        </>
      )}
    </>
  )
}
