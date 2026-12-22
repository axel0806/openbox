import { buy, frame, item, killFlags } from './model.ts'
import { lookupPlace, placeName } from './callouts.ts'
import type { Match, Moment, Round, Vec } from './model.ts'

export type Clip = { game: Match; n: number }
export type SearchResult = {
  index: number
  time: number
  until?: number
  reason: string
  score?: number
  moments?: number[]
}
type Side = 0 | 1
type Buy = ReturnType<typeof buy>
type EventKind =
  'kill' | 'death' | 'entry' | 'entry death' | 'trade' | 'traded death' | 'utility' | 'plant' | 'defuse'
type EventQuery = {
  kind: EventKind
  count: number
  weapon?: string
  site?: string
  headshot?: boolean
  special?: keyof typeof killFlags
}
type TimeLimit = { time: number; inclusive: boolean }
type SearchQuery = {
  player?: string
  team?: string
  side?: Side
  own?: Buy
  enemy?: Buy
  gun?: string
  events: EventQuery[]
  burst?: { count: number; seconds: number }
  alive?: [number, number]
  clutch?: boolean
  from?: TimeLimit
  to?: TimeLimit
  criteria: string[]
  issue?: string
}

const buys: [string, Buy][] = [
  ['full(?:[ -]buy)?', 'Full buy'],
  ['(?:half|light|partial)(?:[ -]buy)?', 'Half buy'],
  ['force(?:d)?(?:[ -]buy)?', 'Force buy'],
  ['(?:eco|save)(?:[ -]buy)?', 'Eco'],
  ['pistol(?:[ -](?:buy|round))?', 'Pistol'],
]
const weapons = [
  'AK-47',
  'M4A1-S',
  'M4A4',
  'AWP',
  'SSG 08|Scout',
  'AUG',
  'SG 553|SG 556',
  'FAMAS',
  'Galil AR|Galil',
  'SCAR-20',
  'G3SG1',
  'MAC-10',
  'MP9',
  'MP7',
  'MP5-SD',
  'UMP-45',
  'P90',
  'PP-Bizon|Bizon',
  'Nova',
  'XM1014',
  'MAG-7',
  'Sawed-Off',
  'M249',
  'Negev',
  'Desert Eagle|Deagle',
  'USP-S|USP',
  'Glock-18|Glock',
  'P2000',
  'P250',
  'Five-SeveN',
  'Tec-9',
  'CZ75 Auto|CZ75-Auto|CZ75A',
  'Dual Berettas|Dualies',
  'R8 Revolver|Revolver',
  'Zeus x27|Zeus',
]
const grenades = [
  'Smoke Grenade|Smoke',
  'Flashbang|Flash',
  'HE Grenade|High Explosive Grenade|HE|Frag Grenade',
  'Molotov|Molly',
  'Incendiary Grenade|Incendiary|Incend',
  'Decoy Grenade|Decoy',
]
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[–—−]/g, '-')
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const aliases = (groups: string[]) =>
  groups
    .flatMap((group) => group.split('|').map((name) => [normalize(name), group.split('|')[0]] as const))
    .sort(([a], [b]) => b.length - a.length)
const weaponAliases = aliases(weapons)
const utilityAliases = aliases(grenades)
const looseItem = (name: string) => normalize(name).replace(/[^a-z0-9]/g, '')
const canonicalItems = new Map(
  [...weaponAliases, ...utilityAliases].map(([alias, name]) => [looseItem(alias), item(name)]),
)
const itemKey = (name: string) => canonicalItems.get(looseItem(name)) ?? item(name)
const aliasPattern = (catalog: ReturnType<typeof aliases>) =>
  catalog.map(([alias]) => escape(alias).replace(/[ -]/g, '[ -]?')).join('|')
const weaponPattern = aliasPattern(weaponAliases)
const utilityPattern = aliasPattern(utilityAliases)
const buyPattern = buys.map(([pattern]) => pattern).join('|')
const findBuy = (value: string) => buys.find(([pattern]) => new RegExp(`^(?:${pattern})$`).test(value))![1]
const words = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`, 'gu')
const displayItem = (value: string) =>
  [...weaponAliases, ...utilityAliases].find(([, name]) => item(name) === value)?.[1] ?? value
const formatTime = (time: number) => {
  const seconds = Number((time % 60).toFixed(2))
  return `${Math.floor(time / 60)}:${seconds < 10 ? '0' : ''}${seconds.toFixed(2).replace(/\.?0+$/, '') || '0'}`
}

export function searchNames(clips: Clip[]) {
  const players = new Set<string>()
  const teams = new Set<string>()
  for (const { game, n } of clips) {
    game.Rounds[n]?.Players.forEach((name) => name && players.add(name))
    game.Rounds[n]?.Teams.forEach((name) => {
      if (name && !/^(?:counter[ -]?)?terrorists$/i.test(name)) teams.add(name)
    })
  }
  return { players: [...players], teams: [...teams] }
}

export function parseSearch(input: string, names: ReturnType<typeof searchNames>): SearchQuery {
  let rest = normalize(input)
  const query: SearchQuery = { events: [], criteria: [] }
  const set = <K extends 'player' | 'team' | 'side' | 'own' | 'enemy' | 'gun'>(
    key: K,
    value: SearchQuery[K],
  ) => {
    if (query[key] !== undefined && query[key] !== value)
      query.issue ??= `Choose one ${key === 'gun' ? 'starting weapon' : key}.`
    query[key] = value
  }
  const take = (pattern: string, add?: (...groups: string[]) => void) => {
    rest = rest.replace(words(pattern), (full, ...args) => {
      add?.(...args.slice(0, -2))
      return ' '.repeat(full.length)
    })
  }
  const named = (type: 'player' | 'team', name: string) => {
    const list = names[type === 'player' ? 'players' : 'teams']
    const match = list.find((value) => normalize(value) === name.trim())
    if (!match) query.issue ??= `Unknown ${type} “${name}”.`
    set(type, match ?? name.trim())
  }
  take('(player|team)(?:\\s*:\\s*|\\s+)"([^"]+)"', (type, name) => named(type as 'player' | 'team', name))
  for (const [type, list] of [
    ['player', names.players],
    ['team', names.teams],
  ] as const) {
    const catalog = list
      .map(normalize)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
    if (catalog.length)
      take(`${type}(?:\\s*:\\s*|\\s+)(${catalog.map(escape).join('|')})`, (name) => named(type, name))
  }
  take('"([^"]+)"', (name) => {
    const player = names.players.some((value) => normalize(value) === name)
    const team = names.teams.some((value) => normalize(value) === name)
    if (player === team)
      query.issue ??= player ? `Specify player: or team: for “${name}”.` : `Unknown name “${name}”.`
    else named(player ? 'player' : 'team', name)
  })
  take('(\\d+)\\s*(?:v(?:s\\.?)?|versus|on)\\s*(\\d+)', (own, enemy) => {
    const state: [number, number] = [Number(own), Number(enemy)]
    if (state.some((count) => count < 1 || count > 10))
      query.issue ??= 'Use a live player count between 1 and 10 per side.'
    if (query.alive && query.alive.join() !== state.join()) query.issue ??= 'Choose one live player count.'
    query.alive = state
  })
  take('(?:(?:won|wins?)\\s+(?:an?\\s+)?)?clutch(?:es|ed|ing)?', () => {
    query.clutch = true
  })
  if (query.clutch && query.alive && query.alive[0] !== 1)
    query.issue ??= 'A clutch starts with one player alive on their side.'

  take('(\\d+)\\s+kills?\\s+(\\d+(?:\\.\\d+)?)\\s*(?:s|seconds?)\\s+apart', (amount, seconds) => {
    if (query.burst || +amount < 2 || +amount > 10 || +seconds <= 0 || +seconds > 120)
      query.issue = 'Use one multi-kill window, like 2 kills 5s apart.'
    query.burst = { count: +amount, seconds: +seconds }
  })
  const duration =
    '(\\d+:\\d{2}|\\d+(?:\\.\\d+)?(?:\\s*(?:minutes?|mins?|m)\\s*\\d+(?:\\.\\d+)?\\s*(?:seconds?|secs?|s))?)(?:\\s*(minutes?|mins?|m|seconds?|secs?|s))?'
  const seconds = (value: string, suffix?: string) => {
    const parts = value.match(/\d+(?:\.\d+)?/g)!.map(Number)
    if (value.includes(':') && parts[1] >= 60) query.issue ??= 'Use a clock value like 1:05.'
    return parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * (suffix?.startsWith('m') ? 60 : 1)
  }
  take(`between\\s+${duration}\\s+(?:and|to)\\s+${duration}`, (start, startUnit, end, endUnit) => {
    if (query.from || query.to) query.issue ??= 'Choose one time range.'
    query.from = { time: seconds(start, startUnit ?? endUnit), inclusive: true }
    query.to = { time: seconds(end, endUnit ?? startUnit), inclusive: true }
  })
  take(
    `(before|under|by|within|in\\s+the\\s+first|first|after|over|from|since|through|until)\\s+${duration}`,
    (kind, raw, unit) => {
      const limit = {
        time: seconds(raw, unit),
        inclusive: !['before', 'under', 'after', 'over'].includes(kind),
      }
      const key = /^(after|over|from|since)$/.test(kind) ? 'from' : 'to'
      if (query[key]) query.issue ??= `Choose one ${key === 'from' ? 'lower' : 'upper'} time cutoff.`
      query[key] = limit
    },
  )
  take(
    `(?:enemy(?:'s)?|opponents?(?:'s)?|against|vs\\.?|versus)\\s*(?::|on\\s+(?:an?\\s+)?)?\\s*(?:an?\\s+)?(${buyPattern})`,
    (value) => set('enemy', findBuy(value)),
  )
  take(`(?:(?:our|own|my)\\s*(?::|on\\s+)?\\s*)?(?:an?\\s+)?(${buyPattern})`, (value) =>
    set('own', findBuy(value)),
  )
  take('ct(?:[ -]side)?|counter[ -]?terrorists?(?:[ -]side)?', () => set('side', 0))
  take('t(?:[ -]side)?|terrorists?(?:[ -]side)?', () => set('side', 1))

  const event = (kind: EventKind, count?: string, props?: Omit<EventQuery, 'kind' | 'count'>) => {
    const n = count ? Number(count) : 1
    if (!Number.isSafeInteger(n) || n < 1) query.issue ??= 'Use a positive whole number for an event count.'
    query.events.push({ kind, count: n, ...props })
  }
  const count = '(?:(?:at\\s+least\\s+)?(\\d+)\\+?\\s+)?'
  take(
    `${count}(?:bomb\\s+)?(?:plant(?:s|ed|ing)?)(?:\\s+(?:the\\s+)?bomb)?(?:\\s+(?:at|on)\\s+)?(?:\\s*(?:site\\s*)?([ab])(?:[ -]?site)?)?`,
    (n, site) => event('plant', n, { site: site?.toUpperCase() }),
  )
  take(`${count}(?:[ab][ -]?site\\s+)?defus(?:e|es|ed|ing)`, (n) => event('defuse', n))
  take(`${count}(?:traded\\s+deaths?|died\\s+(?:and\\s+(?:was\\s+)?)?traded)`, (n) =>
    event('traded death', n),
  )
  const specials: [keyof typeof killFlags, string][] = [
    ['ThroughSmoke', '(?:kills? through (?:a )?smoke|through[ -]smoke kills?|smoke kills?)'],
    ['Wallbang', 'wall[ -]?bangs?(?: kills?)?'],
    ['NoScope', 'no[ -]?scopes?(?: kills?)?'],
    ['AttackerBlind', '(?:blind kills?|kills? while (?:blind|flashed))'],
    ['AssistedFlash', 'flash assists?'],
  ]
  for (const [special, pattern] of specials) {
    take(count + pattern + '(?:\\s+(?:with|using)\\s+(?:an?\\s+)?(' + weaponPattern + '))?', (n, weapon) =>
      event('kill', n, { special, weapon: weapon && itemKey(weapon) }),
    )
  }
  const killPatterns: [EventKind, string][] = [
    ['entry death', '(?:(?:entry|opening|first)\\s+deaths?|(?:died|dies?)\\s+first)'],
    ['entry', '(?:(?:entry|opening|first)\\s+(?:kills?|frags?|picks?|duels?)|entr(?:y|ies))'],
    ['trade', '(?:trad(?:es?|ed|ing)(?:\\s+(?:kills?|frags?))?)'],
    ['death', '(?:deaths?|died|dies?|(?:was\\s+)?killed(?![\\p{L}\\p{N}_])(?=\\s+with|\\s*$))'],
    ['kill', '(?:kills?|killed|frags?)'],
  ]
  for (const [kind, pattern] of killPatterns) {
    const suffix = `(?:\\s+(?:with|using|by)\\s+(?:an?\\s+)?(${weaponPattern}|${utilityPattern}))?`
    take(`${count}(?:(headshot)\\s+)?${pattern}${suffix}`, (n, headshot, weapon) =>
      event(kind, n, { headshot: !!headshot, weapon: weapon && itemKey(weapon) }),
    )
  }
  take(`${count}headshots?(?:\\s+with\\s+(?:an?\\s+)?(${weaponPattern}))?`, (n, weapon) =>
    event('kill', n, { headshot: true, weapon: weapon && itemKey(weapon) }),
  )
  take(
    `${count}(?:(?:threw|throws?|throwing|used|using)\\s+(?:an?\\s+)?)?(${utilityPattern})s?(?:\\s+(?:throws?|utility))?`,
    (n, weapon) => event('utility', n, { weapon: itemKey(weapon) }),
  )
  take(
    `${count}(?:utility(?:\\s+throws?)?|(?:grenade|nade)\\s+throws?|(?:threw|throws?)\\s+(?:an?\\s+)?(?:grenades?|nades?))`,
    (n) => event('utility', n),
  )
  take(
    `(?:(?:starting(?:\\s+(?:gun|weapon|with))?|start(?:ed|s)?\\s+with|equipped(?:\\s+with)?|weapon|gun|holding|with|on)\\s*:?\\s+(?:an?\\s+)?)?(${weaponPattern})`,
    (gun) => set('gun', itemKey(gun)),
  )

  const candidates = [
    ...names.players.map((name) => ({ name: normalize(name), type: 'player' as const })),
    ...names.teams.map((name) => ({ name: normalize(name), type: 'team' as const })),
  ]
    .filter(({ name }) => name.length > 1)
    .sort((a, b) => b.name.length - a.name.length)
  const types = new Map<string, 'player' | 'team' | null>()
  for (const { name, type } of candidates)
    types.set(name, types.has(name) && types.get(name) !== type ? null : type)
  if (types.size)
    take(`(${[...types.keys()].map(escape).join('|')})(?:['’]s)?`, (name) => {
      const type = types.get(name)
      if (type) named(type, name)
      else query.issue ??= `Specify player: or team: for “${name}”.`
    })
  take(
    'show(?:\\s+me)?|find|rounds?|where|when|that|who|plays?|played|did|got|gets?|made|had|has|with|using|on|as|for|by|and|the|an?|was|were|in|me|round[ -]?time|elapsed|seconds?|secs?',
  )
  const unknown = rest.replace(/[\s,.:;!?()]+/g, ' ').trim()
  if (unknown) query.issue ??= `Unrecognized query text “${unknown}”.`
  if (
    query.from &&
    query.to &&
    (query.from.time > query.to.time ||
      (query.from.time === query.to.time && !(query.from.inclusive && query.to.inclusive)))
  )
    query.issue ??= 'The time cutoffs do not overlap.'

  if (query.player) query.criteria.push(`Player · ${query.player}`)
  if (query.team) query.criteria.push(`Team · ${query.team}`)
  if (query.side !== undefined) query.criteria.push(query.side === 0 ? 'CT side' : 'T side')
  if (query.own) query.criteria.push(`Own buy · ${query.own}`)
  if (query.enemy) query.criteria.push(`Enemy buy · ${query.enemy}`)
  if (query.gun) query.criteria.push(`Starting weapon · ${displayItem(query.gun)}`)
  if (query.alive) query.criteria.push(`${query.alive.join('v')} alive · own vs enemy`)
  if (query.clutch) query.criteria.push('Won a clutch')
  if (query.burst)
    query.criteria.push('One player · ' + query.burst.count + ' kills in ' + query.burst.seconds + 's')
  for (const condition of query.events) query.criteria.push(eventLabel(condition))
  if (query.from)
    query.criteria.push(`${query.from.inclusive ? 'From' : 'After'} ${formatTime(query.from.time)}`)
  if (query.to) query.criteria.push(`${query.to.inclusive ? 'By' : 'Before'} ${formatTime(query.to.time)}`)
  if (input.trim() && !query.criteria.length) query.issue ??= 'Enter at least one search criterion.'
  return query
}

function eventLabel({ kind, count, weapon, site, headshot, special }: EventQuery) {
  const labels = {
    kill: 'Kills',
    death: 'Deaths',
    entry: 'Opening kills',
    'entry death': 'Opening deaths',
    trade: 'Trade kills',
    'traded death': 'Traded deaths',
    utility: 'Utility throws',
    plant: 'Plants',
    defuse: 'Defuses',
  }
  const action = special
    ? killFlags[special]
    : headshot
      ? 'Headshot ' + labels[kind].toLowerCase()
      : labels[kind]
  return [`${count}+ ${action}`, weapon && displayItem(weapon), site && `Site ${site}`]
    .filter(Boolean)
    .join(' · ')
}

type RecordedEvent = Moment & { Site?: string; Headshot?: boolean }
type RoundEvent = { moment: RecordedEvent; opening?: boolean; traded?: RecordedEvent }
const sideOf = (round: Round, slot: number): Side => (slot < round.CT ? 0 : 1)
const inTime = (time: number, { from, to }: SearchQuery) =>
  (!from || (from.inclusive ? time >= from.time : time > from.time)) &&
  (!to || (to.inclusive ? time <= to.time : time < to.time))

function roundEvents(round: Round, slots: Map<string, number>) {
  const events: RoundEvent[] = round.Events.filter(
    ({ Time }) => Number.isFinite(Time) && Time >= 0 && Time <= round.Duration,
  )
    .sort((a, b) => a.Time - b.Time)
    .map((moment) => ({ moment }))
  const lastKills = new Map<string, RecordedEvent>()
  let opening = true
  for (const entry of events) {
    const kill = entry.moment
    const attacker = slots.get(kill.Player)
    const victim = slots.get(kill.Victim)
    if (
      kill.Kind !== 'Kill' ||
      attacker === undefined ||
      victim === undefined ||
      sideOf(round, attacker) === sideOf(round, victim)
    )
      continue
    entry.opening = opening
    opening = false
    const previous = lastKills.get(kill.Victim)
    if (previous && kill.Time - previous.Time <= 5 && previous.Victim !== kill.Player) entry.traded = previous
    lastKills.set(kill.Player, kill)
  }
  return events
}

function matchingActor(entry: RoundEvent, query: EventQuery) {
  const { moment } = entry
  if (query.headshot && moment.Headshot !== true) return
  if (query.special && !moment[query.special]) return
  if (query.weapon && itemKey(moment.Weapon) !== query.weapon) return
  switch (query.kind) {
    case 'plant':
      if (
        moment.Kind === 'Plant' &&
        (!query.site ||
          normalize(moment.Site ?? '')
            .replace(/[^a-z]/g, '')
            .replace(/^(?:bomb)?site|(?:bomb)?site$/g, '') === query.site.toLowerCase())
      )
        return moment.Player
      return
    case 'utility':
      return moment.Kind === 'Utility' ? moment.Player : undefined
    case 'defuse':
      return moment.Kind === 'Defuse' ? moment.Player : undefined
    case 'traded death':
      return entry.traded?.Victim
  }
  if (moment.Kind !== 'Kill') return
  if (query.special === 'AssistedFlash') return moment.Assister
  if (query.kind === 'death') return moment.Victim
  if (query.kind === 'entry death') return entry.opening ? moment.Victim : undefined
  if (query.kind === 'entry' && !entry.opening) return
  if (query.kind === 'trade' && !entry.traded) return
  return moment.Player !== moment.Victim ? moment.Player : undefined
}

function liveIntervals(round: Round, events: RoundEvent[], slots: Map<string, number>) {
  const first = round.Frames[0]
  if (!first) return []
  const deaths = new Map<number, number>()
  for (const { moment } of events) {
    if (moment.Kind !== 'Kill') continue
    const slot = slots.get(moment.Victim)
    if (slot !== undefined && !deaths.has(slot)) deaths.set(slot, moment.Time)
  }
  const alive = new Set<number>()
  first.P.forEach((player, slot) => {
    const death = deaths.get(slot)
    if (player.HP > 0 || (death !== undefined && death > 0 && death <= first.Time)) alive.add(slot)
  })
  let unconfirmed = [...alive].filter((slot) => !deaths.has(slot))
  for (const snapshot of round.Frames) {
    if (!unconfirmed.length || snapshot.Time > round.Duration) break
    unconfirmed = unconfirmed.filter((slot) => {
      if (snapshot.P[slot]?.HP !== 0) return true
      deaths.set(slot, snapshot.Time)
      return false
    })
  }
  const timeline = [...deaths].filter(([slot]) => alive.has(slot)).sort((a, b) => a[1] - b[1])
  const intervals = []
  let start = 0
  for (const [slot, time] of timeline) {
    if (time > start) intervals.push({ start, end: time, alive: new Set(alive), final: false })
    alive.delete(slot)
    start = time
  }
  intervals.push({ start, end: round.Duration, alive, final: true })
  return intervals
}

function justAfter(limit: TimeLimit | undefined) {
  return limit ? limit.time + (limit.inclusive ? 0 : 0.000001) : 0
}

export type Step =
  | { label: string; area: { center: Vec; radius: number } }
  | { label: string; event: EventQuery }
  | { label: string; place: string }
export type Sequence = { steps: Step[]; player?: string; team?: string; side?: Side; span?: number }

export function parseSequence(input: string, names: ReturnType<typeof searchNames>, places: string[] = []) {
  const sequence: Sequence = { steps: [] }
  const parts = input.split(/(?:\s+then\b|\s*->|→)/i)
  let issue = ''
  if (parts.length > 8) issue = 'Use up to eight steps.'
  else
    for (const part of parts) {
      const location = lookupPlace(part, places)
      if (location) {
        sequence.steps.push({ label: location, place: location })
        continue
      }
      const q = parseSearch(part.trim(), names)
      if (
        q.issue ||
        q.events.length !== 1 ||
        q.events[0].count !== 1 ||
        q.from ||
        q.to ||
        q.own ||
        q.enemy ||
        q.gun ||
        q.alive ||
        q.clutch
      ) {
        issue = q.issue || 'Use one event per step, such as flash then death. Set buys in Filters.'
        break
      }
      if (
        (q.player && sequence.player && q.player !== sequence.player) ||
        (q.team && sequence.team && q.team !== sequence.team) ||
        (q.side !== undefined && sequence.side !== undefined && q.side !== sequence.side)
      ) {
        issue = 'Choose one player, team and side for the sequence.'
        break
      }
      sequence.player ??= q.player
      sequence.team ??= q.team
      sequence.side ??= q.side
      sequence.steps.push({ label: part.trim(), event: q.events[0] })
    }
  return { sequence, criteria: sequence.steps.map((step) => step.label), issue }
}

// Keep the most recent start of each partial sequence. A later start can still
// fit the time limit even when an earlier occurrence of the first step cannot.
export function findSequences(
  clips: Clip[],
  { steps, player, team, side, span = Infinity }: Sequence,
): SearchResult[] {
  if (!steps.length) return []
  return clips.flatMap(({ game, n }, index) => {
    const round = game.Rounds[n]
    const slots = new Map(round.Players.map((name, i) => [name, i]))
    const events = roundEvents(round, slots)
    const results: SearchResult[] = []
    round.Players.forEach((name, slot) => {
      const currentSide = sideOf(round, slot)
      if (
        !name ||
        (player && name !== player) ||
        (team && round.Teams[currentSide] !== team) ||
        (side !== undefined && currentSide !== side)
      )
        return
      const hits: { step: number; time: number }[] = []
      steps.forEach((step, i) => {
        if ('event' in step) {
          for (const entry of events)
            if (matchingActor(entry, step.event) === name) hits.push({ step: i, time: entry.moment.Time })
        } else if ('place' in step) {
          for (const f of round.Frames) {
            const p = f.P[slot]
            if (p?.HP > 0 && placeName(p.Place, game.Map) === step.place) hits.push({ step: i, time: f.Time })
          }
        } else {
          const {
            center: [x, y],
            radius,
          } = step.area
          for (const f of round.Frames) {
            const p = f.P[slot]
            if (p?.HP > 0 && (p.X - x) ** 2 + (p.Y - y) ** 2 <= radius ** 2)
              hits.push({ step: i, time: f.Time })
          }
        }
      })
      // Reverse step order on ties so one event/frame cannot satisfy two steps.
      hits.sort((a, b) => a.time - b.time || b.step - a.step)
      const starts: number[] = []
      for (const { step, time } of hits) {
        const start = step === 0 ? time : starts[step - 1]
        if (start === undefined || time - start > span || time > round.Duration) continue
        starts[step] = start
        if (step === steps.length - 1) {
          const range = formatTime(start) + (time > start ? '–' + formatTime(time) : '')
          results.push({
            index,
            time: start,
            until: time,
            reason:
              name +
              ' (' +
              (currentSide ? 'T' : 'CT') +
              ') · ' +
              steps.map((s) => s.label).join(' → ') +
              ' · ' +
              range,
          })
          break
        }
      }
    })
    return results.sort((a, b) => a.until! - b.until! || a.time - b.time).slice(0, 1)
  })
}

/** Find one result per round, in review order, using clip indexes as callback identities. */
export function findRounds(clips: Clip[], query: SearchQuery): SearchResult[] {
  if (query.issue || !query.criteria.length) return []
  return clips.flatMap(({ game, n }, index) => {
    const round = game.Rounds[n]
    if (!round) return []
    const start = justAfter(query.from)
    if (start > round.Duration || !inTime(start, query)) return []
    const slots = new Map(round.Players.map((name, slot) => [name, slot]))
    const events =
      query.events.length || query.alive || query.clutch || query.burst ? roundEvents(round, slots) : []
    const live = query.alive || query.clutch ? liveIntervals(round, events, slots) : []
    const results: SearchResult[] = []
    for (const side of [0, 1] as const) {
      const enemy = side === 0 ? 1 : 0
      if (
        (query.side !== undefined && query.side !== side) ||
        (query.team && normalize(round.Teams[side] ?? '') !== normalize(query.team)) ||
        (query.own && buy(round, side) !== query.own) ||
        (query.enemy && buy(round, enemy) !== query.enemy) ||
        (query.clutch && round.Winner !== side)
      )
        continue

      const subject = new Set<number>()
      round.Players.forEach((name, slot) => {
        if (sideOf(round, slot) !== side || (query.player && normalize(name) !== normalize(query.player)))
          return
        if (query.gun && itemKey(round.Frames[0]?.P[slot]?.Gun ?? '') !== query.gun) return
        subject.add(slot)
      })
      if (!subject.size) continue

      let time = start
      const reason = [`${query.player ?? round.Teams[side] ?? 'Team'} (${side === 0 ? 'CT' : 'T'})`]
      if (query.own || query.enemy) reason.push(`${buy(round, side)} vs ${buy(round, enemy)}`)
      if (query.gun) reason.push(`Started with ${displayItem(query.gun)}`)
      if (query.alive || query.clutch) {
        const state = live.find((interval) => {
          const at = Math.max(start, interval.start)
          if (at > interval.end || (at === interval.end && !interval.final) || !inTime(at, query))
            return false
          const own = [...interval.alive].filter((slot) => sideOf(round, slot) === side)
          const opposing = interval.alive.size - own.length
          return (
            own.some((slot) => subject.has(slot)) &&
            (!query.alive || (own.length === query.alive[0] && opposing === query.alive[1])) &&
            (!query.clutch || (own.length === 1 && opposing >= 1))
          )
        })
        if (!state) continue
        const at = Math.max(start, state.start)
        const own = [...state.alive].filter((slot) => sideOf(round, slot) === side).length
        reason.push(
          `${own}v${state.alive.size - own} ${query.clutch ? 'clutch' : 'alive'} at ${formatTime(at)}`,
        )
        time = at
      }

      let complete = true
      let until: number | undefined
      if (query.burst) {
        const times = new Map<number, number[]>()
        const { count, seconds } = query.burst
        let found = false
        for (const { moment: e } of events) {
          const actor = slots.get(e.Player),
            victim = slots.get(e.Victim)
          if (
            e.Kind !== 'Kill' ||
            actor === undefined ||
            !subject.has(actor) ||
            victim === undefined ||
            sideOf(round, victim) === side ||
            !inTime(e.Time, query)
          )
            continue
          const hits = times.get(actor) ?? []
          hits.push(e.Time)
          times.set(actor, hits)
          if (hits.length >= count && e.Time - hits[hits.length - count] <= seconds) {
            time = hits[hits.length - count]
            until = e.Time
            reason.push(e.Player + ' · ' + count + ' kills in ' + (until - time).toFixed(1) + 's')
            found = true
            break
          }
        }
        if (!found) continue
      }
      const moments: number[] = []
      const every =
        !query.burst &&
        !query.alive &&
        !query.clutch &&
        query.events.length === 1 &&
        query.events[0].count === 1
      for (const condition of query.events) {
        let count = 0
        let evidence: RoundEvent | undefined
        for (const entry of events) {
          if (!inTime(entry.moment.Time, query)) continue
          const actor = matchingActor(entry, condition)
          const slot = actor && slots.get(actor)
          if (typeof slot !== 'number' || !subject.has(slot)) continue
          if (every) moments.push(entry.moment.Time)
          if (++count === condition.count) {
            evidence = entry
            if (!every) break
          }
        }
        if (!evidence) {
          complete = false
          break
        }
        if (until === undefined) time = Math.max(time, evidence.moment.Time)
        else until = Math.max(until, evidence.moment.Time)
        reason.push(`${eventLabel(condition)} at ${formatTime(evidence.moment.Time)}`)
      }
      if (complete) results.push({ index, time, until, moments, reason: reason.join(' · ') })
    }
    if (!results.length) return []
    const first = results.sort((a, b) => a.time - b.time)[0]
    const moments = [...new Set(results.flatMap((result) => result.moments ?? []))].sort((a, b) => a - b)
    if (moments.length > 1) {
      first.moments = moments
      first.reason += ' · ' + moments.length + ' moments'
    }
    return [first]
  })
}

const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1])

function pairScore<T>(a: T[], b: T[], compare: (reference: T, candidate: T) => number) {
  const pairs = a.flatMap((first, i) => b.map((second, j) => ({ i, j, score: compare(first, second) })))
  pairs.sort((x, y) => y.score - x.score)
  const usedA = new Set<number>()
  const usedB = new Set<number>()
  let score = 0
  for (const pair of pairs) {
    if (!pair.score || usedA.has(pair.i) || usedB.has(pair.j)) continue
    usedA.add(pair.i)
    usedB.add(pair.j)
    score += pair.score
  }
  return score
}

function windowFeatures(round: Round, start: number, end: number) {
  const sampleCount = 9
  const samples = Array.from({ length: sampleCount }, (_, i) =>
    frame(round, start + ((end - start) * i) / (sampleCount - 1)),
  )
  const slots = new Map(round.Players.map((name, slot) => [name, slot]))
  const paths = round.Players.map((_, slot) =>
    samples.map(({ P }) => {
      const player = P[slot]
      return player?.HP > 0 ? ([player.X, player.Y] as Vec) : undefined
    }),
  )
  const utility = round.Events.flatMap((moment) => {
    const slot = slots.get(moment.Player)
    if (slot === undefined || moment.Kind !== 'Utility' || moment.Time < start || moment.Time > end) return []
    return [
      {
        side: sideOf(round, slot),
        kind: itemKey(moment.Weapon),
        time: moment.Time,
        from: moment.Path?.[0],
        to: moment.Land <= end ? moment.Path?.at(-1) : undefined,
      },
    ]
  })
  return {
    sides: [0, 1].map((side) => ({
      buy: buy(round, side),
      guns: samples[0].P.flatMap((player, slot) =>
        sideOf(round, slot) === side && player.HP > 0 && player.Gun ? [itemKey(player.Gun)] : [],
      ),
      paths: paths.filter((path, slot) => sideOf(round, slot) === side && path.some(Boolean)),
    })),
    utility,
  }
}

type Trajectory = ReturnType<typeof windowFeatures>['sides'][number]['paths'][number]
const pathScore = (a: Trajectory, b: Trajectory) => {
  let compared = 0
  let score = 0
  a.forEach((point, i) => {
    const other = b[i]
    if (point || other) compared++
    if (point && other) score += Math.max(0, 1 - distance(point, other) / 1400)
  })
  return compared ? score / compared : 0
}

/** Rank same-map rounds over the same elapsed interval, without depending on player names. */
export function similarRounds(clips: Clip[], current: number, from: number, length: number): SearchResult[] {
  const source = clips[current]
  const round = source?.game.Rounds[source.n]
  if (!round?.Frames.length || !Number.isFinite(from) || !Number.isFinite(length) || length <= 0) return []
  const start = Math.max(0, from)
  const end = Math.min(start + length, round.Duration)
  if (end <= start) return []
  const reference = windowFeatures(round, start, end)
  const percent = (score: number) => `${Math.round(score * 100)}%`
  return clips
    .flatMap(({ game, n }, index) => {
      if (index === current || (game.id === source.game.id && n === source.n) || game.Map !== source.game.Map)
        return []
      const candidateRound = game.Rounds[n]
      if (!candidateRound?.Frames.length || candidateRound.Duration < end) return []
      const candidate = windowFeatures(candidateRound, start, end)
      let buys = 0
      let guns = 0
      let totalGuns = 0
      let paths = 0
      let totalPaths = 0
      for (const [side, first] of reference.sides.entries()) {
        const second = candidate.sides[side]
        buys += Number(first.buy === second.buy)
        guns += pairScore(first.guns, second.guns, (a, b) => Number(a === b))
        totalGuns += Math.max(first.guns.length, second.guns.length)
        paths += pairScore(first.paths, second.paths, pathScore)
        totalPaths += Math.max(first.paths.length, second.paths.length)
      }
      const setup = totalGuns ? (0.35 * buys) / 2 + (0.65 * guns) / totalGuns : buys / 2
      const movement = totalPaths ? paths / totalPaths : 0
      const totalUtility = Math.max(reference.utility.length, candidate.utility.length)
      const utility = pairScore(reference.utility, candidate.utility, (a, b) => {
        if (a.side !== b.side || a.kind !== b.kind) return 0
        const timing = Math.max(0, 1 - Math.abs(a.time - b.time) / 8)
        const places = [
          [a.from, b.from],
          [a.to, b.to],
        ].flatMap(([point, other]) =>
          point && other ? [Math.max(0, 1 - distance(point, other) / 1400)] : [],
        )
        return places.length
          ? timing * (0.4 + (0.6 * places.reduce((sum, value) => sum + value, 0)) / places.length)
          : timing
      })
      const score =
        (0.25 * setup + 0.55 * movement + (totalUtility ? (0.2 * utility) / totalUtility : 0)) /
        (totalUtility ? 1 : 0.8)
      return [
        {
          index,
          time: start,
          until: end,
          score,
          reason: `Setup ${percent(setup)} · Paths ${percent(movement)} · ${totalUtility ? `Utility ${percent(utility / totalUtility)}` : 'No throws in either round'}`,
        },
      ]
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
}
