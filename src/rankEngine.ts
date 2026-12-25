import { partition, record, type PersonalRow } from './personalEngine.ts'

export function positionKey(row: PersonalRow) {
  return row.position ? JSON.stringify([row.map, row.side, row.position]) : ''
}

export function line(items: PersonalRow[]) {
  const t = record(items)
  const decided = items.filter((r) => r.decided).length
  const swings = items.flatMap((r) => (r.swing == null ? [] : [r.swing]))
  return {
    items,
    t,
    swingCount: swings.length,
    decided,
    values: {
      Rounds: items.length,
      'K / D': t.deaths ? t.kills / t.deaths : t.kills ? Infinity : null,
      KPR: t.kpr,
      DPR: t.deaths / items.length,
      ADR: t.damageRounds ? t.damage / t.damageRounds : null,
      KAST: t.kastRounds ? t.kast / t.kastRounds : null,
      Openings: t.openWins + t.openLosses ? t.openWins / (t.openWins + t.openLosses) : null,
      'Trades/R': t.tradeKills / items.length,
      'Win %': decided ? t.wins / decided : null,
      Swing: swings.length ? swings.reduce((a, b) => a + b, 0) / swings.length : null,
    },
  }
}
export type Metric = keyof ReturnType<typeof line>['values']
export function leaderboard(
  sample: PersonalRow[],
  position: string,
  minimum: number,
  metric: Metric,
  ascending: boolean,
) {
  const ranked = partition(position ? sample.filter((r) => positionKey(r) === position) : sample, (r) => r.id)
    .filter(([, items]) => items.length >= minimum)
    .map(([id, items]) => ({ id, ...line(items) }))
  return ranked.sort((a, b) => {
    const x = a.values[metric],
      y = b.values[metric]
    if (x !== y) {
      if (x === null) return 1
      if (y === null) return -1
      return ascending ? x - y : y - x
    }
    return b.items.length - a.items.length || a.id.localeCompare(b.id)
  })
}
