import { useRef, useState, useMemo, useEffect, type PointerEvent } from 'react'
import { MessageSquare, Skull, Flame, Sun, Cloud, Bomb } from 'lucide-react'
import maps from './maps.json'
import type { Stroke } from './Stratbook'
import { ct, tt, frame, clamp, type Vec, type Moment, type Round, type Frame, type Pin } from './model'

export type Tool = 'pan' | 'pin' | Stroke['kind']
export type Layers = {
  names: boolean
  utility: boolean
  trails: boolean
  pins: boolean
  lower: boolean
  callouts: boolean
}
export function utilityIcon(weapon: string) {
  return weapon.includes('Smoke')
    ? Cloud
    : weapon.includes('Flash')
      ? Sun
      : /Molotov|Incendiary/.test(weapon)
        ? Flame
        : Bomb
}
function Base({ map, lower }: { map: string; lower: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const img = new Image()
    img.onload = () => {
      const ctx = ref.current?.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, 1024, 1024)
      ctx.drawImage(img, 0, 0, 1024, 1024)
      const pixels = ctx.getImageData(0, 0, 1024, 1024),
        d = pixels.data
      const source = new Uint8ClampedArray(d)
      // Outline the walkable surface and keep the original height shading.
      for (let i = 0; i < d.length; i += 4) {
        const a = source[i + 3]
        if (!a) continue
        const red = source[i],
          g = source[i + 1],
          b = source[i + 2]
        const edge = [8, -8, 8192, -8192].some((n) => source[i + n + 3] < 96)
        const site = red > g * 1.35 && red > 115
        const level = 0.45 * red + 0.38 * g + 0.17 * b
        const v = edge ? 142 : Math.min(149, Math.max(26, (level - 74) * 1.45 + 66))
        d[i] = site ? 226 : v - 6
        d[i + 1] = site ? 155 : v + 2
        d[i + 2] = site ? 84 : v + 12
        if (a < 160) d[i + 3] = a * 0.3
      }
      ctx.putImageData(pixels, 0, 0)
    }
    img.src = '/radars/' + map + (lower ? '_lower' : '') + '.png'
    return () => {
      img.onload = null
    }
  }, [map, lower])
  return <canvas ref={ref} width={1024} height={1024} />
}
const sites: Record<string, Vec[]> = {
  de_mirage: [
    [553, 784],
    [235, 288],
  ],
  de_dust2: [
    [820, 215],
    [208, 220],
  ],
  de_inferno: [
    [820, 710],
    [312, 178],
  ],
  de_ancient: [
    [239, 332],
    [760, 496],
  ],
  de_anubis: [
    [810, 384],
    [264, 415],
  ],
}
function Drawing({ s }: { s: Stroke }) {
  const a = s.points[0],
    b = s.points.at(-1)!
  const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
  return (
    <g stroke={s.color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none">
      {s.kind === 'circle' ? (
        <circle cx={a[0]} cy={a[1]} r={Math.hypot(a[0] - b[0], a[1] - b[1])} />
      ) : (
        <polyline points={s.points.join(' ')} />
      )}
      {s.kind === 'arrow' && (
        <path d="M -18 -11 L 0 0 -18 11" transform={`translate(${b}) rotate(${angle})`} />
      )}
    </g>
  )
}
export function Radar({
  map,
  r,
  f,
  time,
  tool,
  zoom,
  setZoom,
  layers,
  locations,
  solo,
  selected,
  select,
  focus,
  inspect,
  compared,
  ghostSide,
  strokes,
  draw,
  color,
  pins,
  comment,
  openPin,
  pause,
  reset,
}: {
  map: string
  r: Round
  f: Frame
  time: number
  tool: Tool
  zoom: number
  setZoom: (z: number) => void
  layers: Layers
  locations: { name: string; center: Vec }[]
  solo: string
  selected: number
  select: (i: number) => void
  focus: Moment | null
  inspect: (e: Moment) => void
  compared: { round: Round; offset: number }[]
  ghostSide: string
  strokes: Stroke[]
  draw: (s: Stroke) => void
  color: string
  pins: Pin[]
  comment: (p: Vec) => void
  openPin: (p: Pin) => void
  pause: () => void
  reset: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pan, setPan] = useState<Vec>([0, 0])
  const start = useRef<Vec | null>(null)
  const [draft, setDraft] = useState<Stroke | null>(null)
  const meta = maps[map as keyof typeof maps]
  useEffect(() => {
    setPan([0, 0])
    setDraft(null)
  }, [map, reset])
  const xy = ([x, y]: Vec): Vec => [(x - meta.pos_x) / meta.scale, (meta.pos_y - y) / meta.scale]
  const style = ([x, y]: Vec) => ({ left: x / 10.24 + '%', top: y / 10.24 + '%' })
  const [size, measure] = useState(600)
  useEffect(() => {
    if (!locations.length || !ref.current) return
    const resize = new ResizeObserver(([entry]) => measure(entry.contentRect.width))
    resize.observe(ref.current)
    return () => resize.disconnect()
  }, [locations.length])
  const labels = useMemo(() => {
    const occupied: { name: string; pt: Vec; x: number; y: number; half: number }[] = []
    if (!locations.length) return occupied
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.font = '550 10px "Inter Variable", sans-serif'
    const priority = (name: string) =>
      ['A Site', 'B Site', 'Window', 'Mid', 'Connector'].includes(name) ? 1 : 0
    for (const { name, center } of [...locations].sort((a, b) => priority(b.name) - priority(a.name))) {
      const pt = xy(center)
      const [x, y] = pt.map((v) => (v * size) / 1024)
      const half = Math.ceil(ctx.measureText(name).width / 2) + 7
      if (
        !occupied.some(
          (l) => l.name === name || (Math.abs(l.x - x) < l.half + half && Math.abs(l.y - y) < 20),
        )
      )
        occupied.push({ name, pt, x, y, half })
    }
    return occupied
  }, [locations, size, map])
  const blockers = labels.length
    ? f.P.flatMap((p, i) => {
        if (solo && r.Players[i] !== solo) return []
        const [x, y] = xy([p.X, p.Y]).map((v) => (v * size) / 1024)
        return [
          { x, y, half: 13 },
          ...(layers.names && p.HP > 0 ? [{ x, y: y + 21, half: r.Players[i].length * 3.4 + 5 }] : []),
        ]
      })
    : []
  const point = (e: PointerEvent): Vec => {
    const box = ref.current!.getBoundingClientRect()
    return [
      clamp(((e.clientX - box.x) / box.width) * 1024, 1024),
      clamp(((e.clientY - box.y) / box.height) * 1024, 1024),
    ]
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    if (tool === 'pin') {
      comment(point(e))
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'pan') {
      start.current = [e.clientX - pan[0], e.clientY - pan[1]]
      return
    }
    pause()
    setDraft({ kind: tool, color, points: [point(e)] })
  }
  function move(e: PointerEvent) {
    if (start.current) setPan([e.clientX - start.current[0], e.clientY - start.current[1]])
    if (draft)
      setDraft({
        ...draft,
        points: draft.kind === 'pen' ? [...draft.points, point(e)] : [draft.points[0], point(e)],
      })
  }
  const paths = useMemo(
    () =>
      r.Frames[0].P.map((_, i) =>
        r.Frames.filter((f, j) => j % 4 === 0 && f.P[i].HP > 0)
          .map((f) => xy([f.P[i].X, f.P[i].Y]))
          .join(' '),
      ),
    [r, map],
  )
  const soloPaths = useMemo(
    () =>
      !solo || (!layers.trails && selected < 0)
        ? []
        : compared.flatMap(({ round }, j) => {
            const slot = round.Players.indexOf(solo)
            if (slot < 0 || (ghostSide && ghostSide !== (slot < round.CT ? 'CT' : 'T'))) return []
            const points = round.Frames.filter((snap, k) => k % 4 === 0 && snap.P[slot]?.HP > 0)
              .map((snap) => xy([snap.P[slot].X, snap.P[slot].Y]))
              .join(' ')
            return [
              <polyline
                key={'overlay-' + j}
                points={points}
                fill="none"
                stroke={slot < round.CT ? ct : tt}
                strokeWidth={3}
                strokeLinejoin="round"
                opacity={0.38}
              />,
            ]
          }),
    [solo, compared, selected, layers.trails, map, ghostSide],
  )
  const throws = r.Events.filter(
    (e) =>
      e.Kind === 'Utility' &&
      (!solo || e.Player === solo) &&
      e.Path?.length &&
      (e === focus ||
        (layers.utility &&
          time >= e.Time &&
          time <
            Math.max(e.Land, e.Time + 0.5) +
              (/Smoke/.test(e.Weapon) ? 18 : /Molotov|Incendiary/.test(e.Weapon) ? 7 : 1))),
  )
  const interactive = tool === 'pan'
  return (
    <div
      className={'surface ' + tool}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={() => {
        start.current = null
        if (draft && draft.points.length > 1) draw(draft)
        setDraft(null)
      }}
      onPointerCancel={() => {
        start.current = null
        setDraft(null)
      }}
      onWheel={(e) => setZoom(clamp(zoom - e.deltaY * 0.0015, 3, 0.65))}
    >
      <div
        className={'radar ' + (map === 'de_mirage' ? 'mirage' : '')}
        ref={ref}
        style={{ transform: `translate(-50%,-50%) translate(${pan[0]}px,${pan[1]}px) scale(${zoom})` }}
      >
        <Base map={map} lower={layers.lower} />
        {labels.map(({ name, pt, x, y, half }) => (
          <span
            className="map-callout"
            key={name}
            style={{
              ...style(pt),
              opacity: blockers.some((p) => Math.abs(p.x - x) < p.half + half && Math.abs(p.y - y) < 21)
                ? 0
                : 1,
            }}
          >
            {name}
          </span>
        ))}
        {!locations.length &&
          sites[map]?.map((p, i) => (
            <b className="site" key={i} style={style(p)}>
              {i ? 'B' : 'A'}
            </b>
          ))}
        <svg viewBox="0 0 1024 1024" className="vectors">
          {(selected >= 0 || layers.trails) &&
            paths.map(
              (points, i) =>
                (!solo || r.Players[i] === solo) && (
                  <polyline
                    key={i}
                    points={points}
                    fill="none"
                    stroke={i < r.CT ? ct : tt}
                    strokeWidth={selected === i ? 5 : 3}
                    opacity={selected === i ? 0.95 : 0.48}
                    strokeLinejoin="round"
                  />
                ),
            )}
          {soloPaths}
          {compared.map(
            ({ round: o, offset }, j) =>
              time + offset >= 0 &&
              time + offset <= o.Duration &&
              frame(o, time + offset).P.map((p, i) => {
                if (ghostSide && ghostSide !== (i < o.CT ? 'CT' : 'T')) return null
                if (solo && o.Players[i] !== solo) return null
                const [x, y] = xy([p.X, p.Y])
                return (
                  p.HP > 0 && (
                    <circle
                      className="ghost-player"
                      key={j + '-' + i}
                      cx={x}
                      cy={y}
                      r={11}
                      fill={i < o.CT ? ct : tt}
                      stroke="white"
                      opacity=".48"
                    >
                      <title>{o.Players[i]}</title>
                    </circle>
                  )
                )
              }),
          )}
          {throws.map((e, i) => (
            <polyline
              key={i}
              points={e.Path!.map(xy).join(' ')}
              fill="none"
              stroke={focus === e ? '#c0fc61' : r.Players.indexOf(e.Player) < r.CT ? ct : tt}
              strokeDasharray="7 6"
              strokeWidth={focus === e ? 4 : 2.5}
              opacity={focus === e ? 1 : 0.72}
            />
          ))}
          {strokes.map((s, i) => (
            <Drawing key={i} s={s} />
          ))}
          {draft && <Drawing s={draft} />}
        </svg>
        {throws.map((e, i) => {
          const path = e.Path!.map(xy),
            progress = clamp((time - e.Time) / Math.max(0.1, e.Land - e.Time), 1)
          let loc = progress * (path.length - 1)
          if (e.Samples) {
            const samples = e.Samples,
              k = samples.findIndex((t) => t > time)
            loc =
              k < 0
                ? path.length - 1
                : k === 0
                  ? 0
                  : k - 1 + (time - samples[k - 1]) / (samples[k] - samples[k - 1])
          }
          const a = path[Math.floor(loc)],
            b = path[Math.ceil(loc)]
          const p: Vec =
            focus === e ? path.at(-1)! : [a[0] + (b[0] - a[0]) * (loc % 1), a[1] + (b[1] - a[1]) * (loc % 1)]
          const Icon = utilityIcon(e.Weapon)
          return (
            <button
              key={i}
              className={
                'util ' +
                (focus === e ? 'focused ' : '') +
                (progress === 1 && Icon === Cloud ? 'smoke' : Icon === Flame ? 'fire' : '')
              }
              style={{ ...style(p), pointerEvents: interactive ? 'auto' : 'none' }}
              title={e.Player + ' · ' + e.Weapon}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => inspect(e)}
            >
              <Icon size={13} />
            </button>
          )
        })}
        {focus?.Path && <div className="origin" style={style(xy(focus.Path[0]))} />}
        {!f.Carrier && f.Bomb.some(Boolean) && (
          <div className="ground" style={style(xy(f.Bomb))}>
            <img src="/icons/bomb.svg" />
          </div>
        )}
        {f.P.map((p, i) => {
          if (solo && r.Players[i] !== solo) return null
          const alive = p.HP > 0,
            team = i < r.CT ? ct : tt,
            active = selected === i || focus?.Player === r.Players[i]
          const pt = xy([p.X, p.Y])
          return (
            <button
              key={i}
              title={r.Players[i] + ' · ' + p.HP + ' HP'}
              className={'dot ' + (alive ? '' : 'dead ') + (active ? 'selected' : '')}
              style={{ ...style(pt), color: team, pointerEvents: interactive ? 'auto' : 'none' }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => select(i)}
            >
              {alive ? (
                <>
                  <i style={{ transform: `rotate(${-p.Yaw}deg)` }} />
                  <strong style={{ background: team }}>{(i + 1) % 10}</strong>
                </>
              ) : (
                <Skull size={15} />
              )}
              {layers.names && alive && (
                <span>
                  {f.Carrier === r.Players[i] && <img src="/icons/bomb.svg" />}
                  {r.Players[i]}
                </span>
              )}
            </button>
          )
        })}
        {layers.pins &&
          pins.map((p) => (
            <button
              className="mapPin"
              style={{ ...style([p.x, p.y]), pointerEvents: interactive ? 'auto' : 'none' }}
              key={p.id}
              title={p.text}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => openPin(p)}
            >
              <MessageSquare size={15} />
            </button>
          ))}
      </div>
    </div>
  )
}
