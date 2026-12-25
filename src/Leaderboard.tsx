import { useEffect } from 'react'
import { mapName } from './model'
import { partition, type PersonalRow } from './personalEngine'
import { leaderboard, line, positionKey, type Metric } from './rankEngine'

export const defaults = { position: '', minimum: '1', metric: 'KPR' as Metric, ascending: false, compare: '' }
type Options = typeof defaults
type Line = ReturnType<typeof line>
function cells({ values, t, swingCount, decided }: Line, against?: Line) {
  return (Object.keys(values) as Metric[]).map((k) => {
    const v = values[k]
    const count =
      k === 'Win %'
        ? decided
        : k === 'Swing'
          ? swingCount
          : k === 'ADR'
            ? t.damageRounds
            : k === 'KAST'
              ? t.kastRounds
              : k === 'Openings'
                ? t.openWins + t.openLosses
                : undefined
    const hint =
      k === 'K / D'
        ? t.kills + ' kills / ' + t.deaths + ' deaths'
        : k === 'Openings'
          ? t.openWins + ' won of ' + count + ' opening duels'
          : count !== undefined
            ? count + ' recorded rounds'
            : undefined
    return (
      <td
        key={k}
        title={hint}
        className={against && leads(k, v, against.values[k]) ? 'rank-lead' : undefined}
      >
        {v === null
          ? '—'
          : v === Infinity
            ? '∞'
            : ['KAST', 'Openings', 'Win %'].includes(k)
              ? Math.round(v * 100) + '%'
              : v.toFixed(['Rounds', 'ADR'].includes(k) ? 0 : 2)}
        {count !== undefined && count > 0 && count < values.Rounds && k !== 'Openings' ? '*' : ''}
      </td>
    )
  })
}
function leads(k: Metric, a: number | null, b: number | null) {
  if (a === null || b === null || k === 'Rounds') return false
  const scale = k === 'ADR' ? 1 : 100
  const diff = Math.round(a * scale) - Math.round(b * scale)
  return k === 'DPR' ? diff < 0 : diff > 0
}

export function Leaderboard({
  sample,
  id,
  options,
  set,
  select,
  review,
}: {
  sample: PersonalRow[]
  id: string
  options: Options
  set: (o: Options) => void
  select: (id: string) => void
  review: (rows: PersonalRow[]) => void
}) {
  const { position, minimum, metric, ascending, compare } = options
  const positions = partition(sample, positionKey)
  const ranked = leaderboard(sample, position, Math.max(1, Number(minimum) || 1), metric, ascending)
  const me = ranked.find((r) => r.id === id)
  const other = ranked.find((r) => r.id === compare && r.id !== id)
  const missingPosition = !!position && !positions.some(([key]) => key === position)
  const selected = sample.filter((r) => r.id === id)
  const qualifying = position ? selected.filter((r) => positionKey(r) === position) : selected
  const missingComparison = !!compare && !other
  useEffect(() => {
    if (missingPosition) set({ ...options, position: '' })
    else if (missingComparison) set({ ...options, compare: '' })
  }, [missingPosition, missingComparison, options, set])
  const peers = ranked.filter((r) => r.id !== id).flatMap((r) => r.items)
  const reference = other ?? (peers.length ? line(peers) : null)
  return (
    <>
      <div className="prep-top rank-controls">
        <select
          aria-label="Opening position"
          value={position}
          onChange={(e) => set({ ...options, position: e.target.value })}
        >
          <option value="">All positions</option>
          {position && !positions.some(([key]) => key === position) && (
            <option value={position}>Position outside sample</option>
          )}
          {positions.map(([key, rows]) => (
            <option key={key} value={key}>
              {mapName(rows[0].map)} · {rows[0].side} · {rows[0].position} ({rows.length} player-rounds)
            </option>
          ))}
        </select>
        <label>
          Min rounds{' '}
          <input
            type="number"
            min="1"
            step="1"
            value={minimum}
            onChange={(e) => set({ ...options, minimum: e.target.value })}
          />
        </label>
        <select
          aria-label="Compare player with"
          disabled={!me}
          value={other?.id ?? ''}
          onChange={(e) => set({ ...options, compare: e.target.value })}
        >
          <option value="">Compare with local field</option>
          {ranked
            .filter((r) => r.id !== id)
            .map((r) => (
              <option key={r.id} value={r.id}>
                vs {r.items[0].name} · {r.items.length} rounds
              </option>
            ))}
        </select>
      </div>
      <p>
        {ranked.length} local players · Positions use living players around 12s. Select a column to sort or a
        name to open a report.
      </p>
      {!me && ranked.length > 0 && (
        <p>
          {!selected.length
            ? 'No rounds for this player in the current sample.'
            : !qualifying.length
              ? 'Player not observed here at 12s.'
              : qualifying.length + ' qualifying rounds, below the minimum.'}{' '}
          Choose a ranked player for comparison.
        </p>
      )}
      {!ranked.length ? (
        <button className="btn" onClick={() => set(defaults)}>
          No eligible players · Clear ranking filters
        </button>
      ) : (
        <div className="rank-table">
          <table>
            <thead>
              <tr>
                <th>Player</th>
                {(Object.keys(ranked[0].values) as Metric[]).map((k) => (
                  <th key={k} aria-sort={metric === k ? (ascending ? 'ascending' : 'descending') : 'none'}>
                    <button
                      onClick={() =>
                        set({ ...options, metric: k, ascending: k === metric ? !ascending : k === 'DPR' })
                      }
                    >
                      {k}
                      {k === metric ? (ascending ? ' ↑' : ' ↓') : ''}
                    </button>
                  </th>
                ))}
                <th>Film</th>
              </tr>
            </thead>
            {me && reference && (
              <tbody className="rank-summary">
                <tr>
                  <td>{me.items[0].name}</td>
                  {cells(me, reference)}
                  <td />
                </tr>
                <tr>
                  <td>{other?.items[0].name ?? 'Local field'}</td>
                  {cells(reference, me)}
                  <td />
                </tr>
              </tbody>
            )}
            <tbody>
              {ranked.map((row) => (
                <tr key={row.id} className={row === me || row === other ? 'rank-picked' : ''}>
                  <td>
                    <button onClick={() => select(row.id)}>{row.items[0].name}</button>
                  </td>
                  {cells(row)}
                  <td>
                    <button
                      aria-label={'Review rounds for ' + row.items[0].name}
                      onClick={() => review(row.items)}
                    >
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p>
        Local field pools qualifying rounds from other players. Trades/R counts trade kills per round.
        Openings shows duel win rate. Swing is mean OpenRating swing in percentage points. * Partial coverage.
        — No data.
      </p>
    </>
  )
}
