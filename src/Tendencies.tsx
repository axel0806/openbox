import { useMemo, useState } from 'react'
import { ArrowUpRight, Layers, ListVideo } from 'lucide-react'
import type { TeamRound } from './statsEngine'
import { clock } from './model'
import { tendencies } from './tendencyEngine'
import './tendencies.css'

type Props = {
  entries: TeamRound[]
  current: number
  onQueue: (items: { index: number; time: number; until?: number }[]) => void
  onOverlay: (indexes: number[]) => void
  onJump: (index: number, time: number) => void
}
export default function Tendencies({ entries, current, onQueue, onOverlay, onJump }: Props) {
  const [topic, setTopic] = useState('All')
  const [key, choose] = useState('')
  const [repeated, repeat] = useState(true)
  const data = useMemo(() => tendencies(entries), [entries])
  const topics = ['All', ...new Set(data.map((row) => row.topic))]
  const rows = data.filter(
    (row) => (topic === 'All' || topic === row.topic) && (!repeated || row.hits.length >= 2),
  )
  const id = (r: (typeof data)[number]) => JSON.stringify([r.condition, r.label])
  const active = rows.find((r) => key === id(r)) ?? rows[0]
  const overlays = active?.hits.map((h) => h.index).filter((i) => i !== current) ?? []
  const games = [...new Set(entries.map((e) => e.sample.clip.game.id))]
  return (
    <section className="scout">
      <div className="scout-head">
        <div className="st-segment">
          {topics.map((t) => (
            <button key={t} aria-pressed={t === topic} onClick={() => setTopic(t)}>
              {t}
            </button>
          ))}
        </div>
        <label>
          <input type="checkbox" checked={repeated} onChange={(e) => repeat(e.target.checked)} /> Repeated
          findings only
        </label>
      </div>
      {active ? (
        <div className="scout-layout">
          <div className="scout-list">
            {rows.map((row) => (
              <button key={id(row)} aria-pressed={row === active} onClick={() => choose(id(row))}>
                <div>
                  <small>{row.condition}</small>
                  <strong>{row.label}</strong>
                </div>
                <span>
                  {row.hits.length} / {row.total}
                </span>
                <b>{Math.round(row.rate * 100)}%</b>
                <i style={{ width: row.rate * 100 + '%' }} />
              </button>
            ))}
          </div>
          <div className="scout-detail">
            <small>{active.condition}</small>
            <h3>{active.label}</h3>
            <p>
              {active.hits.length} of {active.total} eligible rounds ·{' '}
              {active.hits.filter((h) => h.won).length} won
            </p>
            <div className="st-review-actions">
              <button
                className="st-action st-primary"
                onClick={() => onQueue(active.hits.map(({ index, time, until }) => ({ index, time, until })))}
              >
                <ListVideo size={15} />
                Review {active.hits.length}
              </button>
              <button className="st-action" disabled={!overlays.length} onClick={() => onOverlay(overlays)}>
                <Layers size={15} />
                Overlay {overlays.length}
              </button>
            </div>
            <div className="scout-evidence" key={id(active)}>
              {active.hits.map((h) => (
                <button key={h.index} onClick={() => onJump(h.index, h.time)}>
                  <div>
                    <strong>
                      {games.length > 1 ? 'D' + (games.indexOf(h.game) + 1) + ' · ' : ''}Round {h.round}
                    </strong>
                    <small>{h.detail}</small>
                  </div>
                  <time>{clock(h.time)}</time>
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <p className="st-empty">No repeated findings. Include single rounds or load more matches.</p>
      )}
      <p className="st-note">
        Frequencies describe the filtered rounds. Opening positions require a living player with a recorded
        location at 12s. Site choices include rounds without a plant. Player selection narrows positions and
        throws. Outcomes are team-wide.
      </p>
    </section>
  )
}
