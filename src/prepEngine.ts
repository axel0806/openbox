import type { Match, Round } from './model.ts'
import { analyzeClips, scopeRounds, playerTotals } from './statsEngine.ts'
import { matchKey } from './playlist.ts'
import { placeName } from './callouts.ts'

export type Source = { id: string; team: 0 | 1; baseline: boolean }
export type Board = {
  title: string
  sources: Source[]
  map: string
  side: string
  buy: string
  enemy: string
  notes: string
}
export function validBoard(b: unknown): b is Board {
  if (!b || typeof b !== 'object') return false
  const x = b as Board
  return (
    [x.title, x.map, x.side, x.buy, x.enemy].every((v) => typeof v === 'string' && v.length <= 100) &&
    typeof x.notes === 'string' &&
    x.notes.length <= 8000 &&
    Array.isArray(x.sources) &&
    x.sources.every(
      (s) =>
        s &&
        typeof s.id === 'string' &&
        /^(example|[a-f0-9]{20})$/.test(s.id) &&
        [0, 1].includes(s.team) &&
        typeof s.baseline === 'boolean',
    ) &&
    new Set(x.sources.map((s) => s.id)).size === x.sources.length
  )
}
const identity = (id: string | undefined, name: string) => (id && id !== '0' ? id : 'name:' + name)

type Visit = { place: string; from: number; until: number }
function visits(round: Round, slot: number, map: string) {
  const result: Visit[] = []
  let last: Visit | undefined
  for (const f of round.Frames) {
    const p = f.P[slot]
    if (!p?.HP || !p.Place) {
      last = undefined
      continue
    }
    const place = placeName(p.Place, map)
    if (last?.place === place) last.until = f.Time
    else {
      last = { place, from: f.Time, until: f.Time }
      result.push(last)
    }
  }
  return result
}
function fastGroup(round: Round) {
  for (const f of round.Frames) {
    if (f.Time > 25) break
    for (const site of ['A', 'B']) {
      if (f.P.slice(round.CT).filter((p) => p.HP > 0 && p.Place === 'Bombsite' + site).length >= 3)
        return { site, time: f.Time }
    }
  }
}
export function summarize(game: Match) {
  const first = game.Rounds[0]
  const ids = first.Players.map((name, i) => identity(first.IDs?.[i], name))
  const rosters = [ids.slice(0, first.CT), ids.slice(first.CT)]
  const { rounds } = analyzeClips(game.Rounds.map((_, n) => ({ game, n })))
  const key = matchKey(game)
  const sides = scopeRounds(rounds, { team: '', player: '', side: '' }).flatMap(
    ({ sample, team, players }) => {
      const { round, clip, teams, opening, moments } = sample
      const roster = players.map((p) => identity(round.IDs?.[p.slot], p.name))
      const overlap = rosters.map((lineup) => roster.filter((id) => lineup.includes(id)).length)
      const group = overlap[0] === overlap[1] ? -1 : Number(overlap[1] > overlap[0])
      if (group < 0 || ![0, 1].includes(round.Winner)) return []
      const plant = moments.find((m) => m.site)
      const opener = opening ? Number(opening.actor! >= round.CT) === team : undefined
      const firstDeath = opening && !opener ? opening.victim : undefined
      const traded = firstDeath !== undefined && moments.some((m) => m.trades.includes(firstDeath))
      const at = round.Frames.find((f) => f.Time >= 12)
      const start = round.Frames[0]
      const thrown = round.Events.find(
        (e) => e.Kind === 'Utility' && players.some((p) => p.name === e.Player),
      )
      const firstThrow = thrown && { Time: thrown.Time, Player: thrown.Player, Weapon: thrown.Weapon }
      const firstDamage = round.Contacts?.[0]?.Time
      const pistol =
        teams[team].buy === 'Pistol'
          ? {
              gear:
                start?.Time <= 0.5
                  ? players.map((p) => {
                      const state = start.P[p.slot]
                      if (!state) return undefined
                      return {
                        name: p.name,
                        armor: state.Armor > 0,
                        kit: state.Kit,
                        gun: state.Gun,
                        utility: state.Items ?? [],
                      }
                    })
                  : [],
            }
          : undefined
      // Sample all teammates on the same recorded frame. Do not interpolate across gaps.
      type Point = { X: number; Y: number; Z: number; Boosted?: boolean }
      const snapshots: {
        time: number
        alive: number
        coords?: Point[]
        opposition?: (Point & { place: string })[]
      }[] = []
      for (const f of round.Frames) {
        if (f.Time > 45.5) break
        const second = Math.floor(f.Time)
        if (snapshots[second] || f.Time - second > 0.5) continue
        const states = players.map((p) => f.P[p.slot])
        if (states.some((p) => !p || (p.HP > 0 && !p.Place))) continue
        const rivals = pistol ? (team === 0 ? f.P.slice(round.CT) : f.P.slice(0, round.CT)) : []
        snapshots[second] = {
          time: f.Time,
          alive: states.filter((p) => p.HP > 0).length,
          opposition:
            rivals.length === 5 && rivals.every((p) => p?.HP > 0 && p.Place)
              ? rivals.map(({ X, Y, Z, Boosted, Place }) => ({
                  X,
                  Y,
                  Z,
                  Boosted,
                  place: placeName(Place, game.Map),
                }))
              : undefined,
          coords: pistol ? states.map(({ X, Y, Z, Boosted }) => ({ X, Y, Z, Boosted })) : undefined,
        }
      }
      return [
        {
          group,
          id: game.id,
          map: game.Map,
          key,
          n: clip.n,
          duration: round.Duration,
          teams: round.Teams.join(' vs '),
          opponent: teams[1 - team].id.startsWith('demo:')
            ? (team === 0 ? round.Players.slice(round.CT) : round.Players.slice(0, round.CT))
                .slice()
                .sort()
                .join(', ') || 'Unknown opponent'
            : teams[1 - team].label,
          duel: opening
            ? { killer: opening.event.Player, victim: opening.event.Victim, weapon: opening.event.Weapon }
            : undefined,
          win: round.Winner === team,
          side: teams[team].side,
          buy: teams[team].buy,
          enemy: teams[1 - team].buy,
          opener,
          openingTime: opening?.event.Time,
          snapshots,
          firstDamage,
          firstThrow,
          hasContacts: Array.isArray(round.Contacts),
          pistol,
          traded,
          fast: teams[team].side === 'T' ? fastGroup(round) : undefined,
          site: plant?.site,
          plantTime: plant?.event.Time,
          players: players.map((p, i) => {
            const state = at?.P[p.slot]
            return {
              ...p,
              id: roster[i],
              visits: visits(round, p.slot, game.Map),
              position: state?.HP ? placeName(state.Place, game.Map) : '',
              time: at?.Time,
              firstKill: moments.find((m) => m.enemyKill && m.actor === p.slot)?.event.Time,
            }
          }),
        },
      ]
    },
  )
  // Never count both sides of an ambiguous round after roster changes.
  const safe = sides.filter((row) => sides.filter((s) => s.n === row.n && s.group === row.group).length === 1)
  const playerNames = Object.fromEntries(ids.map((id, i) => [id, first.Players[i]]))
  return { teams: first.Teams, rosters, playerNames, map: game.Map, rounds: game.Rounds.length, sides: safe }
}
export type Summary = ReturnType<typeof summarize>
export type Row = Summary['sides'][number]
export function contactOrder(row: Row) {
  if (row.firstDamage === undefined) return ''
  if (!row.firstThrow || row.firstThrow.Time > row.firstDamage) return 'Damage first'
  return row.firstThrow.Time === row.firstDamage ? 'Same time' : 'Utility first'
}
export function rosterMatch(anchor: Summary, team: number, next: Summary) {
  // A repeated name or a player listed for both sides is not reliable evidence.
  const unique = (s: Summary, side: number) => {
    const all = s.rosters.flat()
    return s.rosters[side].filter((id) => id !== 'name:' && all.indexOf(id) === all.lastIndexOf(id))
  }
  const roster = new Set(unique(anchor, team))
  const overlap = next.rosters.map((_, side) => unique(next, side).filter((id) => roster.has(id)))
  const side = overlap[0].length > overlap[1].length ? 0 : 1
  const shared = overlap[side]
  if (shared.length < 3 || overlap[1 - side].length >= 3) return
  return {
    team: side as 0 | 1,
    count: shared.length,
    players: shared.map((id) => anchor.playerNames[id]),
    names: shared.filter((id) => id.startsWith('name:')).length,
  }
}
export function suggest(anchor: Summary, team: number, next: Summary) {
  const match = rosterMatch(anchor, team, next)
  if (match) return match.team
  const label = anchor.teams[team].toLowerCase().trim()
  const matching = next.teams.map((t) => t.toLowerCase().trim() === label)
  return !['', 'counter-terrorists', 'terrorists', 'ct', 't'].includes(label) && matching[0] !== matching[1]
    ? matching[0]
      ? 0
      : 1
    : undefined
}
export function selectRows(b: Board, summaries: Map<string, Summary>, baseline: boolean) {
  return b.sources.flatMap((s) =>
    s.baseline === baseline
      ? (summaries.get(s.id)?.sides ?? []).filter(
          (row) =>
            row.group === s.team &&
            (!b.side || b.side === row.side) &&
            (!b.map || b.map === row.map) &&
            (!b.buy || b.buy === row.buy) &&
            (!b.enemy || b.enemy === row.enemy),
        )
      : [],
  )
}
export function pct(a: number, b: number) {
  return b ? Math.round((a / b) * 100) + '%' : '—'
}
export function metrics(rows: Row[]) {
  const duel = rows.filter((r) => r.opener !== undefined)
  const leads = duel.filter((r) => r.opener)
  const behind = duel.filter((r) => !r.opener)
  const plants = rows.filter((r) => r.site)
  const measure = (
    title: string,
    eligible: Row[],
    hits: Row[],
    at: 'openingTime' | 'plantTime' | 'round',
  ) => ({ title, eligible, hits, at, rate: eligible.length ? hits.length / eligible.length : null })
  return [
    measure(
      'Round wins',
      rows,
      rows.filter((r) => r.win),
      'round',
    ),
    measure('Opening duels won', duel, leads, 'openingTime'),
    measure(
      'Won after first kill',
      leads,
      leads.filter((r) => r.win),
      'openingTime',
    ),
    measure(
      'Won after first death',
      behind,
      behind.filter((r) => r.win),
      'openingTime',
    ),
    measure(
      'First death traded · 5s',
      behind,
      behind.filter((r) => r.traded),
      'openingTime',
    ),
    measure(
      'T post-plants won',
      plants.filter((r) => r.side === 'T'),
      plants.filter((r) => r.side === 'T' && r.win),
      'plantTime',
    ),
    measure(
      'CT wins after plant',
      plants.filter((r) => r.side === 'CT'),
      plants.filter((r) => r.side === 'CT' && r.win),
      'plantTime',
    ),
    measure(
      'T plants by 40s',
      rows.filter((r) => r.side === 'T'),
      plants.filter((r) => r.side === 'T' && r.plantTime! <= 40),
      'plantTime',
    ),
  ]
}
export function leaders(rows: Row[]) {
  const buckets = new Map<string, Row['players']>()
  for (const row of rows)
    for (const p of row.players) {
      if (!buckets.has(p.id)) buckets.set(p.id, [])
      buckets.get(p.id)!.push(p)
    }
  return Array.from(buckets, ([id, players]) => {
    const t = playerTotals(players)
    return {
      id,
      name: players[0].name,
      ...t,
      adr: t.damageRounds ? Math.round(t.damage / t.damageRounds) : null,
      kpr: t.kills / t.rounds,
    }
  }).sort((a, b) => b.kpr - a.kpr || b.rounds - a.rounds)
}
export function breakdown(rows: Row[], key: (row: Row) => string) {
  const groups = new Map<string, Row[]>()
  for (const row of rows) {
    const label = key(row)
    if (!label) continue
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label)!.push(row)
  }
  return Array.from(groups, ([title, items]) => ({
    title,
    items,
    wins: items.filter((i) => i.win).length,
  })).sort((a, b) => b.items.length - a.items.length)
}

export function locations(rows: Row[], start: number, end: number, player = '', beforePlant = false) {
  const result = new Map<string, Map<Row, number>>()
  for (const row of rows) {
    const stop = beforePlant ? Math.min(end, row.plantTime ?? Infinity) : end
    for (const p of row.players) {
      if (player && p.id !== player) continue
      for (const v of p.visits) {
        if (v.until < start || v.from > stop || start > stop) continue
        const key = row.map + ' / ' + row.side + ' / ' + v.place
        if (!result.has(key)) result.set(key, new Map())
        const times = result.get(key)!
        times.set(row, Math.min(times.get(row) ?? Infinity, Math.max(start, v.from)))
      }
    }
  }
  return [...result]
    .map(([key, times]) => {
      const [map, side, place] = key.split(' / ')
      const total = rows.filter(
        (r) => r.map === map && r.side === side && (!player || r.players.some((p) => p.id === player)),
      ).length
      return { key, map, side, place, total, times, items: [...times.keys()] }
    })
    .sort((a, b) => b.items.length - a.items.length || a.place.localeCompare(b.place))
}
export function finishes(rows: Row[]) {
  return [
    rows.filter((r) => r.site === 'A'),
    rows.filter((r) => r.site === 'B'),
    rows.filter((r) => r.site !== 'A' && r.site !== 'B'),
  ]
}
