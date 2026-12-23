import type { Row } from './prepEngine.ts'

export function positions(row: Row, second: number, intact: boolean) {
  const sample = row.snapshots[second]
  if (
    !sample ||
    !sample.alive ||
    row.players.length !== 5 ||
    (intact && sample.alive !== 5) ||
    (row.plantTime !== undefined && sample.time >= row.plantTime)
  )
    return
  const located = row.players.flatMap((p) => {
    const visit = p.visits.find((v) => v.from <= sample.time && sample.time <= v.until)
    return visit ? [{ name: p.name, place: visit.place, id: p.id }] : []
  })
  return located.length === sample.alive ? located : undefined
}

export function formation(rows: Row[], second: number, zones: string[], intact: boolean) {
  const groups = new Map<number, Row[]>()
  const lineups = new Map<string, Row[]>()
  const eligible: Row[] = []
  const stacked: Row[] = []
  const other: Row[] = []
  for (const row of rows) {
    const located = positions(row, second, intact)
    if (!located) continue
    eligible.push(row)
    const here = located.filter((p) => zones.includes(p.place))
    const count = here.length
    if (count >= 3) stacked.push(row)
    else other.push(row)
    if (!groups.has(count)) groups.set(count, [])
    groups.get(count)!.push(row)
    if (!count) continue
    const label = here
      .map((p) => p.name)
      .sort()
      .join(' + ')
    if (!lineups.has(label)) lineups.set(label, [])
    lineups.get(label)!.push(row)
  }
  return { groups, eligible, stacked, other, lineups: [...lineups].sort((a, b) => b[1].length - a[1].length) }
}

export type Series = {
  teams: [string, string]
  format: 'BO1' | 'BO3' | 'BO5'
  pool: string[]
  moves: string[]
}
export const steps = { BO1: 'BBBBBB', BO3: 'BBPPBB', BO5: 'BBPPPP' }
export function draft(s: Series) {
  const remaining = s.pool.filter((m) => !s.moves.includes(m))
  const actions = s.moves.map((map, i) => ({
    map,
    team: s.teams[i % 2],
    action: steps[s.format][i] === 'P' ? 'Pick' : 'Ban',
  }))
  const next = steps[s.format][actions.length]
  return {
    remaining,
    actions,
    next: next ? { team: s.teams[actions.length % 2], action: next === 'P' ? 'Pick' : 'Ban' } : undefined,
    played: [...actions.filter((a) => a.action === 'Pick').map((a) => a.map), ...(!next ? remaining : [])],
  }
}
export function validSeries(s: Series, maps: string[]) {
  return (
    !!s &&
    Array.isArray(s.teams) &&
    s.teams.length === 2 &&
    s.teams.every((t) => typeof t === 'string' && t.length <= 70) &&
    Object.hasOwn(steps, s.format) &&
    Array.isArray(s.pool) &&
    s.pool.length === 7 &&
    new Set(s.pool).size === 7 &&
    s.pool.every((m) => maps.includes(m)) &&
    Array.isArray(s.moves) &&
    s.moves.length <= 6 &&
    new Set(s.moves).size === s.moves.length &&
    s.moves.every((m) => s.pool.includes(m))
  )
}
const normalize = (s: string) => s.trim().toLowerCase()
export function preferences(history: Series[], team: string, map: string, format: Series['format']) {
  let samples = 0,
    bans = 0,
    picks = 0
  for (const s of history) {
    if (s.format !== format || !s.pool.includes(map) || s.moves.length !== 6) continue
    const side = s.teams.findIndex((t) => normalize(t) === normalize(team))
    if (side < 0) continue
    samples++
    if (s.moves[side] === map) bans++
    if (draft(s).actions.some((a, i) => i % 2 === side && a.action === 'Pick' && a.map === map)) picks++
  }
  return { samples, bans, picks }
}
