import { useState } from 'react'
import { mapName, read, save } from './model'
import { draft, preferences, validSeries, type Series } from './setupEngine'
import maps from './maps.json'

const choices = Object.keys(maps).filter((m) => m.startsWith('de_') && !m.endsWith('_night'))
const pool = ['de_ancient', 'de_anubis', 'de_dust2', 'de_inferno', 'de_mirage', 'de_nuke', 'de_overpass']
type RecordEntry = { series: Series; date: string; id: string }
const dateToday = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export function Veto({ teams }: { teams: string[] }) {
  const [series, set] = useState<Series>(() => {
    const initial: Series = {
      teams: [teams[0] || 'Team A', teams[1] || 'Team B'],
      pool,
      format: 'BO3',
      moves: [],
    }
    const cached = read('vetoDraft', initial)
    return validSeries(cached, choices) ? cached : initial
  })
  const [records, list] = useState(() =>
    read<RecordEntry[]>('vetoRecords', []).filter((r) => validSeries(r.series, choices)),
  )
  const [date, when] = useState(dateToday)
  const [remove, confirm] = useState('')
  const [error, warn] = useState('')
  function update(patch: Partial<Series>) {
    const value = { ...series, ...patch }
    set(value)
    try {
      save('vetoDraft', value)
      warn('')
    } catch {
      warn('Draft could not be saved to this browser.')
    }
  }
  function store(next: RecordEntry[]) {
    try {
      save('vetoRecords', next)
      list(next)
      confirm('')
      warn('')
      return true
    } catch {
      warn('History could not be saved. Check browser storage.')
      return false
    }
  }
  const { next, actions, played } = draft(series)
  const history = records.map((r) => r.series)
  const [a, b] = series.teams.map((t) => t.trim())
  const valid = a && b && a.toLowerCase() !== b.toLowerCase()
  const started = actions.length > 0
  return (
    <div className="scout">
      <section>
        <div className="scout-row">
          {series.teams.map((team, i) => (
            <input
              key={i}
              aria-label={i ? 'Second team' : 'First team'}
              maxLength={70}
              value={team}
              disabled={started}
              onChange={(e) => update({ teams: i ? [a, e.target.value] : [e.target.value, b] })}
            />
          ))}
          <button disabled={started} onClick={() => update({ teams: [b, a] })}>
            Swap order
          </button>
          <select
            aria-label="Series format"
            disabled={started}
            value={series.format}
            onChange={(e) => update({ format: e.target.value as Series['format'] })}
          >
            <option>BO1</option>
            <option>BO3</option>
            <option>BO5</option>
          </select>
        </div>
        {!valid && <p>Enter two different team names.</p>}
        <details>
          <summary>Edit seven-map pool</summary>
          <div className="scout-row">
            {series.pool.map((m, i) => (
              <select
                key={i}
                disabled={started}
                aria-label={'Map slot ' + (i + 1)}
                value={m}
                onChange={(e) => update({ pool: series.pool.map((v, j) => (j === i ? e.target.value : v)) })}
              >
                {choices
                  .filter((v) => v === m || !series.pool.includes(v))
                  .map((v) => (
                    <option key={v} value={v}>
                      {mapName(v)}
                    </option>
                  ))}
              </select>
            ))}
          </div>
        </details>
        <div className="scout-row">
          <strong>
            {next ? next.team + ' · ' + next.action + ' ' + (actions.length + 1) + '/6' : 'Series ready'}
          </strong>
          <button disabled={!started} onClick={() => update({ moves: series.moves.slice(0, -1) })}>
            Undo step
          </button>
          <button disabled={!started} onClick={() => update({ moves: [] })}>
            Reset draft
          </button>
        </div>
        <p>
          Alternating turns. Counts show first bans and picks in recorded {series.format} series where the map
          was in the pool.
        </p>
        <table>
          <thead>
            <tr>
              <th>Map</th>
              {series.teams.map((t, i) => (
                <th key={i}>{t}</th>
              ))}
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {series.pool.map((m) => {
              const index = series.moves.indexOf(m)
              return (
                <tr key={m}>
                  <td>{mapName(m)}</td>
                  {series.teams.map((team, i) => {
                    const p = preferences(history, team, m, series.format)
                    return (
                      <td key={i}>
                        {p.samples ? p.bans + ' bans · ' + p.picks + ' picks / ' + p.samples : '—'}
                      </td>
                    )
                  })}
                  <td>
                    {index >= 0 ? (
                      index + 1 + '. ' + actions[index].team + ' · ' + actions[index].action
                    ) : next ? (
                      <button
                        disabled={!valid}
                        aria-label={next.action + ' ' + mapName(m)}
                        onClick={() => update({ moves: [...series.moves, m] })}
                      >
                        {next.action}
                      </button>
                    ) : (
                      'Decider'
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {played.length > 0 && <h4>{played.map((m, i) => i + 1 + '. ' + mapName(m)).join(' → ')}</h4>}
        {!next && (
          <>
            <p>Practice drafts stay out of team history. Only record a veto that actually happened.</p>
            <div className="scout-row">
              <input
                type="date"
                aria-label="Series date"
                value={date}
                max={dateToday()}
                onChange={(e) => when(e.target.value)}
              />
              <button
                disabled={!date || date > dateToday() || !valid}
                onClick={() => {
                  if (store([{ series, date, id: crypto.randomUUID() }, ...records])) update({ moves: [] })
                }}
              >
                Record actual veto
              </button>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      <section>
        <h4>Recorded vetoes · {records.length}</h4>
        <p>Saved on this device. Demos alone do not reveal picks and bans.</p>
        {records.map((r) => (
          <div key={r.id} className="scout-row">
            <details>
              <summary>
                {r.date} · {r.series.teams.join(' vs ')} · {r.series.format}
              </summary>
              {draft(r.series).actions.map((act) => (
                <p key={act.map}>
                  {act.team} · {act.action} · {mapName(act.map)}
                </p>
              ))}
              <b>Decider · {mapName(draft(r.series).remaining[0])}</b>
            </details>
            {remove === r.id ? (
              <>
                <button onClick={() => store(records.filter((v) => v.id !== r.id))}>Confirm removal</button>
                <button onClick={() => confirm('')}>Cancel</button>
              </>
            ) : (
              <button onClick={() => confirm(r.id)}>Remove</button>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}
