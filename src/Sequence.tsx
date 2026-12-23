import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import maps from './maps.json'
import { mapName, type Vec } from './model'
import { parseSequence, type Sequence, type Step } from './searchEngine'
import { fromRadar, toRadar } from './patternEngine'
import './sequence.css'

const actions = [
  'Flash',
  'Smoke',
  'HE',
  'Molotov',
  'Incendiary',
  'Kill',
  'Headshot',
  'Opening kill',
  'Trade kill',
  'Death',
  'Plant A',
  'Plant B',
  'Defuse',
]
const eventStep = (label: string) => parseSequence(label, { players: [], teams: [] }).sequence.steps[0]
const pct = (n: number) => n / 10.24 + '%'

export default function SequenceBuilder({
  locations,
  map,
  players,
  value,
  onChange,
}: {
  map: string
  locations: { name: string; center: Vec }[]
  players: string[]
  value: Sequence
  onChange: (s: Sequence) => void
}) {
  const [action, setAction] = useState('Flash')
  const [radius, setRadius] = useState(54)
  const [cursor, setCursor] = useState<Vec | null>(null)
  const meta = maps[map as keyof typeof maps]
  const { steps } = value
  const full = steps.length >= 8
  const update = (next: Step[]) => onChange({ ...value, steps: next })
  const move = (i: number, d: number) => {
    const next = [...steps]
    next.splice(i + d, 0, ...next.splice(i, 1))
    update(next)
  }
  const points = steps.flatMap((step, i) =>
    'area' in step
      ? [{ i, pt: toRadar(step.area.center, meta), r: step.area.radius / meta.scale }]
      : 'place' in step
        ? [{ i, pt: toRadar(locations.find((l) => l.name === step.place)!.center, meta), r: 28 }]
        : [],
  )
  const addPoint = (pt: Vec) => {
    if (!full)
      update([
        ...steps,
        {
          label: 'Zone ' + (steps.length + 1),
          area: { center: fromRadar(pt, meta), radius: radius * meta.scale },
        },
      ])
  }
  return (
    <section className="seq" aria-label="Ordered sequence">
      <div>
        <button
          type="button"
          className="seq-map"
          aria-label="Add route checkpoint"
          disabled={full}
          onFocus={() => setCursor([512, 512])}
          onBlur={() => setCursor(null)}
          onKeyDown={(e) => {
            const delta: Record<string, Vec> = {
              ArrowUp: [0, -24],
              ArrowDown: [0, 24],
              ArrowLeft: [-24, 0],
              ArrowRight: [24, 0],
            }
            if (!Object.hasOwn(delta, e.key)) return
            e.preventDefault()
            const [dx, dy] = delta[e.key],
              [x, y] = cursor ?? [512, 512]
            setCursor([Math.max(0, Math.min(1024, x + dx)), Math.max(0, Math.min(1024, y + dy))])
          }}
          onClick={(e) => {
            if (!e.detail) return addPoint(cursor ?? [512, 512])
            const b = e.currentTarget.getBoundingClientRect()
            addPoint([((e.clientX - b.left) / b.width) * 1024, ((e.clientY - b.top) / b.height) * 1024])
            setCursor(null)
          }}
        >
          <img src={'./radars/' + map + '.png'} alt={mapName(map)} draggable={false} />
          <svg viewBox="0 0 1024 1024" aria-hidden="true">
            <polyline
              points={points.map((p) => p.pt.join(',')).join(' ')}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={4}
              strokeDasharray="9 10"
            />
            {points.map(({ pt, r, i }) => (
              <circle
                key={i}
                cx={pt[0]}
                cy={pt[1]}
                r={r}
                fill="#eeeeef22"
                stroke="var(--accent)"
                strokeWidth={4}
              />
            ))}
            {cursor && (
              <circle cx={cursor[0]} cy={cursor[1]} r={radius} fill="none" stroke="white" strokeWidth={4} />
            )}
          </svg>
          {points.map(({ pt, i }) => (
            <b key={i} style={{ left: pct(pt[0]), top: pct(pt[1]) }}>
              {i + 1}
            </b>
          ))}
        </button>
      </div>
      <div className="seq-controls">
        <div className="seq-line">
          <select
            aria-label="Sequence player"
            value={value.player ?? ''}
            onChange={(e) => onChange({ ...value, player: e.target.value || undefined })}
          >
            <option value="">Any one player</option>
            {players.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <select
            aria-label="Sequence side"
            value={value.side ?? ''}
            onChange={(e) =>
              onChange({ ...value, side: e.target.value === '' ? undefined : e.target.value === '0' ? 0 : 1 })
            }
          >
            <option value="">Both sides</option>
            <option value="0">CT</option>
            <option value="1">T</option>
          </select>
          <select
            aria-label="Maximum sequence duration"
            value={value.span ?? ''}
            onChange={(e) => onChange({ ...value, span: Number(e.target.value) || undefined })}
          >
            <option value="">Full round</option>
            {[5, 10, 20, 30, 45, 60].map((s) => (
              <option key={s} value={s}>
                Within {s}s
              </option>
            ))}
          </select>
        </div>
        <div className="seq-line">
          {!!locations.length && (
            <select
              aria-label="Add named callout"
              value=""
              disabled={full}
              onChange={(e) => {
                const place = e.target.value
                if (place) update([...steps, { label: place, place }])
              }}
            >
              <option value="">+ Callout</option>
              {locations.map(({ name }) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          )}
          <select
            aria-label="Checkpoint radius"
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
          >
            <option value="32">Small zone</option>
            <option value="54">Medium zone</option>
            <option value="86">Large zone</option>
          </select>
          <select aria-label="Sequence event" value={action} onChange={(e) => setAction(e.target.value)}>
            {actions.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <button disabled={full} onClick={() => update([...steps, eventStep(action)])}>
            <Plus size={14} /> Add event
          </button>
        </div>
        <div className="seq-steps">
          {steps.map((step, i) => (
            <div className="seq-line" key={i}>
              <b>{i + 1}</b>
              {'area' in step ? (
                <input
                  aria-label={'Checkpoint ' + (i + 1) + ' name'}
                  value={step.label}
                  maxLength={32}
                  placeholder="Name checkpoint"
                  onChange={(e) =>
                    update(steps.map((s, k) => (k === i ? { ...s, label: e.target.value } : s)))
                  }
                />
              ) : (
                <strong>{step.label}</strong>
              )}
              <button title="Move step up" disabled={!i} onClick={() => move(i, -1)}>
                <ArrowUp size={14} />
              </button>
              <button title="Move step down" disabled={i === steps.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown size={14} />
              </button>
              <button title="Remove step" onClick={() => update(steps.filter((_, k) => k !== i))}>
                <X size={14} />
              </button>
            </div>
          ))}
          {!steps.length && (
            <p>
              Click the radar to add a checkpoint or add an event. One player must complete each step in
              order.
            </p>
          )}
        </div>
        <div className="seq-line seq-presets">
          <small>{steps.length}/8 steps</small>
          {!steps.length &&
            ['Flash then death', 'Smoke then kill'].map((label) => (
              <button key={label} onClick={() => update(label.split(' then ').map(eventStep))}>
                {label}
              </button>
            ))}
          {!!steps.length && <button onClick={() => update([])}>Clear steps</button>}
        </div>
      </div>
    </section>
  )
}
