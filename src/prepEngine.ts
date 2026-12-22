import type { Match } from './model.ts'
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
      return [
        {
          group,
          id: game.id,
          map: game.Map,
          key,
          n: clip.n,
          teams: round.Teams.join(' vs '),
          win: round.Winner === team,
          side: teams[team].side,
          buy: teams[team].buy,
          enemy: teams[1 - team].buy,
          opener,
          openingTime: opening?.event.Time,
          traded,
          site: plant?.site,
          plantTime: plant?.event.Time,
          players: players.map((p, i) => {
            const state = at?.P[p.slot]
            return {
              ...p,
              id: roster[i],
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
  return { teams: first.Teams, rosters, map: game.Map, rounds: game.Rounds.length, sides: safe }
}
export type Summary = ReturnType<typeof summarize>
export type Row = Summary['sides'][number]
export function suggest(anchor: Summary, team: number, next: Summary) {
  const overlap = next.rosters.map((ids) => ids.filter((id) => anchor.rosters[team].includes(id)).length)
  if (Math.max(...overlap) >= 3 && overlap[0] !== overlap[1]) return overlap[0] > overlap[1] ? 0 : 1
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
