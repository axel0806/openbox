import { useMemo, useState } from 'react'
import { Layers, Play } from 'lucide-react'
import { clock, ct, tt, type Vec } from './model'
import { detect, type Mode } from './habits'
import { toRadar, type Filters, type PatternIndex, type RadarMeta } from './patternEngine'
import type { PatternsProps } from './Patterns'
import './habits.css'

const help: Record<Mode, string> = {
  Rotations:
    'Possible rotations from a non-spawn callout occupied for 3s or more. The player leaves after 5s and travels at least 900 units to a site within 35s. Plant offsets refer to departure.',
  Routes:
    'Three distinct consecutive callouts, each visited for at least 0.35s. Travel from leaving the first to reaching the third takes at most 25s.',
  Holds:
    'A living player stays within 180 units of a position for at least 4s. Holds are grouped by their midpoint callout.',
  'Utility pairs':
    'Two throws on the same side within 6s, landing within 1,200 units of each other. The nearest observed callout labels their midpoint. A player filter matches either thrower.',
}
type Props = Pick<PatternsProps, 'onQueue' | 'onJump' | 'onOverlay' | 'current'> & {
  mode: Mode
  filters: Filters
  map: string
  meta: RadarMeta
  index: PatternIndex
}
function line(points: Vec[]) {
  let d = 'M' + points[0]
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i],
      [u, v] = points[i + 1]
    d += ' Q' + x + ',' + y + ' ' + (x + u) / 2 + ',' + (y + v) / 2
  }
  return d + ' L' + points.at(-1)
}
export default function Habits({
  mode,
  filters,
  map,
  meta,
  index,
  current,
  onQueue,
  onJump,
  onOverlay,
}: Props) {
  const [key, pick] = useState('')
  const [text, search] = useState('')
  const [phase, setPhase] = useState('')
  const [min, minimum] = useState(1)
  const [hover, highlight] = useState(-1)
  const all = useMemo(() => detect(index, map, filters, mode, phase), [index, map, filters, mode, phase])
  const groups = all.filter(
    (g) =>
      g.rounds.length >= min &&
      text
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((word) => g.key.toLowerCase().includes(word)),
  )
  const group = groups.find((g) => g.key === key) ?? groups[0]
  const hits = group?.hits ?? []
  const overlays = group?.rounds.map((h) => h.index).filter((i) => i !== current) ?? []
  const active = hits[hover]
  const color = group?.side === 'CT' ? ct : tt
  return (
    <>
      <div className="habit-tools">
        <input
          aria-label="Find pattern"
          placeholder="Find a callout or pattern…"
          value={text}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Minimum rounds" value={min} onChange={(e) => minimum(+e.target.value)}>
          {[1, 2, 3, 5, 10].map((n) => (
            <option key={n} value={n}>
              {n === 1 ? 'All frequencies' : n + '+ rounds'}
            </option>
          ))}
        </select>
        {mode === 'Rotations' && (
          <select aria-label="Rotation timing" value={phase} onChange={(e) => setPhase(e.target.value)}>
            <option value="">All rotations</option>
            <option value="switch">Site to site</option>
            <option value="pre">Left before plant or no plant</option>
            <option value="post">Left after plant</option>
            <option value="retake">CT arrival at planted site</option>
          </select>
        )}
        <small>
          {groups.length} {groups.length === 1 ? 'pattern' : 'patterns'}
        </small>
      </div>
      {!group ? (
        <p className="pf-note" role="status">
          No patterns found. Widen the time range or clear filters. Routes and rotations require recorded
          callouts.
        </p>
      ) : (
        <div className="habit-body">
          <div className="habit-list" aria-label="Ranked patterns">
            {groups.map((g) => (
              <button
                key={g.key}
                aria-pressed={g.key === group.key}
                onClick={() => {
                  pick(g.key)
                  highlight(-1)
                }}
              >
                <b>
                  <span style={{ color: g.side === 'CT' ? ct : tt }}>{g.side}</span> {g.label}
                </b>
                <small>
                  {g.rounds.length}/{g.eligible} rounds · {Math.round((g.rounds.length * 100) / g.eligible)}%
                </small>
                <i
                  style={{
                    width: (100 * g.rounds.length) / g.eligible + '%',
                    background: g.side === 'CT' ? ct : tt,
                  }}
                />
              </button>
            ))}
          </div>
          <div className="habit-preview">
            <div className="pf-radar">
              <img alt="" src={'./radars/' + map + '.png'} />
              <svg viewBox="0 0 1024 1024" aria-label={group.key}>
                {hits
                  .map((h, i) => ({ h, i }))
                  .filter(({ i }) => i < 100 || i === hover)
                  .sort((a, b) => Number(a.i === hover) - Number(b.i === hover))
                  .map(({ h, i }) =>
                    h.paths.map((path, j) => {
                      const pts = path.map((p) => toRadar(p, meta)),
                        [x, y] = pts[0],
                        [u, v] = pts.at(-1)!
                      const stroke = j ? '#f4f4f4' : color
                      return (
                        <g
                          key={i + '-' + j}
                          opacity={
                            active ? (i === hover ? 1 : 0.1) : Math.max(0.16, 0.88 / Math.sqrt(hits.length))
                          }
                        >
                          <path
                            d={line(pts)}
                            stroke={stroke}
                            strokeWidth={i === hover ? 8 : 5}
                            strokeLinecap="round"
                            fill="none"
                          />
                          <circle cx={x} cy={y} r={10} stroke={stroke} strokeWidth={4} fill="#111" />
                          <circle cx={u} cy={v} r={12} fill={stroke} stroke="#111" strokeWidth={2} />
                        </g>
                      )
                    }),
                  )}
              </svg>
            </div>
            <small>
              {active
                ? active.player + ' · ' + clock(active.time) + ' – ' + clock(active.until)
                : '○ Start   ● End' +
                  (mode === 'Utility pairs' ? ' · White marks the second throw' : '') +
                  (hits.length > 100 ? ' · First 100 shown' : '')}
            </small>
          </div>
          <section>
            <b>{group.key}</b>
            <small>
              {group.median.toFixed(1)}s median duration · {group.wins}/{group.known} won
            </small>
            <div className="habit-actions">
              <button
                className="btn"
                onClick={() => onQueue(hits.map(({ index, time, until }) => ({ index, time, until })))}
              >
                <Play size={13} />
                Review {hits.length}
              </button>
              <button className="btn" disabled={!overlays.length} onClick={() => onOverlay(overlays)}>
                <Layers size={13} />
                Overlay
              </button>
            </div>
            <div className="habit-list" aria-label="Pattern evidence">
              {hits.map((h, i) => (
                <button
                  key={i}
                  onMouseEnter={() => highlight(i)}
                  onMouseLeave={() => highlight(-1)}
                  onFocus={() => highlight(i)}
                  onBlur={() => highlight(-1)}
                  onClick={() => onJump(h.index, h.time)}
                >
                  <b>{h.player}</b>
                  <small>
                    M{h.demo} · R{h.n + 1} · {clock(h.time)} – {clock(h.until)} ·{' '}
                    {h.won === null ? '—' : h.won ? 'Win' : 'Loss'}
                  </small>
                  {mode === 'Rotations' && (
                    <small>
                      {h.plant === undefined
                        ? 'No plant'
                        : Math.abs(h.time - h.plant).toFixed(1) +
                          's ' +
                          (h.time < h.plant ? 'before' : 'after') +
                          ' ' +
                          (h.site ?? '') +
                          ' plant'}
                    </small>
                  )}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
      <p className="habit-help">
        {help[mode]} Rates count each eligible round once per side. Hover a replay to isolate its path.
      </p>
    </>
  )
}
