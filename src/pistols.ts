import { positions } from './setupEngine.ts'
import { breakdown, type Row } from './prepEngine.ts'

// Approximate lanes, not final destinations. Unmapped callouts keep their original names.
const lanes: Record<string, string[][]> = {
  de_inferno: [
    ['Apartments', 'Pit', 'Graveyard', 'Balcony', 'Library', 'Arch', 'Porch', 'Long A', 'Short A'],
    ['Banana', 'Ruins', 'Construction', 'Fountain', 'Coffins'],
    ['Second Mid', 'Top Mid', 'Alt Mid'],
  ],
  de_mirage: [
    ['A Ramp', 'Palace', 'Palace Alley', 'Scaffolding', 'Stairs', 'Jungle'],
    ['Apartments', 'Market', 'Truck', 'Back Alley'],
    ['Top Mid', 'Window', 'Connector', 'Underpass', 'Ladder', 'Catwalk'],
  ],
  de_dust2: [
    ['Long A', 'Long Doors', 'Pit', 'Extended A', 'Short Stairs', 'Catwalk'],
    ['Upper Tunnel', 'B Doors', 'B Ramp', 'B Platform'],
    ['Top Mid', 'Mid Doors', 'Lower Tunnel'],
  ],
  de_ancient: [
    ['A Main', 'Donut', 'A Ramp'],
    ['B Ramp', 'Cave', 'B Main'],
    ['Top Mid', 'House'],
  ],
  de_anubis: [
    ['A Main', 'Heaven', 'Fountain'],
    ['B Main', 'Pillar', 'Alley'],
    ['Bridge', 'Mid Doors'],
  ],
  de_nuke: [
    ['Hut', 'Squeaky', 'Rafters', 'Heaven'],
    ['Ramp', 'Decon', 'Control', 'Toxic'],
    ['Outside', 'Garage', 'Secret'],
  ],
  de_overpass: [
    ['Long A', 'Restroom', 'Bank', 'Fountain'],
    ['Water', 'Monster', 'Short B', 'Construction', 'Underpass'],
    ['Connector'],
  ],
}
export function lane(map: string, place: string) {
  if (place === 'A Site' || place === 'B Site') return place[0]
  if (place === 'Mid' || place === 'Top Mid') return 'Mid'
  const i = lanes[map]?.findIndex((list) => list.includes(place)) ?? -1
  return ['A', 'B', map === 'de_nuke' ? 'Outside' : 'Mid'][i] ?? place
}
function counts(values: string[]) {
  const totals = new Map<string, number>()
  for (const value of values) totals.set(value, (totals.get(value) ?? 0) + 1)
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, n]) => n + ' ' + key)
    .join(' · ')
}
export function loadout(row: Row) {
  const gear = row.pistol?.gear
  if (gear?.length !== 5 || gear.some((g) => !g)) return ''
  const equipment = gear.flatMap((g) =>
    g ? [...(g.armor ? ['armor'] : []), ...(g.kit ? ['kit'] : []), ...g.utility] : [],
  )
  return counts(equipment) || 'No armor, kits or utility'
}
export function pistolReport(rows: Row[], second: number, exact: boolean) {
  const names = new Map<Row, string>()
  const mapped = new Map<string, string>()
  const spots = new Map<Row, string[]>()
  for (const row of rows) {
    const players = positions(row, second, true)
    if (!players) continue
    const areas = players.map((p) => {
      const area = exact ? p.place : lane(row.map, p.place)
      if (area !== p.place) mapped.set(p.place, area)
      return area
    })
    names.set(row, counts(areas))
    spots.set(
      row,
      players.map((p) => p.name + ' · ' + p.place),
    )
  }
  const groups = breakdown(rows, (r) => names.get(r) ?? '')
  const missing = rows.filter((r) => !names.has(r))
  return { groups, missing, names, mapped, spots }
}
export function pace(rows: Row[], time: (r: Row) => number | undefined, threshold: number) {
  const early: Row[] = [],
    later: Row[] = [],
    none: Row[] = []
  for (const row of rows) {
    const t = time(row)
    if (t === undefined) none.push(row)
    else if (t <= threshold) early.push(row)
    else later.push(row)
  }
  return [early, later, none]
}
