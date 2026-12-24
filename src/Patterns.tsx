import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import {
  ArrowUpRight,
  Bomb,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Crosshair,
  Flame,
  Layers,
  ListPlus,
  MapPin,
  Radar,
  Route,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react'
import maps from './maps.json'
import { clock, mapName, type Moment, type Vec } from './model'
import {
  buildHeatmap,
  findPatterns,
  throwTiming,
  patternSeconds,
  fromRadar,
  grenadePath,
  HEAT_SIZE,
  indexPatterns,
  RADAR_SIZE,
  toRadar,
  type Area,
  type GrenadeThrow,
  type HeatMode,
  type PatternClip,
  type PatternGroup,
  type RadarMeta,
  type Side,
} from './patternEngine'
import './patterns.css'
import Habits from './HabitsPanel'
import Analyst from './Analyst'
import { modes, type Mode } from './habits'

export type PatternsProps = {
  brief?: boolean
  clips: PatternClip[]
  current: number
  time: number
  onJump: (index: number, time: number, event?: Moment) => void
  onOverlay: (indexes: number[]) => void
  onQueue: (items: { index: number; time: number; until?: number }[]) => void
  focus: Moment | null
}

type Endpoint = 'origin' | 'landing' | 'through'
type Areas = Record<Endpoint, Area | null>
type PointPair = [Vec, Vec]
type Heatmap = ReturnType<typeof buildHeatmap>

const EMPTY_AREAS: Areas = { origin: null, landing: null, through: null }
const MODES: [HeatMode, string][] = [
  ['positions', 'Positions'],
  ['kills', 'Kills'],
  ['deaths', 'Deaths'],
]
const GROUPS_PER_PAGE = 4
const THROWS_PER_PAGE = 6
const OVERLAY_LIMIT = 8
const AREA_RADIUS = 34
const AREA_COLORS = { origin: '#eeeeef', landing: '#ffb254', through: '#89cafa' }
const TOLERANCES = [
  [65, 'Tight'],
  [110, 'Standard'],
  [180, 'Broad'],
] as const
const HEAT_COLORS = [
  [57, 134, 255],
  [39, 219, 211],
  [183, 251, 100],
  [255, 195, 79],
  [255, 101, 69],
]
const formatNumber = (n: number) => n.toLocaleString()
const formatTime = (time: number) => clock(Math.round(time * 10) / 10) + '.' + (Math.round(time * 10) % 10)
const clipPoint = (value: number) => Math.min(RADAR_SIZE, Math.max(0, value))
const grenadeName = (weapon: string) => weapon.replace(/ Grenade$/, '')

function GrenadeIcon({ weapon }: { weapon: string }) {
  const Icon = /Smoke/i.test(weapon)
    ? Cloud
    : /Flash/i.test(weapon)
      ? Sun
      : /Molotov|Incendiary/i.test(weapon)
        ? Flame
        : Bomb
  return <Icon size={15} aria-hidden="true" />
}

function seedAreas(focus: Moment | null, meta: RadarMeta | undefined): Areas {
  const path = grenadePath(focus)
  if (!path || !meta) return EMPTY_AREAS
  const radius = 145 / meta.scale
  return {
    through: null,
    origin: { kind: 'circle', center: toRadar(path[0], meta), radius },
    landing: { kind: 'circle', center: toRadar(path.at(-1)!, meta), radius },
  }
}

function worldArea(area: Area | null, meta: RadarMeta | undefined): Area | null {
  if (!area || !meta) return null
  return area.kind === 'circle'
    ? { kind: 'circle', center: fromRadar(area.center, meta), radius: area.radius * meta.scale }
    : { kind: 'box', a: fromRadar(area.a, meta), b: fromRadar(area.b, meta) }
}

function drawHeat(ctx: CanvasRenderingContext2D, heat: Heatmap) {
  const data = ctx.createImageData(HEAT_SIZE, HEAT_SIZE)
  const kernel = [1, 4, 6, 4, 1]
  const smoothed = new Float32Array(heat.bins.length)
  const horizontal = new Float32Array(heat.bins.length)
  let peak = 0
  for (let y = 0; y < HEAT_SIZE; y++) {
    for (let x = 0; x < HEAT_SIZE; x++) {
      for (let offset = -2; offset <= 2; offset++) {
        const col = x + offset
        if (col >= 0 && col < HEAT_SIZE)
          horizontal[y * HEAT_SIZE + x] += heat.bins[y * HEAT_SIZE + col] * kernel[offset + 2]
      }
    }
  }
  for (let y = 0; y < HEAT_SIZE; y++) {
    for (let x = 0; x < HEAT_SIZE; x++) {
      let sum = 0
      for (let offset = -2; offset <= 2; offset++) {
        const row = y + offset
        if (row >= 0 && row < HEAT_SIZE) sum += horizontal[row * HEAT_SIZE + x] * kernel[offset + 2]
      }
      smoothed[y * HEAT_SIZE + x] = sum
      peak = Math.max(peak, sum)
    }
  }
  if (!peak) return
  for (let i = 0; i < smoothed.length; i++) {
    if (!smoothed[i]) continue
    const level = Math.sqrt(smoothed[i] / peak)
    const scaled = level * (HEAT_COLORS.length - 1)
    const band = Math.min(HEAT_COLORS.length - 2, Math.floor(scaled))
    for (let channel = 0; channel < 3; channel++) {
      const a = HEAT_COLORS[band][channel]
      const b = HEAT_COLORS[band + 1][channel]
      data.data[i * 4 + channel] = a + (b - a) * (scaled - band)
    }
    data.data[i * 4 + 3] = 235 * Math.min(1, level * 2.4)
  }
  ctx.putImageData(data, 0, 0)
}

function drawThrow(
  ctx: CanvasRenderingContext2D,
  row: GrenadeThrow,
  meta: RadarMeta,
  emphasis: 'background' | 'group' | 'selected',
) {
  const path = row.path.map((point) => toRadar(point, meta))
  ctx.strokeStyle = emphasis === 'selected' ? '#ffffff' : emphasis === 'group' ? '#eeeeef' : '#9aafbe'
  ctx.lineWidth = emphasis === 'selected' ? 5 : 3
  ctx.globalAlpha = emphasis === 'selected' ? 1 : emphasis === 'group' ? 0.38 : 0.23
  ctx.beginPath()
  ctx.moveTo(...path[0])
  for (const point of path.slice(1)) ctx.lineTo(...point)
  ctx.stroke()
  if (emphasis === 'background') return
  const radius = emphasis === 'selected' ? 10 : 6
  const [x, y] = path[0]
  ctx.strokeStyle = AREA_COLORS.origin
  ctx.strokeRect(x - radius, y - radius, radius * 2, radius * 2)
  ctx.fillStyle = AREA_COLORS.landing
  ctx.beginPath()
  ctx.arc(...path.at(-1)!, radius, 0, Math.PI * 2)
  ctx.fill()
}

const percent = (value: number) => (value / RADAR_SIZE) * 100 + '%'

function AreaMark({ area, endpoint, draft }: { area: Area; endpoint: Endpoint; draft?: boolean }) {
  const [x, y] =
    area.kind === 'circle'
      ? [area.center[0] - area.radius, area.center[1] - area.radius]
      : [Math.min(area.a[0], area.b[0]), Math.min(area.a[1], area.b[1])]
  const [width, height] =
    area.kind === 'circle'
      ? [area.radius * 2, area.radius * 2]
      : [Math.abs(area.a[0] - area.b[0]), Math.abs(area.a[1] - area.b[1])]
  return (
    <span
      aria-hidden="true"
      className={'pf-area-mark' + (draft ? ' pf-draft' : '')}
      style={{
        left: percent(x),
        top: percent(y),
        width: percent(width),
        height: percent(height),
        borderColor: AREA_COLORS[endpoint],
        color: AREA_COLORS[endpoint],
        borderRadius: area.kind === 'circle' ? '50%' : 3,
      }}
    />
  )
}

function PatternRadar({
  allPaths,
  map,
  meta,
  areas,
  endpoint,
  onArea,
  groups,
  group,
  selected,
  heat,
}: {
  allPaths: boolean
  map: string
  meta: RadarMeta | undefined
  areas: Areas
  endpoint: Endpoint | null
  onArea: (area: Area) => void
  groups: PatternGroup[]
  group: PatternGroup | undefined
  selected: GrenadeThrow | undefined
  heat: Heatmap | null
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pointer = useRef<{ id: number; start: Vec } | null>(null)
  const keyboardStart = useRef<Vec | null>(null)
  const [draft, setDraft] = useState<PointPair | null>(null)
  const [cursor, setCursor] = useState<Vec | null>(null)
  const [missingImage, setMissingImage] = useState(false)

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx || !meta) return
    ctx.resetTransform()
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    if (heat) {
      drawHeat(ctx, heat)
      return
    }
    ctx.scale(ctx.canvas.width / RADAR_SIZE, ctx.canvas.height / RADAR_SIZE)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    for (const item of allPaths ? groups : groups.slice(0, 20)) {
      if (item === group) continue
      if (allPaths) for (const row of item.throws) drawThrow(ctx, row, meta, 'background')
      else drawThrow(ctx, item.representative, meta, 'background')
    }
    for (const row of (allPaths ? group?.throws : group?.throws.slice(0, 24)) ?? []) {
      if (row !== selected) drawThrow(ctx, row, meta, 'group')
    }
    if (selected) drawThrow(ctx, selected, meta, 'selected')
    ctx.globalAlpha = 1
  }, [meta, heat, groups, group, selected, allPaths])

  function point(e: PointerEvent<HTMLDivElement>): Vec {
    const rect = e.currentTarget.getBoundingClientRect()
    return [
      clipPoint(((e.clientX - rect.left) * RADAR_SIZE) / rect.width),
      clipPoint(((e.clientY - rect.top) * RADAR_SIZE) / rect.height),
    ]
  }

  function commit(start: Vec, end: Vec) {
    const dx = Math.abs(start[0] - end[0])
    const dy = Math.abs(start[1] - end[1])
    const minSide = 8
    if (Math.hypot(dx, dy) < 14) {
      onArea({ kind: 'circle', center: end, radius: AREA_RADIUS })
    } else {
      const [x, y] = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]
      const [w, h] = [Math.max(dx, minSide) / 2, Math.max(dy, minSide) / 2]
      onArea({ kind: 'box', a: [x - w, y - h], b: [x + w, y + h] })
    }
    setDraft(null)
  }

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (!endpoint || event.target !== event.currentTarget) return
    const [x, y] = cursor ?? [RADAR_SIZE / 2, RADAR_SIZE / 2]
    const step = event.shiftKey ? 48 : 12
    const offsets: Record<string, Vec> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const offset = offsets[event.key]
    if (offset) {
      event.preventDefault()
      event.stopPropagation()
      const next: Vec = [clipPoint(x + offset[0]), clipPoint(y + offset[1])]
      setCursor(next)
      if (keyboardStart.current) setDraft([keyboardStart.current, next])
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      if (keyboardStart.current) {
        commit(keyboardStart.current, [x, y])
        keyboardStart.current = null
      } else if (event.shiftKey) {
        keyboardStart.current = [x, y]
        setCursor([x, y])
      } else {
        commit([x, y], [x, y])
      }
    }
  }

  return (
    <div
      className={'pf-radar' + (endpoint ? ' pf-picking' : '')}
      role={endpoint ? 'group' : 'img'}
      aria-label={
        mapName(map) +
        (endpoint
          ? ' radar. Use arrows to move, Enter to select, or Shift and Enter to start a box.'
          : ' analysis radar')
      }
      tabIndex={endpoint ? 0 : undefined}
      onFocus={() => setCursor([RADAR_SIZE / 2, RADAR_SIZE / 2])}
      onBlur={() => {
        setCursor(null)
        if (!pointer.current) setDraft(null)
        keyboardStart.current = null
      }}
      onKeyDown={keys}
      onPointerDown={(e) => {
        if (!endpoint || e.button !== 0 || pointer.current) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        keyboardStart.current = null
        setCursor(null)
        const start = point(e)
        pointer.current = { id: e.pointerId, start }
        setDraft([start, start])
      }}
      onPointerMove={(e) => {
        if (pointer.current?.id === e.pointerId) setDraft([pointer.current.start, point(e)])
      }}
      onPointerUp={(e) => {
        if (pointer.current?.id !== e.pointerId) return
        commit(pointer.current.start, point(e))
        pointer.current = null
      }}
      onLostPointerCapture={(e) => {
        if (pointer.current?.id !== e.pointerId) return
        pointer.current = null
        setDraft(null)
      }}
    >
      {meta && !missingImage && (
        <img
          src={'./radars/' + map + '.png'}
          alt=""
          draggable={false}
          onError={() => setMissingImage(true)}
        />
      )}
      {(!meta || missingImage) && <span className="pf-map-unavailable">Radar image unavailable</span>}
      <canvas
        ref={canvas}
        width={heat ? HEAT_SIZE : 768}
        height={heat ? HEAT_SIZE : 768}
        aria-hidden="true"
      />
      {Object.entries(areas).map(
        ([key, area]) => area && <AreaMark key={key} endpoint={key as Endpoint} area={area} />,
      )}
      {endpoint && draft && (
        <AreaMark endpoint={endpoint} area={{ kind: 'box', a: draft[0], b: draft[1] }} draft />
      )}
      {endpoint && cursor && (
        <Crosshair
          size={16}
          className="pf-cursor"
          style={{ left: percent(cursor[0]), top: percent(cursor[1]) }}
        />
      )}
    </div>
  )
}

function Pager({
  page,
  pages,
  change,
  label,
}: {
  page: number
  pages: number
  change: (page: number) => void
  label: string
}) {
  if (pages <= 1) return null
  return (
    <div className="pf-pager">
      <button
        type="button"
        aria-label={'Previous ' + label + ' page'}
        disabled={page === 0}
        onClick={() => change(page - 1)}
      >
        <ChevronLeft size={15} />
      </button>
      <span>
        {page + 1} / {pages}
      </span>
      <button
        type="button"
        aria-label={'Next ' + label + ' page'}
        disabled={page + 1 === pages}
        onClick={() => change(page + 1)}
      >
        <ChevronRight size={15} />
      </button>
    </div>
  )
}

function ThrowDetails({
  group,
  timing,
  cutoff,
  setCutoff,
  selected,
  current,
  onSelect,
  onJump,
  onQueue,
  onOverlay,
}: {
  group: PatternGroup
  timing: ReturnType<typeof throwTiming>
  cutoff: number
  setCutoff: (seconds: number) => void
  selected: GrenadeThrow | undefined
  current: number
  onSelect: (row: GrenadeThrow) => void
} & Pick<PatternsProps, 'onJump' | 'onQueue' | 'onOverlay'>) {
  const [page, setPage] = useState(0)
  const indexes = [...new Set(group.throws.map(({ clip }) => clip.index))]
  const overlays = indexes.filter((index) => index !== current).slice(0, OVERLAY_LIMIT)
  const pages = Math.ceil(group.throws.length / THROWS_PER_PAGE)
  const visiblePage = Math.min(page, pages - 1)
  const pageRows = group.throws.slice(visiblePage * THROWS_PER_PAGE, (visiblePage + 1) * THROWS_PER_PAGE)
  const decisions = group.wins + group.losses
  const remaining = timing.late.length + timing.absent.length
  const intervals = [0, 5, 10, 15, 20, 30, 45, 60, 90]
  const hits = [...timing.early, ...timing.late]
  const bins = intervals.map((start, i) =>
    hits.filter((h) => h.time >= start && h.time < (intervals[i + 1] ?? Infinity)),
  )
  const peak = Math.max(1, ...bins.map((bin) => bin.length))

  return (
    <section className="pf-details" aria-label="Selected pattern">
      <div className="pf-detail-head">
        <div>
          <strong>
            <GrenadeIcon weapon={group.representative.event.Weapon} />{' '}
            {grenadeName(group.representative.event.Weapon)} throws
          </strong>
          <span>
            {group.demos} {group.demos === 1 ? 'demo' : 'demos'} · {formatTime(group.first)}
            {group.last !== group.first && '–' + formatTime(group.last)}
          </span>
        </div>
        <div className="pf-outcome" title="Round outcomes, counted once per throwing side in each round">
          <strong>{decisions ? Math.round((group.wins / decisions) * 100) + '% wins' : 'No outcomes'}</strong>
          {decisions > 0 && (
            <span>
              {group.wins} won · {group.losses} lost
            </span>
          )}
        </div>
      </div>
      <div className="pf-detail-actions">
        <button
          type="button"
          title="Queue every throw in this pattern"
          onClick={() =>
            onQueue(group.throws.map(({ clip, event }) => ({ index: clip.index, time: event.Time })))
          }
        >
          <ListPlus size={15} /> Queue {group.throws.length}
        </button>
        <button
          type="button"
          title="Overlay up to eight other matching rounds"
          disabled={!overlays.length}
          onClick={() => onOverlay(overlays)}
        >
          <Layers size={15} /> Overlay {overlays.length || ''}
        </button>
      </div>
      <details className="pf-timing">
        <summary>
          First throw timing · {timing.late.length} late after {clock(115 - cutoff)}
        </summary>
        <div className="pf-bins" aria-label="First matching throw by elapsed seconds">
          {bins.map((bin, i) => {
            const label = intervals[i] + 's' + (i === bins.length - 1 ? '+' : '')
            const range = intervals[i + 1] ? label + ' to under ' + intervals[i + 1] + 's' : label
            return (
              <button
                type="button"
                key={label}
                disabled={!bin.length}
                title={range + ' · ' + bin.length + ' rounds'}
                onClick={() => onQueue(bin)}
              >
                <span>{bin.length}</span>
                <i style={{ height: Math.round((30 * bin.length) / peak) }} />
                <span>{label}</span>
              </button>
            )
          })}
        </div>
        <label>
          Cutoff{' '}
          <input
            type="range"
            min="1"
            max="114"
            value={cutoff}
            onChange={(e) => setCutoff(+e.target.value)}
            aria-label="Throw cutoff in seconds"
          />
          <strong>
            {clock(115 - cutoff)} · +{cutoff}s
          </strong>
        </label>
        <p>
          {remaining
            ? timing.late.length +
              ' of ' +
              remaining +
              ' eligible rounds still live without a match at the cutoff had one later (' +
              Math.round((100 * timing.late.length) / remaining) +
              '%).'
            : 'No eligible rounds remained without this throw at the cutoff.'}
        </p>
        <div className="pf-timing-actions">
          {(
            [
              ['By cutoff', timing.early],
              ['Late', timing.late],
              ['No match', timing.absent],
            ] as const
          ).map(([label, hits]) => (
            <button
              type="button"
              key={label}
              disabled={!hits.length}
              onClick={() => onQueue(hits)}
              title={'Review rounds · ' + label}
            >
              {label} · {hits.length}
            </button>
          ))}
        </div>
        <small>
          Full rounds, ignoring the search time window. First throw similar to the highlighted path per round.
          Select a team to isolate its throws. No match opens at the cutoff. Excluded from the rate:{' '}
          {timing.ended} ended early · {timing.unknown} uncertain.
        </small>
      </details>
      <div className="pf-throws" aria-label="Matching throws">
        {pageRows.map((row) => {
          const { clip, event, actor } = row
          return (
            <div key={row.key} className={'pf-throw' + (selected === row ? ' pf-throw-active' : '')}>
              <button
                type="button"
                aria-pressed={selected === row}
                onClick={() => onSelect(row)}
                title={actor?.team}
              >
                <span className={'pf-side ' + (actor ? 'pf-' + actor.side.toLowerCase() : '')}>
                  {actor?.side ?? '–'}
                </span>
                <strong>{event.Player || 'Unknown player'}</strong>
                <span className="pf-clip-label">
                  D{clip.demo} · R{clip.n + 1}
                </span>
                <time>{formatTime(event.Time)}</time>
              </button>
              <button
                type="button"
                className="pf-jump"
                aria-label={
                  'Jump to ' +
                  event.Player +
                  ' in demo ' +
                  clip.demo +
                  ', round ' +
                  (clip.n + 1) +
                  ', at ' +
                  formatTime(event.Time)
                }
                title="Jump to throw"
                onClick={() => onJump(clip.index, event.Time, event)}
              >
                <ArrowUpRight size={16} />
              </button>
            </div>
          )
        })}
      </div>
      <Pager page={visiblePage} pages={pages} change={setPage} label="throw" />
    </section>
  )
}

function HeatDetails({ heat, mode }: { heat: Heatmap | null; mode: HeatMode }) {
  const descriptions = {
    positions:
      'Living players are sampled once per second after freeze time. Hotter areas show where players spent more time.',
    kills: 'Each kill is plotted at the attacker’s last recorded position at the time of the kill.',
    deaths: 'Each death is plotted at the victim’s last recorded position at the time of death.',
  }
  return (
    <section className="pf-heat-details" aria-label="Heatmap statistics">
      <div className="pf-results-head">
        <strong>{MODES.find(([key]) => key === mode)?.[1]}</strong>
      </div>
      <dl>
        <div>
          <dt>
            {mode === 'positions'
              ? 'Position samples'
              : mode === 'kills'
                ? 'Kills plotted'
                : 'Deaths plotted'}
          </dt>
          <dd>{formatNumber(heat?.total ?? 0)}</dd>
        </div>
        <div>
          <dt>Rounds with data</dt>
          <dd>
            {heat?.contributingRounds ?? 0}
            <span> / {heat?.eligibleRounds ?? 0}</span>
          </dd>
        </div>
        <div>
          <dt>Peak per cell</dt>
          <dd>{formatNumber(heat?.peak ?? 0)}</dd>
        </div>
      </dl>
      <div className="pf-legend">
        <span>Lower density</span>
        <i />
        <span>Higher density</span>
      </div>
      <p>{descriptions[mode]} The color scale adjusts to the current filters.</p>
      {!heat && <p>Radar coordinates are unavailable for this map.</p>}
      {heat?.total === 0 && <p>No data in this window. Try widening the time range or clearing a filter.</p>}
    </section>
  )
}

function MapPatterns({
  brief,
  clips,
  current,
  time,
  focus,
  onJump,
  onQueue,
  onOverlay,
  map,
  onMap,
  availableMaps,
}: PatternsProps & {
  map: string
  availableMaps: string[]
  onMap: (map: string) => void
}) {
  const meta = maps[map as keyof typeof maps]
  const index = useMemo(() => indexPatterns(clips, map), [clips, map])
  const reference = focus?.Kind === 'Utility' && clips[current]?.game.Map === map ? focus : null
  const [tab, setTab] = useState<'grenades' | 'heat' | 'analyst' | Mode>(brief ? 'analyst' : 'grenades')
  const [reset, clear] = useState(0)
  const [heatMode, setHeatMode] = useState<HeatMode>('positions')
  const [weapon, setWeapon] = useState(reference?.Weapon ?? '')
  const [areas, setAreas] = useState<Areas>(() => seedAreas(reference, meta))
  const [endpoint, setEndpoint] = useState<Endpoint | null>(null)
  const [tolerance, setTolerance] = useState(110)
  const [cutoff, setCutoff] = useState(15)
  const [allPaths, setAllPaths] = useState(false)
  const [team, setTeam] = useState('')
  const [side, setSide] = useState<Side | ''>('')
  const [player, setPlayer] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [groupId, setGroupId] = useState<string | null>(null)
  const [throwId, setThrowId] = useState<string | null>(null)
  const [groupPage, setGroupPage] = useState(0)
  const previousReference = useRef(reference)

  useEffect(() => {
    if (previousReference.current === reference) return
    previousReference.current = reference
    if (!reference || brief) return
    setTab('grenades')
    setWeapon(reference.Weapon)
    setAreas(seedAreas(reference, meta))
    setEndpoint(null)
    setGroupId(null)
    setThrowId(null)
    setGroupPage(0)
  }, [reference, meta])

  const parsedStart = patternSeconds(start, 0)
  const parsedEnd = patternSeconds(end, index.duration)
  const invalidTime = parsedStart === null || parsedEnd === null
  const from = invalidTime ? 1 : parsedStart
  const to = invalidTime ? 0 : parsedEnd
  const query = useMemo(() => ({ from, to, team, side, player }), [from, to, team, side, player])
  const heatQuery = useDeferredValue(query)
  const grenadeQuery = useMemo(
    () => ({
      ...query,
      weapon,
      origin: worldArea(areas.origin, meta),
      landing: worldArea(areas.landing, meta),
      through: worldArea(areas.through, meta),
      tolerance,
    }),
    [query, weapon, areas, meta, tolerance],
  )
  const grenades = useMemo(
    () => (tab === 'grenades' ? findPatterns(index, grenadeQuery) : null),
    [tab, index, grenadeQuery],
  )
  const heat = useMemo(
    () => (tab === 'heat' && meta ? buildHeatmap(index, heatQuery, heatMode, meta) : null),
    [tab, index, heatQuery, heatMode, meta],
  )
  const groups = useMemo(() => {
    if (!grenades) return []
    const focusGroup =
      reference && grenades.groups.find((group) => group.throws.some(({ event }) => event === reference))
    return focusGroup && focusGroup !== grenades.groups[0]
      ? [focusGroup, ...grenades.groups.filter((group) => group !== focusGroup)]
      : grenades.groups
  }, [grenades, reference])
  const group = groups.find(({ id }) => id === groupId) ?? groups[0]
  const selected =
    group?.throws.find(({ key }) => key === throwId) ??
    group?.throws.find(({ event }) => event === reference) ??
    group?.representative
  const timing = useMemo(
    () => (selected ? throwTiming(index, grenadeQuery, selected, cutoff) : null),
    [selected, index, grenadeQuery, cutoff],
  )
  const pages = Math.max(1, Math.ceil(groups.length / GROUPS_PER_PAGE))
  const page = Math.min(groupPage, pages - 1)
  const visibleGroups = groups.slice(page * GROUPS_PER_PAGE, (page + 1) * GROUPS_PER_PAGE)
  const shownWeapons = weapon && !index.weapons.includes(weapon) ? [...index.weapons, weapon] : index.weapons

  function setArea(area: Area) {
    if (endpoint) setAreas((prev) => ({ ...prev, [endpoint]: area }))
    setGroupPage(0)
  }

  function clearFilters() {
    clear((n) => n + 1)
    setTeam('')
    setSide('')
    setPlayer('')
    setStart('')
    setEnd('')
    setGroupPage(0)
    if (tab === 'grenades') {
      setWeapon('')
      setAreas(EMPTY_AREAS)
      setCutoff(15)
      setAllPaths(false)
      setEndpoint(null)
      setTolerance(110)
      setGroupId(null)
      setThrowId(null)
    }
  }

  return (
    <div className={brief ? 'pf pf-brief' : 'pf'}>
      <div className="pf-top">
        {!brief && (
          <div className="pf-tabs" role="group" aria-label="Analysis mode">
            <button type="button" aria-pressed={tab === 'grenades'} onClick={() => setTab('grenades')}>
              <Route size={16} /> Grenades
            </button>
            <button type="button" aria-pressed={tab === 'heat'} onClick={() => setTab('heat')}>
              <Flame size={16} /> Heatmaps
            </button>
            {modes.map((mode) => (
              <button type="button" key={mode} aria-pressed={tab === mode} onClick={() => setTab(mode)}>
                {mode}
              </button>
            ))}
            <button type="button" aria-pressed={tab === 'analyst'} onClick={() => setTab('analyst')}>
              Analyst
            </button>
          </div>
        )}
        <div className="pf-top-right">
          <label className="pf-map-select">
            <MapPin size={14} />
            <select aria-label="Map" value={map} onChange={(e) => onMap(e.target.value)}>
              {availableMaps.map((name) => (
                <option key={name} value={name}>
                  {mapName(name)}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="pf-reset" onClick={clearFilters}>
            Reset filters
          </button>
        </div>
      </div>

      <div className="pf-filters" onChange={() => setGroupPage(0)}>
        <label>
          <span>Side</span>
          <select value={side} onChange={(e) => setSide(e.target.value as Side | '')}>
            <option value="">Both sides</option>
            <option value="CT">CT</option>
            <option value="T">T</option>
          </select>
        </label>
        <label>
          <span>Team</span>
          <select value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">All teams</option>
            {index.teams.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Player</span>
          <select value={player} onChange={(e) => setPlayer(e.target.value)}>
            <option value="">All players</option>
            {index.players.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        {tab === 'grenades' && (
          <label>
            <span>Grenade type</span>
            <select value={weapon} onChange={(e) => setWeapon(e.target.value)}>
              <option value="">All grenades</option>
              {shownWeapons.map((name) => (
                <option key={name} value={name}>
                  {grenadeName(name)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="pf-time">
          <span>Elapsed seconds or 1:55 clock</span>
          <div>
            <input
              aria-label="Start time in seconds or round clock"
              aria-invalid={parsedStart === null}
              placeholder="0"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
            <span>–</span>
            <input
              aria-label="End time in seconds or round clock"
              aria-invalid={parsedEnd === null}
              placeholder={String(Math.ceil(index.duration))}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
            <button
              type="button"
              aria-label="Search within five seconds of the playhead"
              title="Use playhead ±5 seconds"
              disabled={clips[current]?.game.Map !== map}
              onClick={() => {
                setStart(String(Math.max(0, Math.round(time - 5))))
                setEnd(String(Math.round(time + 5)))
                setGroupPage(0)
              }}
            >
              <Clock size={15} />
            </button>
          </div>
        </div>
      </div>
      {from > to && (
        <p className="pf-note" role="status">
          {invalidTime
            ? 'Use seconds after freeze or a countdown from 1:55 to 0:00.'
            : 'Start must precede end. For example, 1:43 to 1:41 equals 12 to 14 seconds.'}
        </p>
      )}

      {tab === 'analyst' ? (
        <Analyst
          key={JSON.stringify([reset, heatQuery])}
          filters={heatQuery}
          {...{ map, index, onQueue, onJump }}
        />
      ) : tab !== 'grenades' && tab !== 'heat' ? (
        <Habits
          key={tab + reset}
          mode={tab}
          filters={heatQuery}
          {...{ map, meta, index, current, onQueue, onJump, onOverlay }}
        />
      ) : (
        <div className="pf-workspace">
          <section className="pf-map" aria-label="Radar controls">
            <div className="pf-map-bar">
              {tab === 'grenades' ? (
                <>
                  <div className="pf-area-controls" aria-label="Area filters" role="group">
                    {(['origin', 'through', 'landing'] as const).map((key) => (
                      <div
                        key={key}
                        className={
                          'pf-area-control pf-area-' + key + (endpoint === key ? ' pf-area-active' : '')
                        }
                      >
                        <button
                          type="button"
                          aria-pressed={endpoint === key}
                          disabled={!meta}
                          onClick={() => setEndpoint(endpoint === key ? null : key)}
                        >
                          {key === 'origin' ? (
                            <Crosshair size={14} />
                          ) : key === 'through' ? (
                            <Route size={14} />
                          ) : (
                            <MapPin size={14} />
                          )}
                          {key === 'origin' ? 'Origin' : key === 'through' ? 'Passes through' : 'Landing'}
                          {areas[key] && <i />}
                        </button>
                        {areas[key] && (
                          <button
                            type="button"
                            aria-label={'Clear ' + key + ' area'}
                            onClick={() => setAreas((prev) => ({ ...prev, [key]: null }))}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <label
                    className="pf-tolerance"
                    title="Distance tolerance for grouping similar flight paths"
                  >
                    <SlidersHorizontal size={14} />
                    <select
                      aria-label="Path similarity"
                      value={tolerance}
                      onChange={(e) => {
                        setTolerance(Number(e.target.value))
                        setGroupPage(0)
                      }}
                    >
                      {TOLERANCES.map(([value, name]) => (
                        <option key={value} value={value}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <div className="pf-heat-modes" role="group" aria-label="Heatmap type">
                  {MODES.map(([key, name]) => (
                    <button
                      type="button"
                      aria-pressed={heatMode === key}
                      key={key}
                      onClick={() => setHeatMode(key)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <PatternRadar
              allPaths={allPaths}
              key={tab === 'grenades' ? (endpoint ?? 'grenades') : 'heat'}
              map={map}
              meta={meta}
              areas={tab === 'grenades' ? areas : EMPTY_AREAS}
              endpoint={tab === 'grenades' ? endpoint : null}
              onArea={setArea}
              groups={groups}
              group={group}
              selected={selected}
              heat={heat}
            />
            {tab === 'grenades' && (
              <div className="pf-radar-foot">
                <label>
                  <input type="checkbox" checked={allPaths} onChange={(e) => setAllPaths(e.target.checked)} />{' '}
                  All paths ({grenades?.total ?? 0})
                </label>
                {endpoint ? (
                  <span>
                    {endpoint === 'through'
                      ? 'Click or drag to find any flight path crossing this area in 2D.'
                      : 'Click for a circle or drag to mark the ' + endpoint + ' area.'}
                  </span>
                ) : (
                  <>
                    <span>
                      <i className="pf-origin-dot" /> Throw origin
                    </span>
                    <span>
                      <i className="pf-landing-dot" /> Landing point
                    </span>
                  </>
                )}
              </div>
            )}
          </section>

          {grenades ? (
            <div className="pf-results">
              <div className="pf-results-head">
                <div>
                  <strong>
                    {formatNumber(groups.length)} {groups.length === 1 ? 'pattern' : 'patterns'}
                  </strong>
                  <span aria-live="polite">
                    {formatNumber(grenades.total)} {grenades.total === 1 ? 'throw' : 'throws'} in{' '}
                    {grenades.matchingRounds} of {grenades.eligibleRounds} eligible rounds
                  </span>
                </div>
                <Pager page={page} pages={pages} change={setGroupPage} label="pattern" />
              </div>
              {groups.length ? (
                <>
                  <div className="pf-groups" aria-label="Grenade patterns">
                    {visibleGroups.map((item) => {
                      const name = grenadeName(item.representative.event.Weapon)
                      return (
                        <button
                          type="button"
                          key={item.id}
                          aria-pressed={item === group}
                          onClick={() => {
                            setGroupId(item.id)
                            setThrowId(null)
                          }}
                        >
                          <span className="pf-grenade-icon">
                            <GrenadeIcon weapon={name} />
                          </span>
                          <span>
                            <strong>{name}</strong>
                            <small>
                              {item.throws.length} {item.throws.length === 1 ? 'throw' : 'throws'} ·{' '}
                              {item.demos} {item.demos === 1 ? 'demo' : 'demos'}
                            </small>
                          </span>
                          <span className="pf-rate" title="Rounds with this pattern / eligible rounds">
                            <strong>
                              {item.rounds}
                              <small> / {grenades.eligibleRounds}</small>
                            </strong>
                            <small>rounds</small>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  {group && timing && (
                    <ThrowDetails
                      timing={timing}
                      cutoff={cutoff}
                      setCutoff={setCutoff}
                      key={group.id}
                      group={group}
                      selected={selected}
                      current={current}
                      onSelect={(row) => setThrowId(row.key)}
                      onJump={onJump}
                      onQueue={onQueue}
                      onOverlay={onOverlay}
                    />
                  )}
                </>
              ) : (
                <div className="pf-empty">
                  <Radar size={24} />
                  <strong>No matching throws</strong>
                  <p>Clear an area or widen the time window to search more rounds.</p>
                </div>
              )}
              {grenades.missingPaths > 0 && (
                <p className="pf-note">
                  {grenades.missingPaths} {grenades.missingPaths === 1 ? 'throw has' : 'throws have'} no
                  complete path in this time window.
                </p>
              )}
            </div>
          ) : (
            <HeatDetails heat={heat} mode={heatMode} />
          )}
        </div>
      )}
    </div>
  )
}

export default function Patterns(props: PatternsProps) {
  const availableMaps = useMemo(() => [...new Set(props.clips.map(({ game }) => game.Map))], [props.clips])
  const [pickedMap, setMap] = useState('')
  const map = availableMaps.includes(pickedMap)
    ? pickedMap
    : (props.clips[props.current]?.game.Map ?? availableMaps[0])
  if (!map) return <p className="pf-empty">Load demo rounds to search for patterns.</p>
  return <MapPatterns key={map} {...props} map={map} availableMaps={availableMaps} onMap={setMap} />
}
