import { expiry, flight, inBox, sampleOverlays, type Visibility, type Overlay } from './overlays'
import './multi.css'
import { useRef, useState, useMemo, useEffect, useLayoutEffect, type PointerEvent } from 'react'
import { MessageSquare, Skull, Flame, Sun, Cloud, Bomb } from 'lucide-react'
import maps from './maps.json'
import type { Stroke } from './Stratbook'
import { ct, tt, frame, clamp, type Vec, type Moment, type Round, type Frame, type Pin } from './model'

export type Tool = 'pan' | 'pin' | Stroke['kind']

// Keep the recorded endpoints and round only the immediate neighborhood of a turn.
export function movement(round: Round, slot: number, project: (p: Vec) => Vec, until = Infinity) {
  const points: Vec[] = []
  for (const snap of round.Frames) {
    if (snap.Time > until) break
    const p = snap.P[slot]
    if (!p?.HP) continue
    const pt = project([p.X, p.Y])
    const prev = points.at(-1)
    if (!prev || pt[0] !== prev[0] || pt[1] !== prev[1]) points.push(pt)
  }
  if (points.length < 2) return ''
  let d = 'M' + points[0]
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]
    const toward = ([a, b]: Vec) => {
      const t = Math.min(0.5, 6 / Math.hypot(a - x, b - y))
      return (x + (a - x) * t).toFixed(2) + ',' + (y + (b - y) * t).toFixed(2)
    }
    d += 'L' + toward(points[i - 1]) + 'Q' + x.toFixed(2) + ',' + y.toFixed(2) + ' ' + toward(points[i + 1])
  }
  return d + 'L' + points.at(-1)
}
export type Layers = {
  names: boolean
  utility: boolean
  timers: boolean
  feed: boolean
  damage: boolean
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
    }
    img.src = './radars/' + map + (lower ? '_lower' : '') + '.png'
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
  hovered,
  hoverPlayer,
  focus,
  inspect,
  visibility,
  reviewArea,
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
  hovered: number
  hoverPlayer: (i: number) => void
  focus: Moment | null
  inspect: (e: Moment) => void
  visibility: Visibility
  reviewArea: (hits: { index: number; time: number }[]) => void
  compared: Overlay[]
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
  // Store offsets as fractions of the map so resizing preserves the point at its center.
  const [pan, setPan] = useState<Vec>([0, 0])
  const start = useRef<Vec | null>(null)
  const press = useRef<{ x: number; y: number; slot: number; round: Round } | null>(null)
  function slotAt(e: PointerEvent) {
    if (!(e.target as Element).closest('.dot')) return -1
    let nearest = -1
    let distance = Infinity
    for (const dot of ref.current!.querySelectorAll<HTMLButtonElement>('.dot')) {
      const rect = dot.getBoundingClientRect()
      const d = Math.hypot(e.clientX - rect.x - rect.width / 2, e.clientY - rect.y - rect.height / 2)
      if (d <= rect.width / 2 + 0.5 && d < distance) {
        nearest = Number(dot.dataset.slot)
        distance = d
      }
    }
    return nearest
  }
  const [draft, setDraft] = useState<Stroke | null>(null)
  const rightPress = useRef<{ id: number; x: number; y: number; from: Vec; round: Round } | null>(null)
  const meta = maps[map as keyof typeof maps]
  const previousZoom = useRef(zoom)
  const wheelAnchor = useRef<Vec | null>(null)
  useLayoutEffect(() => {
    previousZoom.current = zoom
    wheelAnchor.current = null
    setPan([0, 0])
    setDraft(null)
  }, [map, reset])
  const xy = ([x, y]: Vec): Vec => [(x - meta.pos_x) / meta.scale, (meta.pos_y - y) / meta.scale]
  useLayoutEffect(() => {
    const old = previousZoom.current
    previousZoom.current = zoom
    if (old === zoom || !ref.current) return
    const player = f.P[selected]
    const anchor = wheelAnchor.current
    wheelAnchor.current = null
    const target = player ? xy([player.X, player.Y]) : null
    const [x, y] = target ? target.map((v) => v / 1024 - 0.5) : (anchor ?? [-pan[0] / old, -pan[1] / old])
    setPan([pan[0] + x * (old - zoom), pan[1] + y * (old - zoom)])
  }, [zoom])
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
  const point = (e: Pick<PointerEvent, 'clientX' | 'clientY'>): Vec => {
    const box = ref.current!.getBoundingClientRect()
    return [
      clamp(((e.clientX - box.x) / box.width) * 1024, 1024),
      clamp(((e.clientY - box.y) / box.height) * 1024, 1024),
    ]
  }
  const [box, setBox] = useState<{ a: Vec; b: Vec; add: boolean } | null>(null)
  const [subset, choose] = useState<number[] | null>(null)
  const samples = useMemo(
    () => sampleOverlays(compared, time, ghostSide, solo, visibility, layers.utility),
    [compared, time, ghostSide, solo, visibility, layers.utility],
  )
  useEffect(() => {
    choose(null)
  }, [samples])
  function beginPan(e: PointerEvent) {
    const width = ref.current!.getBoundingClientRect().width / zoom
    start.current = [e.clientX - pan[0] * width, e.clientY - pan[1] * width]
  }
  function capture(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('.area-review')) return
    if (e.button === 2) {
      const rect = ref.current!.getBoundingClientRect()
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      pause()
      rightPress.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: point(e), round: r }
      return
    }
    if (e.button === 1 || (e.button === 0 && (e.ctrlKey || e.metaKey) && compared.length)) {
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      if (e.button === 1) beginPan(e)
      else {
        pause()
        const a = point(e)
        setBox({ a, b: a, add: e.shiftKey })
      }
    }
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    if (tool === 'pin') {
      comment(point(e))
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'pan') {
      press.current = { x: e.clientX, y: e.clientY, slot: slotAt(e), round: r }
      beginPan(e)
      return
    }
    pause()
    setDraft({ kind: tool, color, points: [point(e)] })
  }
  function move(e: PointerEvent) {
    const right = rightPress.current
    if (right?.id === e.pointerId) {
      if (Math.hypot(e.clientX - right.x, e.clientY - right.y) >= 6)
        setDraft({ kind: 'arrow', color, points: [right.from, point(e)] })
      else setDraft(null)
      return
    }
    if (press.current) {
      if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) < 5) return
      press.current = null
      hoverPlayer(-1)
    }
    if (!start.current && !box && tool === 'pan') {
      const slot = slotAt(e)
      if (slot !== hovered) hoverPlayer(slot)
    }
    if (box) {
      setBox({ ...box, b: point(e) })
      return
    }
    if (start.current) {
      const width = ref.current!.getBoundingClientRect().width / zoom
      setPan([(e.clientX - start.current[0]) / width, (e.clientY - start.current[1]) / width])
    }
    if (draft)
      setDraft({
        ...draft,
        points: draft.kind === 'pen' ? [...draft.points, point(e)] : [draft.points[0], point(e)],
      })
  }
  const paths = useMemo(
    () => (layers.trails || selected >= 0 ? r.Frames[0].P.map((_, i) => movement(r, i, xy)) : []),
    [r, map, layers.trails, selected >= 0],
  )
  const soloPaths = useMemo(
    () =>
      !solo || (!layers.trails && selected < 0)
        ? []
        : compared.flatMap(({ round }, j) => {
            const slot = round.Players.indexOf(solo)
            if (slot < 0 || (ghostSide && ghostSide !== (slot < round.CT ? 'CT' : 'T'))) return []
            return [
              <path
                key={'overlay-' + j}
                d={movement(round, slot, xy)}
                strokeLinecap="round"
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
      (e === focus || (layers.utility && time >= e.Time && time < expiry(e))),
  )
  const interactive = tool === 'pan'
  const recent = layers.damage && time > 0 ? frame(r, Math.max(time - 0.8, 0)).P : []
  return (
    <div
      className={'surface ' + tool}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('.area-review')) return
        const rect = ref.current!.getBoundingClientRect()
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
          return
        e.preventDefault()
      }}
      onPointerDownCapture={capture}
      onPointerDown={down}
      onPointerMove={move}
      onPointerLeave={() => hoverPlayer(-1)}
      onPointerUp={(e) => {
        const right = rightPress.current
        if (right?.id === e.pointerId) {
          rightPress.current = null
          setDraft(null)
          if (right.round !== r) return
          if (Math.hypot(e.clientX - right.x, e.clientY - right.y) < 6) comment(right.from)
          else draw({ kind: 'arrow', color, points: [right.from, point(e)] })
          return
        }
        const click = press.current
        press.current = null
        if (click && click.round === r && e.button === 0 &&
            Math.hypot(e.clientX - click.x, e.clientY - click.y) < 5) {
          if (click.slot >= 0 || selected >= 0 || focus) select(click.slot)
        }
        if (box) {
          const ids = inBox(samples, box.a, point(e), xy)
          choose(box.add ? [...new Set([...(subset ?? []), ...ids])] : ids)
          setBox(null)
        }
        start.current = null
        if (draft && draft.points.length > 1) draw(draft)
        setDraft(null)
      }}
      onPointerCancel={() => {
        rightPress.current = null
        press.current = null
        hoverPlayer(-1)
        setBox(null)
        start.current = null
        setDraft(null)
      }}
      onWheel={(e) => {
        if (!ref.current || start.current || draft || box) return
        const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 600 : 1)
        const next = clamp(zoom * Math.exp(-Math.max(-160, Math.min(160, delta)) * 0.0014), 3, 0.65)
        if (next === zoom) return
        const rect = ref.current.getBoundingClientRect()
        wheelAnchor.current = [
          (e.clientX - rect.left - rect.width / 2) / rect.width,
          (e.clientY - rect.top - rect.height / 2) / rect.height,
        ]
        setZoom(next)
      }}
    >
      {subset && samples.length > 0 && (
        <div className="area-review" onPointerDown={(e) => e.stopPropagation()}>
          <b>
            {subset.length} / {samples.length} overlays ({Math.round((100 * subset.length) / samples.length)}
            %)
          </b>
          <button
            onClick={() => choose(samples.filter((s) => !subset.includes(s.index)).map((s) => s.index))}
          >
            Invert
          </button>
          <button
            disabled={!subset.length}
            onClick={() =>
              reviewArea(
                samples.filter((s) => subset.includes(s.index)).map(({ index, time }) => ({ index, time })),
              )
            }
          >
            Replay selection
          </button>
          <button onClick={() => choose(null)}>Clear selection</button>
        </div>
      )}
      <div
        className={'radar ' + (map === 'de_mirage' ? 'mirage' : '')}
        ref={ref}
        style={{
          transform: `translate(-50%,-50%) translate(${pan[0] * 100}%,${pan[1] * 100}%) scale(${zoom})`,
        }}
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
                  <path
                    key={i}
                    d={points}
                    strokeLinecap="round"
                    fill="none"
                    stroke={i < r.CT ? ct : tt}
                    strokeWidth={selected === i ? 5 : 3}
                    opacity={selected === i ? 0.95 : selected >= 0 && !layers.trails ? 0.18 : 0.48}
                    strokeLinejoin="round"
                  />
                ),
            )}
          {soloPaths}
          {samples.map((s) => (
            <g key={s.index} opacity={subset && !subset.includes(s.index) ? 0.09 : 1}>
              {s.players.map(({ point, ct: blue, name }, i) => {
                const [x, y] = xy(point)
                return (
                  <circle
                    key={i}
                    className="ghost-player"
                    cx={x}
                    cy={y}
                    r={11}
                    fill={blue ? ct : tt}
                    stroke="white"
                    opacity=".48"
                  >
                    <title>
                      R{s.number} {name}
                    </title>
                  </circle>
                )
              })}
              {s.throws.map(({ point, ct: blue, event }, i) => {
                const [x, y] = xy(point),
                  Icon = utilityIcon(event.Weapon)
                const landed = s.time >= event.Land
                return (
                  <g
                    className="ghost-utility"
                    key={'u' + i}
                    transform={'translate(' + x + ' ' + y + ')'}
                    color={blue ? ct : tt}
                    opacity=".82"
                  >
                    <title>
                      R{s.number} {event.Player} {event.Weapon}
                    </title>
                    {landed && (Icon === Cloud || Icon === Flame) && (
                      <circle
                        r="30"
                        fill="currentColor"
                        fillOpacity=".14"
                        stroke="currentColor"
                        strokeDasharray="4 5"
                      />
                    )}
                    <circle r="12" fill="#121214" stroke="currentColor" />
                    <Icon x={-8} y={-8} size={16} />
                  </g>
                )
              })}
            </g>
          ))}
          {box && (
            <rect
              x={Math.min(box.a[0], box.b[0])}
              y={Math.min(box.a[1], box.b[1])}
              width={Math.abs(box.a[0] - box.b[0])}
              height={Math.abs(box.a[1] - box.b[1])}
              fill="#ffffff1a"
              stroke="white"
              strokeWidth="2"
              strokeDasharray="6 4"
            />
          )}
          {throws.map((e, i) => {
            const fade = e !== focus && /Smoke/.test(e.Weapon) ? clamp((e.Land + 0.8 - time) / 0.5, 1) : 1
            if (!fade) return null
            return (
              <polyline
                key={i}
                data-weapon={e.Weapon}
                points={e.Path!.map(xy).join(' ')}
                fill="none"
                stroke={focus === e ? '#fafafa' : r.Players.indexOf(e.Player) < r.CT ? ct : tt}
                strokeDasharray="7 6"
                strokeWidth={focus === e ? 4 : 2.5}
                opacity={focus === e ? 1 : 0.72 * fade}
              />
            )
          })}
          {strokes.map((s, i) => (
            <Drawing key={i} s={s} />
          ))}
          {draft && <Drawing s={draft} />}
        </svg>
        {throws.map((e, i) => {
          const p = xy(focus === e ? e.Path!.at(-1)! : flight(e, time))
          const progress = time >= e.Land ? 1 : 0
          const Icon = utilityIcon(e.Weapon)
          return (
            <button
              key={i}
              className={
                'util ' +
                (focus === e ? 'focused ' : '') +
                (progress === 1 && Icon === Cloud ? 'smoke' : progress === 1 && Icon === Flame ? 'fire' : '')
              }
              style={{ ...style(p), pointerEvents: interactive ? 'auto' : 'none' }}
              title={e.Player + ' · ' + e.Weapon}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => inspect(e)}
            >
              <Icon size={13} />
              {layers.timers && progress === 1 && time < expiry(e) && (Icon === Cloud || Icon === Flame) && (
                <small className="util-clock" title="Estimated seconds remaining">
                  ~{Math.ceil(expiry(e) - time)}s
                </small>
              )}
            </button>
          )
        })}
        {focus?.Path && <div className="origin" style={style(xy(focus.Path[0]))} />}
        {!f.Carrier && f.Bomb.some(Boolean) && (
          <div className="ground" style={style(xy(f.Bomb))}>
            <img src="./icons/bomb.svg" />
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
              data-slot={i}
              aria-pressed={selected === i}
              className={'dot ' + (alive ? '' : 'dead ') + (active ? 'selected ' : '') + (hovered === i ? 'preview' : '')}
              style={{ ...style(pt), color: team, pointerEvents: interactive ? 'auto' : 'none' }}
              onClick={(e) => { if (e.detail === 0) select(i) }}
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
                  {f.Carrier === r.Players[i] && <img src="./icons/bomb.svg" />}
                  {r.Players[i]}
                </span>
              )}
              {recent[i]?.HP > p.HP && <small className="hp-loss">−{recent[i].HP - p.HP}</small>}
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
