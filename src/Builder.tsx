import { useEffect, useState } from 'react'
import { Play, Pause, SkipBack, X, Undo2, ArrowLeft } from 'lucide-react'
import type { Snapshot } from './Stratbook'
import { type Plan, type Cue, position, putCue, track, cueTypes, effectLength } from './animation'
import { clock, ct, tt, clamp, type Vec, mapName } from './model'
import './builder.css'

type Props = {
  snapshot: Snapshot
  title: string
  side: string
  roles: { player: string; assignment: string }[]
  done: (p?: Plan) => void
  editable: boolean
  drawing: React.ReactNode
  lineups: { name: string; origin: Vec; cue: Cue }[]
}
const colors = { Smoke: '#bac5d2', Flash: '#fff9ad', Molotov: '#ff8949', HE: '#ff6363' }
export default function Builder({
  snapshot: s,
  title,
  side,
  roles,
  done,
  editable,
  drawing,
  lineups,
}: Props) {
  const [history, setHistory] = useState<Plan[]>(() => [
    s.plan ?? {
      ct: Math.floor(s.players.length / 2),
      starts: s.players.map(
        (_, i) => [330 + (i % 5) * 88, i < Math.floor(s.players.length / 2) ? 300 : 700] as Vec,
      ),
      cues: [],
    },
  ])
  const plan = history.at(-1)!
  const [slot, pick] = useState(side === 'T' && plan.ct < s.players.length ? plan.ct : 0)
  const [kind, tool] = useState<Cue['kind']>('Move')
  const [time, seek] = useState(0)
  const [playing, play] = useState(false)
  const [speed, rate] = useState(1)
  const end = Math.max(15, ...plan.cues.map((c) => c.at + (c.kind === 'Move' ? 2 : 1 + effectLength[c.kind])))
  const limit = Math.max(30, end, editable ? 120 : 0)
  const active = s.players[slot]
  const order = s.players
    .map((_, i) => i)
    .sort((a, b) => (side === 'CT' ? a - b : Number(a < plan.ct) - Number(b < plan.ct)))
  const edit = (next: Plan) => {
    play(false)
    setHistory([...history.slice(-49), next])
  }
  const jump = (t: number) => {
    play(false)
    seek(clamp(t, limit))
  }
  useEffect(() => {
    if (!playing) return
    let handle = 0
    const origin = performance.now(),
      from = time >= end ? 0 : time
    const step = (now: number) => {
      const t = from + (Math.max(0, now - origin) * speed) / 1000
      seek(Math.min(end, t))
      if (t >= end) play(false)
      else handle = requestAnimationFrame(step)
    }
    handle = requestAnimationFrame(step)
    return () => cancelAnimationFrame(handle)
  }, [playing, speed, end])
  const stamp = Math.min(120, Math.round(time * 2) / 2)
  const add = (point: Vec) => {
    if (!editable || playing || plan.cues.length >= 300 || time > 120) return
    edit(putCue(plan, { slot, at: stamp, point, kind }))
    if (kind === 'Move') seek(Math.min(120, stamp + 5))
  }
  return (
    <section className="builder">
      <div className="build-line">
        <button className="sb-button" onClick={() => done()}>
          <ArrowLeft size={14} />
          {editable ? 'Discard changes' : 'Back'}
        </button>
        <strong>
          {title || 'New strat'} · {mapName(s.map)}
        </strong>
        {editable && (
          <button className="sb-button sb-primary" onClick={() => done(plan)}>
            Apply animation
          </button>
        )}
      </div>
      <div className="build-grid">
        <div className="build-board" role="group" aria-label="Strategy radar">
          <img src={'./radars/' + s.map + '.png'} alt={mapName(s.map)} draggable={false} />
          <svg
            viewBox="0 0 1024 1024"
            onClick={(e) => {
              const b = e.currentTarget.getBoundingClientRect()
              add([
                Math.round((1024 * (e.clientX - b.left)) / b.width),
                Math.round((1024 * (e.clientY - b.top)) / b.height),
              ])
            }}
            style={{ cursor: editable && !playing ? 'crosshair' : 'default' }}
          >
            <g fill="none" strokeWidth="8" opacity=".6">
              {drawing}
            </g>
            {s.players.map((_, i) => (
              <polyline
                key={i}
                points={track(plan, i)
                  .map((p) => p.point.join(','))
                  .join(' ')}
                fill="none"
                stroke={i < plan.ct ? ct : tt}
                strokeWidth={i === slot ? 5 : 3}
                opacity={i === slot ? 0.95 : 0.5}
                strokeDasharray="9 7"
              />
            ))}
            {track(plan, slot)
              .slice(1)
              .map(({ point: [x, y], at }) => (
                <circle key={at} cx={x} cy={y} fill="var(--accent)" r="7" />
              ))}
            {plan.cues.map((c, i) => {
              if (c.kind === 'Move') return null
              const dt = time - c.at
              if ((dt < 0 && (!editable || playing || slot !== c.slot)) || dt > 1 + effectLength[c.kind])
                return null
              const [ox, oy] = position(plan, c.slot, c.at),
                [x, y] = c.point
              const u = clamp(dt, 1)
              const color = colors[c.kind]
              return (
                <g key={i} opacity={dt < 0 ? 0.48 : 1}>
                  {dt < 1 && (
                    <line
                      x1={ox}
                      y1={oy}
                      x2={x}
                      y2={y}
                      stroke={color}
                      strokeWidth="4"
                      strokeDasharray="7 7"
                    />
                  )}
                  {dt >= 0 && dt < 1 && (
                    <circle cx={ox + (x - ox) * u} cy={oy + (y - oy) * u} r="10" fill={color} />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={dt >= 1 ? 50 : 16}
                    fill={color}
                    fillOpacity=".34"
                    stroke={color}
                    strokeWidth="3"
                  />
                  <text x={x} y={y - 20} textAnchor="middle" fill={color}>
                    {c.kind}
                  </text>
                </g>
              )
            })}
            {order.map((i) => {
              const [x, y] = position(plan, i, time)
              return (
                <g
                  key={i}
                  transform={'translate(' + x + ' ' + y + ')'}
                  onClick={(e) => {
                    e.stopPropagation()
                    pick(i)
                  }}
                  className="build-player"
                >
                  <circle
                    r="19"
                    fill={i < plan.ct ? ct : tt}
                    stroke={slot === i ? 'var(--accent)' : '#14191f'}
                    strokeWidth="5"
                  />
                  <text textAnchor="middle" y="7" fill="#12171b">
                    {i + 1}
                  </text>
                  <text textAnchor="middle" y="-29" fill="white">
                    {s.players[i]}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
        <aside>
          <div className="build-line">
            <select aria-label="Animation player" value={slot} onChange={(e) => pick(+e.target.value)}>
              {order.map((i) => (
                <option key={i} value={i}>
                  {i < plan.ct ? 'CT' : 'T'} · {s.players[i]}
                </option>
              ))}
            </select>
            {editable && (
              <button
                className="sb-button"
                disabled={history.length === 1}
                onClick={() => {
                  play(false)
                  setHistory(history.slice(0, -1))
                }}
              >
                <Undo2 size={14} />
                Undo
              </button>
            )}
          </div>
          {roles.find((r) => r.player === active)?.assignment && (
            <p>{roles.find((r) => r.player === active)?.assignment}</p>
          )}
          {editable && (
            <>
              {lineups.length > 0 && (
                <select
                  aria-label="Reuse saved throw"
                  disabled={playing || time > 120 || plan.cues.length > 298}
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return
                    const { origin, cue } = lineups[Number(e.target.value)]
                    edit(
                      putCue(putCue(plan, { slot, at: stamp, point: origin, kind: 'Move' }), {
                        ...cue,
                        slot,
                        at: stamp,
                      }),
                    )
                    tool(cue.kind)
                  }}
                >
                  <option value="">Reuse a saved throw at {stamp}s</option>
                  {lineups.map((l, i) => (
                    <option key={i} value={i}>
                      {l.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="build-tools">
                {cueTypes.map((k) => (
                  <button key={k} aria-pressed={kind === k} onClick={() => tool(k)}>
                    {k}
                  </button>
                ))}
              </div>
              <p>
                {plan.cues.length >= 300
                  ? 'Maximum of 300 cues reached.'
                  : time > 120
                    ? 'Seek to 2:00 or earlier to edit.'
                    : kind === 'Move'
                      ? 'Click the radar to set a position at ' +
                        stamp +
                        's. The clock advances 5s after each move.'
                      : 'Click the landing spot for a throw at ' +
                        stamp +
                        's. Flight is illustrated over one second.'}
              </p>
            </>
          )}
          <div className="build-line">
            <strong>Timeline</strong>
            <small>{plan.cues.length} cues</small>
          </div>
          <div className="build-cues">
            {!plan.cues.length && <p>Set a player’s start at 0s, then add waypoints or throws.</p>}
            {plan.cues.map((cue, i) => (
              <div key={i} className={cue.slot === slot ? 'picked' : ''}>
                <button
                  onClick={() => {
                    jump(cue.at)
                    pick(cue.slot)
                    tool(cue.kind)
                  }}
                >
                  <time>{cue.at}s</time>
                  <b>{s.players[cue.slot]}</b>
                  {cue.kind}
                </button>
                {editable && (
                  <button
                    title="Remove cue"
                    onClick={() => edit({ ...plan, cues: plan.cues.filter((c) => c !== cue) })}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </aside>
      </div>
      <div className="build-line">
        <button className="icon" title="Rewind animation" onClick={() => jump(0)}>
          <SkipBack />
        </button>
        <button
          className="icon accent"
          title={playing ? 'Pause animation' : 'Play animation'}
          onClick={() => play(!playing)}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <time>
          {clock(time)}
          {time % 1 >= 0.5 ? '.5' : '.0'}
        </time>
        <input
          type="range"
          min="0"
          max={limit}
          step=".5"
          value={time}
          aria-label="Animation time"
          onChange={(e) => jump(+e.target.value)}
        />
        <select aria-label="Animation speed" value={speed} onChange={(e) => rate(+e.target.value)}>
          {[0.5, 1, 2, 4].map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
      </div>
    </section>
  )
}
