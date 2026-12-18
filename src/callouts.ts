import type { Round, Vec } from './model.ts'

const aliases = new Map(
  Object.entries({
    CTSpawn: 'CT Spawn',
    TSpawn: 'T Spawn',
    TRamp: 'A Ramp',
    TopofMid: 'Top Mid',
    SnipersNest: 'Window',
    Middle: 'Mid',
    BombsiteA: 'A Site',
    BombsiteB: 'B Site',
    PalaceInterior: 'Palace',
    Shop: 'Market',
    Catwalk: 'Catwalk',
  }),
)
export function placeName(raw?: string, map = '') {
  if (!raw) return ''
  if (map !== 'de_mirage' && ['TRamp', 'Shop', 'SnipersNest'].includes(raw))
    return raw === 'TRamp' ? 'T Ramp' : raw === 'Shop' ? 'Shop' : 'Sniper’s Nest'
  return aliases.get(raw) ?? raw.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
}
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
export function lookupPlace(input: string, places: string[]) {
  const name = key(input)
  return places.find(
    (p) =>
      key(p) === name ||
      [...aliases].some(([raw, label]) => label === p && key(raw) === name) ||
      (p === 'Catwalk' && ['short', 'cat'].includes(name)) ||
      (p === 'Apartments' && name === 'apps') ||
      (p === 'A Site' && name === 'sitea') ||
      (p === 'B Site' && name === 'siteb'),
  )
}
// Pick an observed position close to the center of the samples, so labels
// stay on walkable ground even in L-shaped rooms.
export function callouts(map: string, rounds: Round[]) {
  const groups = new Map<string, Vec[]>()
  for (const round of rounds)
    for (const frame of round.Frames)
      for (const p of frame.P) {
        if (!p.Place || p.HP <= 0) continue
        let points = groups.get(p.Place)
        if (!points) {
          points = []
          groups.set(p.Place, points)
        }
        if (points.length < 2500) points.push([p.X, p.Y])
      }
  return [...groups]
    .map(([raw, points]) => {
      let x = 0,
        y = 0
      for (const point of points) {
        x += point[0] / points.length
        y += point[1] / points.length
      }
      const distance = (p: Vec) => (p[0] - x) ** 2 + (p[1] - y) ** 2
      return {
        name: placeName(raw, map),
        center: points.reduce((a, b) => (distance(a) < distance(b) ? a : b)),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}
