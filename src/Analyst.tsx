import { useEffect, useMemo, useRef, useState } from 'react'
import { api, clock } from './model'
import { agentFacts, scout } from './scouting'
import type { PatternsProps } from './Patterns'
import type { Filters, PatternIndex } from './patternEngine'

type Props = Pick<PatternsProps, 'onQueue' | 'onJump'> & {
  filters: Filters
  map: string
  index: PatternIndex
}
type PickRow = { id: number; advice: string }
type Status = { state: 'connected' | 'missing' | 'other' | 'disconnected' }
function readReports() {
  try {
    return new Map<string, PickRow[]>(JSON.parse(localStorage.getItem('ob:analystBriefs') || '[]'))
  } catch {
    return new Map<string, PickRow[]>()
  }
}
const reports = readReports()
export default function Analyst({ filters, map, index, onQueue, onJump }: Props) {
  const rows = useMemo(() => scout(index, map, filters), [filters, map, index])
  const [account, setAccount] = useState<Status>()
  const [busy, wait] = useState('')
  const [error, warn] = useState('')
  const [focus, setFocus] = useState('')
  const [selection, select] = useState<number>()
  const [version, redraw] = useState(0)
  const job = useRef<AbortController | null>(null)
  function status() {
    warn('')
    api<Status>('analyst')
      .then(setAccount)
      .catch((e) => warn(e.message))
  }
  useEffect(() => {
    status()
    return () => job.current?.abort()
  }, [])
  const filtered = rows.filter((r) => (!focus || r.kind === focus) && r.yes.length >= 2)
  const sample = filtered.slice(0, 60)
  const facts = agentFacts(sample)
  const reportKey = JSON.stringify([map, filters, focus, facts, sample.map((r) => [r.team, r.actor])])
  const picks = useMemo(() => reports.get(reportKey) ?? [], [reportKey, version])
  const order = [
    ...picks.map((p) => p.id),
    ...sample.map((_, i) => i).filter((i) => !picks.some((p) => p.id === i)),
  ]
  const selected = selection ?? order[0]
  const row = sample[selected]
  const picked = picks.find((p) => p.id === selected)
  async function request(login = false) {
    const c = new AbortController()
    job.current = c
    warn('')
    wait(login ? 'Complete sign-in in your browser' : 'Analyzing patterns…')
    try {
      const res = await fetch('/api/analyst' + (login ? '?action=login' : ''), {
        method: 'POST',
        headers: { 'X-Openbox': '1' },
        body: login ? '' : JSON.stringify(facts),
        signal: c.signal,
      })
      const data = await res.json()
      if (!res.ok) throw Error(data.error || 'Could not reach Codex.')
      if (login) setAccount(data)
      else {
        if (reports.size >= 20) reports.delete(reports.keys().next().value!)
        reports.set(reportKey, data.picks)
        try {
          localStorage.setItem('ob:analystBriefs', JSON.stringify([...reports]))
        } catch {
          warn('Brief generated. Browser storage is full, so it will disappear after refresh.')
        }
        redraw((n) => n + 1)
        select(data.picks[0].id)
      }
    } catch (e) {
      if (!c.signal.aborted) warn((e as Error).message)
    } finally {
      if (job.current === c) wait('')
    }
  }
  function download() {
    const rows = facts.map((f) => ({
      ...f,
      advice: picks.find((p) => p.id === f.id)?.advice,
      evidence: sample[f.id].yes.map(({ demo, n, time, until }) => ({ demo, round: n + 1, time, until })),
      exceptions: sample[f.id].no.map(({ demo, n, time }) => ({ demo, round: n + 1, time })),
    }))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ map, rows }, null, 2)], { type: 'application/json' }),
    )
    a.download = 'openbox-scouting-' + map + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <div className="scouting">
      <div className="habit-tools">
        <select
          aria-label="Analyst topic"
          value={focus}
          disabled={!!busy}
          onChange={(e) => {
            setFocus(e.target.value)
            select(undefined)
            warn('')
          }}
        >
          <option value="">All topics</option>
          {[...new Set(rows.filter((r) => r.yes.length >= 2).map((r) => r.kind))].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <button className="btn" disabled={!facts.length} onClick={download}>
          Export evidence
        </button>
        <small>
          {busy ||
            (account?.state === 'connected'
              ? 'ChatGPT connected'
              : account?.state === 'missing'
                ? 'Install Codex CLI to connect'
                : account?.state === 'other'
                  ? 'Codex needs ChatGPT sign-in'
                  : 'Local analysis')}
        </small>
        {busy ? (
          <button className="btn" onClick={() => job.current?.abort()}>
            Cancel
          </button>
        ) : account?.state === 'connected' ? (
          <button className="btn primary" disabled={!facts.length} onClick={() => request()}>
            {picks.length ? 'Regenerate brief' : 'Generate brief'}
          </button>
        ) : account?.state === 'disconnected' ? (
          <button className="btn" onClick={() => request(true)}>
            Sign in with ChatGPT
          </button>
        ) : (
          <button className="btn" onClick={status}>
            Refresh status
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="pf-note">
          {error}
        </p>
      )}
      {picks.length > 0 && (
        <details className="brief-summary">
          <summary>Coaching brief · {picks.length} findings</summary>
          {picks.map(({ id, advice }) => {
            const f = facts[id]
            return (
              <button
                key={id}
                onClick={(e) => {
                  select(id)
                  e.currentTarget.closest('details')!.open = false
                }}
              >
                <b>
                  {sample[id].team} · {f.side} · {f.scenario} · {sample[id].actor && sample[id].actor + ' · '}
                  {f.label} ({f.hits}/{f.total})
                </b>
                <span>{advice}</span>
              </button>
            )
          })}
        </details>
      )}
      <p className="habit-help">
        Generate brief sends {facts.length} anonymized patterns, timings and counts to OpenAI using your Codex
        allowance. Names, demos and audio stay local. {filters.team ? '' : 'Teams are counted separately.'}
      </p>
      {row ? (
        <div className="habit-body">
          <div className="habit-list" aria-label="Scouting findings">
            {order.map((i) => {
              const r = sample[i],
                f = facts[i]
              return (
                <button key={i} aria-pressed={selected === i} onClick={() => select(i)}>
                  <small>
                    {picks.some((p) => p.id === i) ? '★ ' : ''}
                    {r.team} · {r.side} · {r.kind}
                  </small>
                  <b>
                    {r.actor && r.actor + ' · '}
                    {r.label}
                  </b>
                  <small>
                    {f.hits} of {f.total} rounds · {f.matches} {f.matches === 1 ? 'match' : 'matches'}
                    {f.total < 5 ? ' · Small sample' : ''}
                  </small>
                </button>
              )
            })}
          </div>
          <section>
            <small>
              {row.team} · {row.side} · {row.scenario}
            </small>
            <b>
              {row.actor && row.actor + ' · '}
              {row.label}
            </b>
            <strong>
              {row.yes.length} / {facts[selected].total} rounds ·{' '}
              {Math.round((100 * row.yes.length) / facts[selected].total)}%
            </strong>
            {row.baseline && (
              <small>
                Without this throw · {row.baseline.hits}/{row.baseline.total} rounds with an entry from{' '}
                {clock(row.baseline.at)} to {clock(row.baseline.at + 10)}
              </small>
            )}
            <p className="scout-advice">
              {picked ? 'Coaching idea' : 'Try this'} · {picked?.advice ?? row.plan}
            </p>
            {(facts[selected].total < 5 || facts[selected].matches === 1) && (
              <small>Limited sample · verify in another match.</small>
            )}
            <div className="habit-actions">
              <button className="btn" onClick={() => onQueue(row.yes)}>
                Review hits
              </button>
              <button className="btn" disabled={!row.no.length} onClick={() => onQueue(row.no)}>
                Review exceptions
              </button>
              {row.controls && (
                <button className="btn" onClick={() => onQueue(row.controls!)}>
                  Without cue
                </button>
              )}
            </div>
            <div className="habit-list" aria-label="Scouting evidence">
              {[...row.yes, ...row.no].map((h, i) => (
                <button key={i} onClick={() => onJump(h.index, h.time, h.event)}>
                  <b>
                    {i < row.yes.length ? h.player : 'Exception'} · M{h.demo} R{h.n + 1} · {clock(h.time)}
                  </b>
                  {h.detail && <small>{h.detail}</small>}
                  {h.event && <small>Inspect throw</small>}
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <p>No pattern repeated in this sample. Add rounds or expand the time range.</p>
      )}
      <details>
        <summary>How to interpret these reads</summary>
        <p className="habit-help">
          Utility follow-ups compare a player's repeated landing area with rounds without that throw. Any
          player on that side entering the nearby callout within 10 seconds counts. Players already there must
          leave and re-enter to count. The comparison starts at the median landing time. We screen many
          possibilities, so a difference can occur by chance. Position counts use an 18-second snapshot.
          Untraded means no teammate killed the attacker within five seconds.
        </p>
        <p className="habit-help">
          Two attackers entering a site within six seconds before planting count as a fast entry. Two or more
          attacking grenades landing within 1,000 units of the observed site center from 10s before to 2s
          after the second entry mark an execute. Each site counts once per round. Time filters apply to the
          second entry.
        </p>
        <p className="habit-help">
          Roles use the most frequent callout over the preceding five seconds. First contact uses the first
          enemy damage near the site within ±5s of entry, including utility. Older demos use first kill and
          label it separately. Flash targets group landings within 240 units. A flash does not prove a
          teammate was supported. Missing evidence counts as not observed.
        </p>
      </details>
    </div>
  )
}
