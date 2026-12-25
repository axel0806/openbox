import type { Match, Round } from './model.ts'
import { analyzeClips, playerTotals } from './statsEngine.ts'
import { matchKey } from './playlist.ts'
import { placeName } from './callouts.ts'

export function identity(r: Round, i: number) {
  const id = r.IDs?.[i]
  return id && id !== '0' ? id : 'name:' + r.Players[i]
}

export function personalIndex(game: Match) {
  const key = matchKey(game)
  const { rounds } = analyzeClips(game.Rounds.map((_, n) => ({ game, n })))
  return rounds.flatMap(({ round: r, clip, teams, players, moments, opening }) => {
    const location = r.Frames.find((f) => f.Time >= 12)
    const lastAlive = new Map<number, { time: number; against: number }>()
    for (const f of r.Frames) {
      const alive: number[][] = [[], []]
      f.P.forEach((p, i) => {
        if (p.HP > 0) alive[Number(i >= r.CT)].push(i)
      })
      for (const side of [0, 1]) {
        const [slot] = alive[side]
        if (alive[side].length === 1 && alive[1 - side].length && !lastAlive.has(slot))
          lastAlive.set(slot, { time: f.Time, against: alive[1 - side].length })
      }
    }
    const names = new Set(r.Players)
    return players.flatMap((p) => {
      if (names.size !== r.Players.length && r.Players.filter((n) => n === p.name).length !== 1) return []
      const i = p.slot,
        side = Number(i >= r.CT)
      const duels = moments
        .filter((m) => m.enemyKill && (m.actor === i || m.victim === i))
        .map((m) => ({
          won: m.actor === i,
          opponent: r.Players[(m.actor === i ? m.victim : m.actor)!],
          weapon: m.event.Weapon || 'Unknown',
          time: m.event.Time,
          opening: m === opening,
          trade: m.actor === i && m.trades.length > 0,
        }))
      const utility = moments
        .filter((m) => m.actor === i && m.utility)
        .map((m) => ({ name: m.utility, time: m.event.Time }))
      const state = location?.P[i]
      const clutch = lastAlive.get(i)
      return [
        {
          ...p,
          id: identity(r, i),
          demo: game.id,
          key,
          map: game.Map,
          n: clip.n,
          duration: r.Duration,
          teams: r.Teams.join(' vs '),
          side: teams[side].side,
          buy: teams[side].buy,
          enemy: teams[1 - side].buy,
          won: r.Winner === side,
          decided: r.Winner === 0 || r.Winner === 1,
          swing: Number.isFinite(r.Impact?.[i]?.Swing) ? r.Impact?.[i]?.Swing : undefined,
          duels,
          utility,
          clutch: clutch && clutch.time > 0 ? clutch : undefined,
          position: state?.HP ? placeName(state.Place, game.Map) : '',
          gun: r.Frames[0]?.P[i]?.Gun || 'No primary',
          death: duels.find((d) => !d.won)?.time,
          opening: duels.find((d) => d.opening)?.time,
        },
      ]
    })
  })
}
export type PersonalRow = ReturnType<typeof personalIndex>[number]
export type MomentRef = { row: PersonalRow; time: number; until?: number }
export function partition<T>(rows: T[], label: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const r of rows) {
    const key = label(r)
    if (!key) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(r)
  }
  return [...groups].sort((a, b) => b[1].length - a[1].length)
}
export function record(rows: PersonalRow[]) {
  const sums = playerTotals(rows)
  return {
    ...sums,
    wins: rows.filter((r) => r.won).length,
    kpr: rows.length ? sums.kills / rows.length : 0,
    adr: sums.damageRounds ? Math.round(sums.damage / sums.damageRounds) : null,
  }
}
export function coaching(rows: PersonalRow[]) {
  const choices: { title: string; description: string; items: MomentRef[] }[] = []
  function add(title: string, description: string, pick: (r: PersonalRow) => number | undefined) {
    const items = rows.flatMap((row) => {
      const time = pick(row)
      return time === undefined
        ? []
        : [
            {
              row,
              time,
              until:
                row.clutch?.time === time
                  ? row.duration
                  : row.kills >= 2 && row.duels[0]?.time === time
                    ? row.duels.at(-1)?.time
                    : undefined,
            },
          ]
    })
    choices.push({
      title,
      description,
      items: items.map((item) => ({
        ...item,
        until: item.until !== undefined && item.until > item.time ? item.until : undefined,
      })),
    })
  }
  add('Opening deaths', 'First enemy kill of the round', (r) => (r.openLosses ? r.opening : undefined))
  add('Untraded deaths', 'No teammate killed the attacker within 5s', (r) =>
    r.tradedDeaths ? undefined : r.death,
  )
  add('Clutch losses', 'Last alive against at least one opponent', (r) =>
    !r.won ? r.clutch?.time : undefined,
  )
  add('Entry wins', 'Won the opening duel', (r) => (r.openWins ? r.opening : undefined))
  add('Trade kills', 'First reply within 5s of a teammate’s death', (r) => r.duels.find((d) => d.trade)?.time)
  add('Multi-kills', 'At least two kills in a round', (r) =>
    r.kills >= 2 ? r.duels.find((d) => d.won)?.time : undefined,
  )
  add('Clutch wins', 'Team won after you became last alive', (r) => (r.won ? r.clutch?.time : undefined))
  add('Early deaths', 'Killed within the first 20s', (r) =>
    r.death !== undefined && r.death <= 20 ? r.death : undefined,
  )
  return choices
}
