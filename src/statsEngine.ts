import { buy } from './model.ts'
import type { Match, Moment, Round } from './model'

export type Clip = { game: Match; n: number }
export type Side = 'CT' | 'T'
export type Scope = { team: string; side: Side | ''; player: string }
type Team = { id: string; label: string; side: Side; buy: string }
type StatsMoment = Moment & { Site?: string; Headshot?: boolean; Assister?: string }
type MomentInfo = {
  event: StatsMoment
  order: number
  actor?: number
  victim?: number
  assister?: number
  enemyKill: boolean
  utility: string
  site: string
  trades: number[]
}
type PlayerRound = {
  name: string
  slot: number
  kills: number
  deaths: number
  enemyDeaths: number
  assists: number | null
  estimatedAssists: boolean
  kast: boolean | null
  damage: number | null
  headshots: number
  recordedHeadshots: number
  openWins: number
  openLosses: number
  tradeKills: number
  tradedDeaths: number
}
type RoundSample = {
  index: number
  clip: Clip
  round: Round
  teams: [Team, Team]
  players: PlayerRound[]
  moments: MomentInfo[]
  opening?: MomentInfo
}
export type TeamRound = { sample: RoundSample; team: number; players: PlayerRound[] }
export type ReviewFilter =
  | { kind: 'rounds' | 'opening' | 'openingLoss' | 'trade' | 'tradedDeath' | 'defuse' }
  | { kind: 'win' | 'loss'; side?: Side }
  | { kind: 'utility' | 'plant' | 'plantAgainst' | 'buy' | 'enemyBuy'; value?: string }
export type ReviewItem = {
  sample: RoundSample
  team?: number
  index: number
  time: number
  moment?: MomentInfo
}

export const tradeSeconds = 5
export const buyTypes = ['Pistol', 'Eco', 'Force buy', 'Half buy', 'Full buy', 'Unknown']

export function utilityType(weapon: string) {
  const key = weapon.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (key.includes('smoke')) return 'Smoke'
  if (key.includes('flash')) return 'Flash'
  if (key.includes('molotov') || key.includes('incendiary')) return 'Fire'
  if (key === 'he' || key.includes('hegrenade')) return 'HE'
  if (key.includes('decoy')) return 'Decoy'
  return weapon || 'Unknown'
}

function plantSite(site?: string) {
  const key = site
    ?.trim()
    .toUpperCase()
    .replace(/[\s_-]/g, '')
  if (key === 'A' || key === 'BOMBSITEA' || key === 'SITEA') return 'A'
  if (key === 'B' || key === 'BOMBSITEB' || key === 'SITEB') return 'B'
  return 'Unknown'
}

function roundBuy(round: Round, team: number) {
  return round.Score.every((score) => Number.isFinite(score) && score >= 0) &&
    (round.Score[0] + round.Score[1] === 0 ||
      round.Score[0] + round.Score[1] === 12 ||
      (Number.isFinite(round.Value[team]) && round.Value[team] >= 0))
    ? buy(round, team)
    : 'Unknown'
}

type UnnamedTeam = { id: string; label: string; roster: Set<string> }
const anonymous = new Set(['', 'counter-terrorists', 'terrorists', 'ct', 't'])
const sideOf = (round: Round, slot: number) => Number(slot >= round.CT)
const knownNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0

export function analyzeClips(clips: Clip[]) {
  const teams = new Map<string, string>()
  const demos = new Map<string, { number: number; unnamed: UnnamedTeam[] }>()
  const rounds: RoundSample[] = []
  for (const [index, clip] of clips.entries()) {
    const round = clip.game.Rounds[clip.n]
    if (!round) continue
    let demo = demos.get(clip.game.id)
    if (!demo) {
      demo = { number: demos.size + 1, unnamed: [] }
      demos.set(clip.game.id, demo)
    }

    const labels = round.Teams.map((team) => team.trim())
    const roster = [round.Players.slice(0, round.CT), round.Players.slice(round.CT)]
    const used = new Set<string>()
    const teamFor = (i: 0 | 1): Team => {
      let label = labels[i] || ''
      let id = `name:${label}`
      if (anonymous.has(label.toLowerCase()) || labels[0] === labels[1]) {
        const candidates = demo.unnamed
          .filter((team) => !used.has(team.id))
          .map((team) => ({ team, overlap: roster[i].filter((name) => team.roster.has(name)).length }))
          .sort((a, b) => b.overlap - a.overlap)
        const best = candidates[0]
        let group = best && best.overlap > (candidates[1]?.overlap ?? 0) ? best.team : undefined
        if (!group) {
          const number = demo.unnamed.length + 1
          group = {
            id: `demo:${demo.number}:${number}`,
            label: `Unnamed team ${number} · Demo ${demo.number}`,
            roster: new Set(),
          }
          demo.unnamed.push(group)
        }
        for (const name of roster[i]) if (name) group.roster.add(name)
        id = group.id
        label = group.label
        used.add(id)
      }
      teams.set(id, label)
      return { id, label, side: i === 0 ? 'CT' : 'T', buy: roundBuy(round, i) }
    }

    const slots = new Map<string, number | undefined>()
    for (const [slot, name] of round.Players.entries()) {
      if (name) slots.set(name, slots.has(name) ? undefined : slot)
    }
    const moments = (round.Events as StatsMoment[])
      .filter((event) => knownNumber(event.Time))
      .map((event, order): MomentInfo => {
        const actor = slots.get(event.Player)
        const victim = slots.get(event.Victim)
        const enemyKill =
          event.Kind === 'Kill' &&
          actor !== undefined &&
          victim !== undefined &&
          sideOf(round, actor) !== sideOf(round, victim) &&
          !/^(?:c4|bomb|world)$/i.test(event.Weapon.trim())
        const helper = slots.get(event.Assister ?? '')
        return {
          event,
          order,
          actor,
          victim,
          enemyKill,
          assister:
            enemyKill &&
            actor !== undefined &&
            helper !== undefined &&
            helper !== actor &&
            sideOf(round, actor) === sideOf(round, helper)
              ? helper
              : undefined,
          utility: event.Kind === 'Utility' ? utilityType(event.Weapon) : '',
          site: event.Kind === 'Plant' ? plantSite(event.Site) : '',
          trades: [],
        }
      })
      .sort((a, b) => a.event.Time - b.event.Time || a.order - b.order)
    const kills = moments.filter((moment) => moment.enemyKill)
    const opening = kills[0]
    // A reply can avenge several deaths. Credit each death only to the first reply.
    const traded = new Set<MomentInfo>()
    for (const [i, reply] of kills.entries()) {
      for (let j = i - 1; j >= 0; j--) {
        const earlier = kills[j]
        if (reply.event.Time - earlier.event.Time > tradeSeconds) break
        if (earlier.actor === reply.victim && earlier.victim !== undefined && !traded.has(earlier)) {
          reply.trades.push(earlier.victim)
          traded.add(earlier)
        }
      }
    }

    const first = round.Frames[0]
    const last = round.Frames.at(-1)
    const damage = (round as Round & { Damage?: number[] }).Damage
    // The enriched parser always writes Damage and omits false headshots and empty assisters.
    const modern = Array.isArray(damage)
    const players = round.Players.flatMap((name, slot): PlayerRound[] => {
      if (!name) return []
      const start = first?.P[slot]
      const end = last?.P[slot]
      const dealt = damage?.[slot]
      const deaths = moments.filter(({ event, victim }) => event.Kind === 'Kill' && victim === slot).length
      const frags = kills.filter(({ actor }) => actor === slot)
      const explicitAssists = kills.filter(({ assister }) => assister === slot).length
      const participated =
        frags.length || deaths || explicitAssists || moments.some(({ actor }) => actor === slot)
      if (start?.HP === 0 && !end?.HP && !participated && !(dealt && dealt > 0)) return []

      const frameAssists =
        knownNumber(start?.Assists) && knownNumber(end?.Assists)
          ? Math.max(0, end.Assists - start.Assists)
          : null
      const assists = modern
        ? explicitAssists
        : frameAssists === null && !explicitAssists
          ? null
          : Math.max(frameAssists ?? 0, explicitAssists)
      const tradeKills = frags.filter(({ trades }) => trades.length).length
      const tradedDeaths = kills.reduce(
        (count, { trades }) => count + trades.filter((victim) => victim === slot).length,
        0,
      )
      const survived = deaths ? false : knownNumber(end?.HP) ? end.HP > 0 : null
      const assistUncertain =
        !modern &&
        kills.some(
          ({ event, actor, assister }) =>
            actor !== undefined &&
            actor !== slot &&
            sideOf(round, actor) === sideOf(round, slot) &&
            assister === undefined &&
            (frameAssists === null || event.Time >= (last?.Time ?? 0)),
        )
      const kast =
        frags.length || assists || tradedDeaths || survived
          ? true
          : survived === null || assistUncertain
            ? null
            : false
      return [
        {
          name,
          slot,
          kills: frags.length,
          deaths,
          enemyDeaths: kills.filter(({ victim }) => victim === slot).length,
          assists,
          estimatedAssists: !modern,
          kast,
          damage: knownNumber(dealt) ? dealt : null,
          headshots: frags.filter(({ event }) => event.Headshot === true).length,
          recordedHeadshots: frags.filter(({ event }) => typeof event.Headshot === 'boolean' || modern)
            .length,
          openWins: Number(opening?.actor === slot),
          openLosses: Number(opening?.victim === slot),
          tradeKills,
          tradedDeaths,
        },
      ]
    })
    rounds.push({ index, clip, round, teams: [teamFor(0), teamFor(1)], players, moments, opening })
  }
  return { rounds, teams, games: demos.size }
}

export function scopeRounds(rounds: RoundSample[], scope: Scope): TeamRound[] {
  return rounds.flatMap((sample) =>
    sample.teams.flatMap((team, i) => {
      if ((scope.team && team.id !== scope.team) || (scope.side && team.side !== scope.side)) return []
      const players = sample.players.filter(
        ({ slot, name }) => sideOf(sample.round, slot) === i && (!scope.player || scope.player === name),
      )
      return scope.player && !players.length ? [] : [{ sample, team: i, players }]
    }),
  )
}

export function playerTotals(players: PlayerRound[]) {
  let kills = 0,
    deaths = 0,
    enemyDeaths = 0,
    assists = 0,
    assistRounds = 0,
    estimatedAssists = false
  let kast = 0,
    kastRounds = 0,
    damage = 0,
    damageRounds = 0,
    headshots = 0,
    recordedHeadshots = 0
  let openWins = 0,
    openLosses = 0,
    tradeKills = 0,
    tradedDeaths = 0
  for (const player of players) {
    kills += player.kills
    deaths += player.deaths
    enemyDeaths += player.enemyDeaths
    if (player.assists !== null) {
      assists += player.assists
      assistRounds++
    }
    estimatedAssists ||= player.estimatedAssists
    if (player.kast !== null) {
      kast += Number(player.kast)
      kastRounds++
    }
    if (player.damage !== null) {
      damage += player.damage
      damageRounds++
    }
    headshots += player.headshots
    recordedHeadshots += player.recordedHeadshots
    openWins += player.openWins
    openLosses += player.openLosses
    tradeKills += player.tradeKills
    tradedDeaths += player.tradedDeaths
  }
  return {
    rounds: players.length,
    kills,
    deaths,
    enemyDeaths,
    assists,
    assistRounds,
    estimatedAssists,
    kast,
    kastRounds,
    damage,
    damageRounds,
    headshots,
    recordedHeadshots,
    openWins,
    openLosses,
    tradeKills,
    tradedDeaths,
  }
}

export function roundResults(rounds: TeamRound[]) {
  let wins = 0
  let losses = 0
  for (const {
    sample: { round },
    team,
  } of rounds) {
    if (round.Winner === team) wins++
    if (round.Winner === 1 - team) losses++
  }
  return { wins, losses, unknown: rounds.length - wins - losses }
}

function matchingMoments({ sample, team, players }: TeamRound, player: string, filter: ReviewFilter) {
  const { round, moments, opening } = sample
  const inScope = (slot?: number) =>
    slot !== undefined &&
    sideOf(round, slot) === team &&
    (!player || players.some((entry) => entry.slot === slot))
  switch (filter.kind) {
    case 'opening':
      return opening && inScope(opening.actor) ? [opening] : []
    case 'openingLoss':
      return opening && inScope(opening.victim) ? [opening] : []
    case 'trade':
      return moments.filter(({ trades, actor }) => trades.length && inScope(actor))
    case 'tradedDeath':
      return moments.filter(({ trades }) => trades.some(inScope))
    case 'utility':
      return moments.filter(
        ({ utility, actor }) => utility && (!filter.value || utility === filter.value) && inScope(actor),
      )
    case 'plant':
      return moments.filter(
        ({ event, actor, site }) =>
          event.Kind === 'Plant' &&
          (!filter.value || site === filter.value) &&
          (player ? inScope(actor) : team === 1),
      )
    case 'plantAgainst':
      return moments.filter(
        ({ event, site }) => team === 0 && event.Kind === 'Plant' && (!filter.value || site === filter.value),
      )
    case 'defuse':
      return moments.filter(
        ({ event, actor }) => event.Kind === 'Defuse' && (player ? inScope(actor) : team === 0),
      )
    default:
      return []
  }
}

export function buildReview(rounds: TeamRound[], player: string, filter: ReviewFilter) {
  const results = new Map<string, ReviewItem>()
  for (const entry of rounds) {
    const { sample, team } = entry
    const selected = sample.teams[team]
    let moments: (MomentInfo | undefined)[]
    switch (filter.kind) {
      case 'rounds':
        moments = [undefined]
        break
      case 'win':
      case 'loss':
        moments =
          (!filter.side || selected.side === filter.side) &&
          sample.round.Winner === (filter.kind === 'win' ? team : 1 - team)
            ? [undefined]
            : []
        break
      case 'buy':
      case 'enemyBuy': {
        const purchased = filter.kind === 'buy' ? selected : sample.teams[1 - team]
        moments = !filter.value || purchased.buy === filter.value ? [undefined] : []
        break
      }
      default:
        moments = matchingMoments(entry, player, filter)
    }

    for (const moment of moments) {
      const key = `${sample.index}/${moment?.order ?? 'round'}`
      const prior = results.get(key)
      const time = Math.min(moment?.event.Time ?? 0, Math.max(0, sample.round.Duration))
      results.set(key, { sample, team: prior ? undefined : team, index: sample.index, time, moment })
    }
  }
  return [...results.values()].sort((a, b) => a.index - b.index || a.time - b.time)
}

export function reviewQueue(items: ReviewItem[]) {
  const unique = new Map<string, { index: number; time: number }>()
  for (const { index, time } of items) unique.set(`${index}/${time}`, { index, time })
  return [...unique.values()]
}
