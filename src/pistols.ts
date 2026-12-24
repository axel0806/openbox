import { positions } from './setupEngine.ts'
import { landmark, radarPoint, radarReference } from './landmarks.ts'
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
  map = map.replace(/_night$/, '')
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
export type Spot = { X: number; Y: number; Z: number; Boosted?: boolean }
export type SpotName = Spot & { map: string; name: string }
export function detailedPosition(map: string, place: string, point?: Spot, custom: SpotName[] = []) {
  if (!point) return place
  const { X: x, Y: y, Z: z } = point
  let name = landmark(map, place, point)
  if (map === 'de_mirage') {
    if (x >= -55 && x <= 170 && y >= -2190 && y <= -1830 && z < -110 && z > -220) name = 'Underbalc'
    else if (place === 'Apartments' || (x >= -2100 && x <= -1000 && y >= 660 && y <= 900 && z > -150))
      name = 'B Apps'
    else if (place === 'B Site' && x < -2390 && y > -100 && y < 490) name = 'B Bench'
    else if (place === 'A Site' && x >= -650 && x <= -280 && y < -2070) name = 'A Default'
    else if (place === 'A Site' && x < -740 && y < -2020) name = 'Ticket'
  }
  let nearest = 96
  for (const spot of custom) {
    if (
      spot.map !== map ||
      Math.abs(spot.Z - z) > 42 ||
      radarPoint(map, spot)?.floor !== radarPoint(map, point)?.floor
    )
      continue
    const dist = Math.hypot(spot.X - x, spot.Y - y)
    if (dist <= nearest) {
      nearest = dist
      name = spot.name
    }
  }
  return point.Boosted ? 'Boosted ' + name : name
}
// A shared callout or custom name can occur on both levels. Keep the floor
// in the grouping key, but never split one hold by its radar grid square.
function formationLabel(map: string, label: string, point?: Spot) {
  const floor = point && radarPoint(map, point)?.floor
  return floor ? label + ' (' + floor + ')' : label
}
export function opposition(row: Row, second: number, exact: boolean, custom: SpotName[] = []) {
  return counts(
    row.snapshots[second]?.opposition?.map((p) => {
      const label = exact ? detailedPosition(row.map, p.place, p, custom) : lane(row.map, p.place)
      return formationLabel(row.map, label, p)
    }) ?? [],
  )
}
export function failureGroups(rows: Row[]) {
  const cases: [string, (r: Row) => boolean][] = [
    ['Lost opening duel', (r) => r.opener === false],
    ['Opening death untraded', (r) => r.opener === false && !r.traded],
    ['Won opening duel', (r) => r.opener === true],
    ['A plant', (r) => r.site === 'A'],
    ['B plant', (r) => r.site === 'B'],
    ['No confirmed plant', (r) => r.site !== 'A' && r.site !== 'B'],
    [
      'Damage before team utility',
      (r) => r.firstDamage !== undefined && (!r.firstThrow || r.firstDamage < r.firstThrow.Time),
    ],
  ]
  return cases
    .map(([label, match]) => {
      const sample = rows.filter(match)
      return { label, sample, losses: sample.filter((r) => !r.win) }
    })
    .filter((c) => c.losses.length)
    .sort((a, b) => b.losses.length - a.losses.length)
}
export function pistolReport(rows: Row[], second: number, exact: boolean, custom: SpotName[] = []) {
  const names = new Map<Row, string>()
  const mapped = new Map<string, string>()
  const spots = new Map<Row, string[]>()
  for (const row of rows) {
    const players = positions(row, second, true)
    if (!players) continue
    const labels = players.map((p, i) =>
      detailedPosition(row.map, p.place, row.snapshots[second].coords?.[i], custom),
    )
    const areas = players.map((p, i) => {
      const area = exact ? labels[i] : lane(row.map, p.place)
      if (!exact && area !== p.place) mapped.set(p.place, area)
      return formationLabel(row.map, area, row.snapshots[second].coords?.[i])
    })
    names.set(row, counts(areas))
    spots.set(
      row,
      players.map((p, i) => {
        const point = row.snapshots[second].coords?.[i]
        const ref = point && radarReference(row.map, point)
        return [p.name, labels[i], ref].filter(Boolean).join(' · ')
      }),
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
