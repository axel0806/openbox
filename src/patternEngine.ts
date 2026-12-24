import type { Frame, Match, Moment, Round, Vec } from './model'

export type PatternClip = { game: Match; n: number }
export type Side = 'CT' | 'T'
export type Area = { kind: 'circle'; center: Vec; radius: number } | { kind: 'box'; a: Vec; b: Vec }
export type RadarMeta = { pos_x: number; pos_y: number; scale: number }
export type HeatMode = 'positions' | 'kills' | 'deaths'
export type Filters = { from: number; to: number; side: Side | ''; team: string; player: string }
export type GrenadeFilters = Filters & {
  weapon: string
  origin: Area | null
  landing: Area | null
  through?: Area | null
  tolerance: number
}

type Actor = { slot: number; side: Side; team: string }
type IndexedRound = {
  index: number
  n: number
  demo: number
  round: Round
  actors: Map<string, Actor>
}
type IndexedThrow = {
  key: string
  clip: IndexedRound
  event: Moment
  actor: Actor | undefined
  path: Vec[] | null
  shape: Vec[] | null
}
export type GrenadeThrow = IndexedThrow & { path: Vec[]; shape: Vec[] }
export type PatternGroup = {
  id: string
  representative: GrenadeThrow
  throws: GrenadeThrow[]
  rounds: number
  demos: number
  wins: number
  losses: number
  first: number
  last: number
}
export type PatternIndex = ReturnType<typeof indexPatterns>

const SIDES = ['CT', 'T'] as const
const SHAPE_POINTS = 9
export const RADAR_SIZE = 1024
export const HEAT_SIZE = 80

// Regulation clock counts down from 1:55. Elapsed seconds also cover post-plant play.
export function patternSeconds(value: string, fallback: number) {
  const raw = value.trim()
  if (!raw) return fallback
  const clock = /^0?([01]):([0-5]\d(?:\.\d+)?)$/.exec(raw)
  if (clock) {
    const elapsed = 115 - Number(clock[1]) * 60 - Number(clock[2])
    return elapsed >= 0 ? Math.round(elapsed * 1000) / 1000 : null
  }
  return /^(?:\d+\.?\d*|\.\d+)$/.test(raw) && Number.isFinite(Number(raw)) ? Number(raw) : null
}

const distanceSquared = (a: Vec, b: Vec) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
const validPoint = (p: Vec) => Number.isFinite(p[0]) && Number.isFinite(p[1])
export const toRadar = ([x, y]: Vec, m: RadarMeta): Vec => [(x - m.pos_x) / m.scale, (m.pos_y - y) / m.scale]
export const fromRadar = ([x, y]: Vec, m: RadarMeta): Vec => [x * m.scale + m.pos_x, m.pos_y - y * m.scale]

export function grenadePath(event: Moment | null): Vec[] | null {
  const path = event?.Path
  return event?.Kind === 'Utility' && path && path.length >= 2 && path.every(validPoint) ? path : null
}

function resample(path: Vec[]): Vec[] {
  const lengths = [0]
  for (let i = 1; i < path.length; i++)
    lengths.push(lengths[i - 1] + Math.sqrt(distanceSquared(path[i - 1], path[i])))
  const length = lengths.at(-1)!
  const shape = [path[0]]
  let segment = 1
  for (let i = 1; i < SHAPE_POINTS - 1; i++) {
    const target = (length * i) / (SHAPE_POINTS - 1)
    while (lengths[segment] < target) segment++
    const a = path[segment - 1]
    const b = path[segment]
    const t = (target - lengths[segment - 1]) / (lengths[segment] - lengths[segment - 1] || 1)
    shape.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  shape.push(path.at(-1)!)
  return shape
}

const shapes = new WeakMap<Moment, Vec[]>()

export function indexPatterns(clips: PatternClip[], map: string) {
  const rounds: IndexedRound[] = []
  const throws: IndexedThrow[] = []
  const demos = new Map<string, number>()
  const seen = new Map<string, Set<number>>()
  const teams = new Set<string>()
  const players = new Set<string>()
  const weapons = new Set<string>()
  let duration = 0

  clips.forEach(({ game, n }, index) => {
    const round = game.Rounds[n]
    if (game.Map !== map || !round) return
    let demo = demos.get(game.id)
    if (demo === undefined) {
      demo = demos.size + 1
      demos.set(game.id, demo)
      seen.set(game.id, new Set())
    }
    const included = seen.get(game.id)!
    if (included.has(n)) return
    included.add(n)
    const actors = new Map<string, Actor>()
    round.Players.forEach((name, slot) => {
      const side = Number(slot >= round.CT)
      if (name && !actors.has(name)) actors.set(name, { slot, side: SIDES[side], team: round.Teams[side] })
      if (name) players.add(name)
    })
    round.Teams.forEach((team) => {
      if (team) teams.add(team)
    })
    const clip = { index, n, demo, round, actors }
    rounds.push(clip)
    duration = Math.max(duration, round.Duration)
    round.Events?.forEach((event, i) => {
      if (event.Kind !== 'Utility') return
      if (event.Weapon) weapons.add(event.Weapon)
      const path = grenadePath(event)
      let shape = shapes.get(event)
      if (path && !shape) {
        shape = resample(path)
        shapes.set(event, shape)
      }
      throws.push({
        key: index + '/' + i,
        clip,
        event,
        actor: actors.get(event.Player),
        path,
        shape: shape ?? null,
      })
    })
  })

  const sorted = (values: Set<string>) => [...values].sort((a, b) => a.localeCompare(b))
  return {
    rounds,
    throws,
    duration,
    teams: sorted(teams),
    players: sorted(players),
    weapons: sorted(weapons),
  }
}

function actorMatches(actor: Actor | undefined, filters: Filters) {
  return (!filters.side || actor?.side === filters.side) && (!filters.team || actor?.team === filters.team)
}

function eligibleRounds(index: PatternIndex, filters: Filters) {
  return index.rounds.filter(({ round, actors }) => {
    if (filters.from > filters.to || round.Duration < filters.from) return false
    if (filters.player) {
      const actor = actors.get(filters.player)
      return !!actor && actorMatches(actor, filters)
    }
    return SIDES.some((side, i) => actorMatches({ side, team: round.Teams[i], slot: -1 }, filters))
  })
}

export function inArea(point: Vec, area: Area | null) {
  if (!area) return true
  if (area.kind === 'circle') return distanceSquared(point, area.center) <= area.radius ** 2
  return (
    point[0] >= Math.min(area.a[0], area.b[0]) &&
    point[0] <= Math.max(area.a[0], area.b[0]) &&
    point[1] >= Math.min(area.a[1], area.b[1]) &&
    point[1] <= Math.max(area.a[1], area.b[1])
  )
}

// Test entire segments so a narrow selection between two demo samples still matches.
export function crossesArea(path: Vec[], area?: Area | null) {
  if (!area) return true
  return path.some((b, i) => {
    if (inArea(b, area)) return true
    if (!i) return false
    const a = path[i - 1]
    if (area.kind === 'circle') {
      const dx = b[0] - a[0],
        dy = b[1] - a[1]
      const t = ((area.center[0] - a[0]) * dx + (area.center[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)
      return t > 0 && t < 1 && inArea([a[0] + t * dx, a[1] + t * dy], area)
    }
    let enter = 0,
      leave = 1
    for (const axis of [0, 1]) {
      const d = b[axis] - a[axis]
      const lo = Math.min(area.a[axis], area.b[axis]),
        hi = Math.max(area.a[axis], area.b[axis])
      if (!d) {
        if (a[axis] < lo || a[axis] > hi) return false
      } else {
        const x = (lo - a[axis]) / d,
          y = (hi - a[axis]) / d
        enter = Math.max(enter, Math.min(x, y))
        leave = Math.min(leave, Math.max(x, y))
      }
    }
    return enter <= leave
  })
}

function shapeDistance(a: Vec[], b: Vec[], tolerance: number) {
  const bound = tolerance ** 2
  let deviation = 0
  for (let i = 0; i < a.length; i++) {
    const delta = distanceSquared(a[i], b[i])
    const endpoint = i === 0 || i === a.length - 1
    if (delta > (endpoint ? bound : 4 * bound)) return Infinity
    deviation += delta
  }
  return deviation <= bound * a.length ? deviation : Infinity
}

function endpointCells(values: number[], tolerance: number) {
  const span = 2 * tolerance
  let keys = ['']
  for (const value of values) {
    const lo = Math.floor((value - tolerance) / span)
    const hi = Math.floor((value + tolerance) / span)
    keys = keys.flatMap((key) => (lo === hi ? [key + '/' + lo] : [key + '/' + lo, key + '/' + hi]))
  }
  return keys
}

export function findPatterns(index: PatternIndex, filters: GrenadeFilters) {
  const eligible = new Set(eligibleRounds(index, filters))
  const buckets = new Map<string, PatternGroup[]>()
  const groups: PatternGroup[] = []
  const matchingRounds = new Set<number>()
  const tolerance = Math.max(1, filters.tolerance)
  let total = 0
  let missingPaths = 0

  for (const row of index.throws) {
    const { clip, event, actor, path, shape } = row
    if (
      !eligible.has(clip) ||
      !Number.isFinite(event.Time) ||
      event.Time < 0 ||
      event.Time > clip.round.Duration ||
      event.Time < filters.from ||
      event.Time > filters.to ||
      (filters.weapon && event.Weapon !== filters.weapon) ||
      (filters.player && event.Player !== filters.player) ||
      !actorMatches(actor, filters)
    )
      continue
    if (!path || !shape) {
      missingPaths++
      continue
    }
    const start = path[0]
    const end = path.at(-1)!
    if (
      !inArea(start, filters.origin) ||
      !inArea(end, filters.landing) ||
      !crossesArea(path, filters.through)
    )
      continue
    total++
    matchingRounds.add(clip.index)
    const grenade = { ...row, path, shape }
    const values = [...start, ...end]
    let nearest: PatternGroup | undefined
    let best = Infinity
    for (const cell of endpointCells(values, tolerance)) {
      for (const group of buckets.get(event.Weapon + cell) ?? []) {
        const score = shapeDistance(shape, group.representative.shape, tolerance)
        if (score < best) {
          nearest = group
          best = score
        }
      }
    }
    if (nearest) {
      nearest.throws.push(grenade)
      nearest.first = Math.min(nearest.first, event.Time)
      nearest.last = Math.max(nearest.last, event.Time)
      continue
    }
    const group: PatternGroup = {
      id: row.key,
      representative: grenade,
      throws: [grenade],
      rounds: 0,
      demos: 0,
      wins: 0,
      losses: 0,
      first: event.Time,
      last: event.Time,
    }
    const key = event.Weapon + '/' + values.map((value) => Math.floor(value / (2 * tolerance))).join('/')
    const bucket = buckets.get(key)
    if (bucket) bucket.push(group)
    else buckets.set(key, [group])
    groups.push(group)
  }

  for (const group of groups) {
    const rounds = new Set<number>()
    const demos = new Set<number>()
    const outcomes = new Set<string>()
    for (const { clip, actor } of group.throws) {
      rounds.add(clip.index)
      demos.add(clip.demo)
      if (!actor || ![0, 1].includes(clip.round.Winner)) continue
      const key = clip.index + '/' + actor.side
      if (outcomes.has(key)) continue
      outcomes.add(key)
      if (SIDES[clip.round.Winner] === actor.side) group.wins++
      else group.losses++
    }
    group.rounds = rounds.size
    group.demos = demos.size
  }
  groups.sort((a, b) => b.rounds - a.rounds || b.throws.length - a.throws.length)
  return { groups, total, eligibleRounds: eligible.size, matchingRounds: matchingRounds.size, missingPaths }
}

// Keep the full round visible even when the analyst found the reference in a narrow window.
export function throwTiming(
  index: PatternIndex,
  filters: GrenadeFilters,
  reference: GrenadeThrow,
  cutoff: number,
) {
  const rounds = eligibleRounds(index, { ...filters, from: 0, to: index.duration })
  const first = new Map<number, number>()
  const uncertain = new Map<number, number>()
  for (const { clip, event, actor, path, shape } of index.throws) {
    if (event.Weapon !== reference.event.Weapon || (filters.player && event.Player !== filters.player))
      continue
    if (actor && !actorMatches(actor, filters)) continue
    // Discard known spatial mismatches even if a thrower or timestamp is missing.
    if (
      path &&
      (!inArea(path[0], filters.origin) ||
        !inArea(path.at(-1)!, filters.landing) ||
        !crossesArea(path, filters.through))
    )
      continue
    if (shape && shapeDistance(shape, reference.shape, Math.max(1, filters.tolerance)) === Infinity) continue
    const validTime = Number.isFinite(event.Time) && event.Time >= 0 && event.Time <= clip.round.Duration
    if (!path || !shape || !validTime || !actorMatches(actor, filters)) {
      uncertain.set(
        clip.index,
        Math.min(uncertain.get(clip.index) ?? Infinity, validTime ? event.Time : -Infinity),
      )
      continue
    }
    first.set(clip.index, Math.min(first.get(clip.index) ?? Infinity, event.Time))
  }
  const early: { index: number; time: number }[] = [],
    late: typeof early = [],
    absent: typeof early = []
  let unknown = 0,
    ended = 0
  for (const { index: id, round } of rounds) {
    const time = first.get(id)
    if (time === undefined && round.Duration <= cutoff) ended++
    else if ((uncertain.get(id) ?? Infinity) < (time ?? Infinity)) unknown++
    else if (time !== undefined && time <= cutoff) early.push({ index: id, time })
    else if (time !== undefined) late.push({ index: id, time })
    else absent.push({ index: id, time: cutoff })
  }
  return { early, late, absent, unknown, ended }
}

function frameAt(frames: Frame[], time: number) {
  let lo = 0
  let hi = frames.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (frames[mid].Time <= time) lo = mid + 1
    else hi = mid
  }
  return frames[Math.max(0, lo - 1)]
}

export function buildHeatmap(index: PatternIndex, filters: Filters, mode: HeatMode, meta: RadarMeta) {
  const bins = new Uint32Array(HEAT_SIZE ** 2)
  const rounds = eligibleRounds(index, filters)
  let contributingRounds = 0
  let total = 0
  let peak = 0
  function add(x: number, y: number) {
    const [u, v] = toRadar([x, y], meta)
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || v < 0 || u >= RADAR_SIZE || v >= RADAR_SIZE)
      return
    const col = Math.floor((u * HEAT_SIZE) / RADAR_SIZE)
    const row = Math.floor((v * HEAT_SIZE) / RADAR_SIZE)
    peak = Math.max(peak, ++bins[row * HEAT_SIZE + col])
    total++
  }

  for (const { round, actors } of rounds) {
    const before = total
    const frames = round.Frames
    if (!frames?.length) continue
    if (mode === 'positions') {
      const slots = [...actors].flatMap(([name, actor]) =>
        (!filters.player || name === filters.player) && actorMatches(actor, filters) ? [actor.slot] : [],
      )
      if (!slots.length) continue
      const start = Math.ceil(Math.max(frames[0].Time, filters.from))
      const end = Math.min(round.Duration, frames.at(-1)!.Time, filters.to)
      for (let time = start; time <= end; time++) {
        const frame = frameAt(frames, time)
        for (const slot of slots) {
          const player = frame.P[slot]
          if (player && player.HP > 0) add(player.X, player.Y)
        }
      }
    } else {
      for (const event of round.Events ?? []) {
        if (event.Kind !== 'Kill' || event.Time < filters.from || event.Time > filters.to) continue
        if (mode === 'kills' && event.Player === event.Victim) continue
        const name = mode === 'kills' ? event.Player : event.Victim
        const actor = actors.get(name)
        if (!actor || (filters.player && name !== filters.player) || !actorMatches(actor, filters)) continue
        const player = frameAt(frames, event.Time).P[actor.slot]
        if (player) add(player.X, player.Y)
      }
    }
    if (total > before) contributingRounds++
  }
  return { bins, total, peak, eligibleRounds: rounds.length, contributingRounds }
}
