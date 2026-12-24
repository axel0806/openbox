import maps from './maps.json' with { type: 'json' }
type Point = { X: number; Y: number; Z: number }
type Anchor = [name: string, x: number, y: number, radius: number, site?: 'A' | 'B']
// Hand-placed on the unrotated bundled overviews at 400x400, origin top left.
// Keep radii local to visible features. Prefer specific demo callouts over nearby anchors.
export const landmarks: Record<string, Anchor[]> = {
  de_inferno: [
    ['B Fountain', 194, 88, 10, 'B'],
    ['B Back site', 179, 82, 8, 'B'],
    ['Coffins', 211, 64, 8, 'B'],
    ['Construction', 225, 42, 12],
    ['Top Banana', 191, 152, 10],
    ['Banana bend', 175, 196, 10],
    ['Bottom Banana', 171, 237, 10],
    ['Arch', 304, 216, 10],
    ['A Truck side', 316, 269, 8, 'A'],
    ['A Back site', 333, 283, 8, 'A'],
    ['Pit', 358, 312, 10],
    ['A Balcony', 309, 321, 8],
    ['Top Mid', 276, 268, 10],
    ['Second Mid exit', 237, 322, 10],
  ],
  de_dust2: [
    ['B Back platform', 49, 39, 12, 'B'],
    ['B Default', 83, 55, 9, 'B'],
    ['B Car', 104, 108, 9, 'B'],
    ['B Doors', 111, 79, 9],
    ['Upper tunnels exit', 58, 112, 9],
    ['Lower tunnels stairs', 118, 182, 9],
    ['Mid Doors', 184, 111, 10],
    ['Xbox', 177, 154, 8],
    ['Short stairs', 253, 127, 11],
    ['A Default', 319, 68, 9, 'A'],
    ['Goose', 349, 33, 12, 'A'],
    ['A Ramp', 350, 94, 12],
    ['Long corner', 343, 195, 11],
    ['Pit', 351, 246, 13],
    ['Long doors', 273, 227, 10],
  ],
  de_ancient: [
    ['A Back site', 80, 89, 9, 'A'],
    ['A Default', 118, 105, 10, 'A'],
    ['A Main exit', 90, 127, 9],
    ['Donut west', 107, 182, 6],
    ['Donut east', 139, 182, 6],
    ['Donut north', 124, 169, 6],
    ['Donut south', 124, 195, 6],
    ['Temple', 125, 69, 9],
    ['Top Mid', 191, 130, 9],
    ['Mid boxes', 193, 188, 12],
    ['Bottom Mid', 192, 233, 10],
    ['B Back site', 325, 168, 9, 'B'],
    ['B Default', 301, 163, 10, 'B'],
    ['B Ramp', 307, 210, 10],
    ['Cave exit', 267, 175, 9],
    ['B Long bend', 321, 267, 11],
  ],
  de_anubis: [
    ['A Pillar', 298, 106, 10, 'A'],
    ['A Back site', 315, 95, 9, 'A'],
    ['A Main entrance', 326, 136, 9],
    ['A Connector', 262, 145, 10],
    ['B Pillar', 135, 199, 9, 'B'],
    ['B Main entrance', 103, 216, 10],
    ['B Back site', 119, 177, 9, 'B'],
    ['Palace corner', 159, 163, 9],
    ['Mid Doors', 206, 196, 9],
    ['Bridge south', 203, 244, 10],
    ['Canal bend', 280, 225, 10],
    ['Boat', 284, 190, 10],
  ],
  de_overpass: [
    ['A Truck', 181, 74, 9, 'A'],
    ['A Default', 201, 83, 9, 'A'],
    ['Bank entrance', 209, 48, 9],
    ['A Long exit', 145, 78, 10],
    ['Long tree', 90, 169, 12],
    ['Toilets bend', 190, 151, 10],
    ['Fountain', 172, 284, 12],
    ['B Pillar', 292, 129, 9, 'B'],
    ['B Barrels', 274, 105, 8, 'B'],
    ['B Short exit', 249, 142, 8],
    ['Monster exit', 336, 127, 10],
    ['Water', 279, 187, 12],
    ['Connector stairs', 214, 210, 8],
  ],
  de_nuke: [
    ['A Silos', 230, 201, 8, 'A'],
    ['A Hut side', 213, 215, 7, 'A'],
    ['A Main door', 232, 242, 7],
    ['Hut', 206, 219, 6],
    ['Lobby center', 188, 214, 9],
    ['Ramp turn', 230, 144, 11],
    ['Outside silo', 197, 254, 10],
    ['Garage entrance', 278, 252, 9],
    ['Yard red box', 230, 285, 8],
    ['Secret entrance', 271, 286, 7],
  ],
  de_nuke_lower: [
    ['B Silos', 229, 216, 9, 'B'],
    ['B Ramp side', 229, 182, 10, 'B'],
    ['B Decon side', 229, 235, 7, 'B'],
    ['Lower ramp', 229, 144, 10],
    ['Control room', 259, 197, 8],
    ['Lower tunnels bend', 258, 253, 8],
  ],
  de_vertigo: [
    ['B Default', 89, 95, 10, 'B'],
    ['B Back site', 66, 85, 9, 'B'],
    ['B Stairs top', 79, 149, 10],
    ['Mid boxes', 163, 146, 11],
    ['Mid bend', 153, 196, 11],
    ['A Default', 281, 231, 9, 'A'],
    ['A Back site', 292, 207, 9, 'A'],
    ['A Ramp top', 287, 257, 10],
    ['A Ramp bend', 291, 298, 11],
    ['A Short corner', 221, 218, 8],
  ],
  de_vertigo_lower: [
    ['Lower B stairs', 78, 179, 11],
    ['Lower Mid bend', 145, 200, 11],
    ['Lower A approach', 226, 231, 11],
    ['Lower spawn stairs', 108, 274, 11],
  ],
  de_train: [
    ['A Red', 210, 174, 11, 'A'],
    ['A Bomb train', 258, 210, 10, 'A'],
    ['A Ivy side', 279, 155, 9, 'A'],
    ['Ivy bend', 320, 67, 11],
    ['A Main exit', 164, 155, 9],
    ['B Bomb train', 217, 323, 10, 'B'],
    ['B Back train', 276, 300, 10, 'B'],
    ['B Ramp exit', 171, 298, 10],
    ['B Lower train', 246, 347, 8, 'B'],
  ],
  de_train_lower: [
    ['Underpass stairs', 134, 139, 9],
    ['Lower passage', 155, 183, 10],
    ['Lower exit', 154, 219, 9],
  ],
  de_cache: [
    ['A Default', 126, 107, 11, 'A'],
    ['A Back site', 151, 92, 10, 'A'],
    ['A Main entrance', 188, 152, 10],
    ['Mid garage', 286, 220, 12],
    ['Mid boxes', 231, 218, 10],
    ['B Default', 137, 323, 10, 'B'],
    ['B Back site', 119, 302, 9, 'B'],
    ['B Checkers', 180, 275, 9],
    ['B Main exit', 179, 306, 10],
  ],
  de_cbble: [
    ['A Truck', 139, 101, 12, 'A'],
    ['A Long exit', 92, 147, 10],
    ['A Courtyard', 119, 130, 11],
    ['Mid arch', 107, 219, 10],
    ['B Fountain', 315, 300, 12, 'B'],
    ['B Platform', 352, 262, 12, 'B'],
    ['B Doors', 260, 295, 10],
    ['B Long corner', 314, 239, 10],
  ],
  cs_office: [
    ['Garage van', 89, 366, 14],
    ['Garage stairs', 122, 299, 9],
    ['Front yard', 64, 226, 14],
    ['Main hall junction', 183, 169, 10],
    ['Side hall bend', 235, 91, 9],
    ['Conference table', 378, 190, 11],
    ['Office cubicles', 315, 126, 11],
    ['Back yard', 262, 333, 14],
  ],
  cs_italy: [
    ['Market stalls', 266, 255, 14],
    ['Market arch', 244, 220, 10],
    ['Long hall bend', 289, 107, 10],
    ['Apartments stairs', 187, 99, 10],
    ['Mid crossing', 213, 146, 10],
    ['West alley bend', 111, 207, 10],
    ['Spawn fork', 166, 332, 11],
  ],
  ar_baggage: [
    ['Upper bridge center', 200, 198, 13],
    ['West catwalk', 107, 198, 12],
    ['East catwalk', 296, 198, 12],
    ['North stairs', 199, 102, 12],
    ['South stairs', 200, 295, 12],
  ],
  ar_baggage_lower: [
    ['Lower conveyor center', 200, 199, 15],
    ['Lower west crossing', 136, 198, 11],
    ['Lower east crossing', 263, 198, 11],
    ['Lower north stairs', 200, 141, 10],
    ['Lower south stairs', 200, 259, 10],
  ],
  ar_shoots: [
    ['West tower', 103, 173, 13],
    ['East tower', 297, 226, 13],
    ['North middle steps', 181, 123, 12],
    ['South middle steps', 220, 273, 12],
    ['North cover', 182, 178, 11],
    ['South cover', 218, 220, 11],
  ],
}
export function radarFloor(map: string, p: Point) {
  const meta = Object.hasOwn(maps, map) ? maps[map as keyof typeof maps] : undefined
  if (!meta || !Number.isFinite(p.Z)) return ''
  const split = (meta as { verticalsections?: { lower: { AltitudeMax: string } } }).verticalsections
  return split ? (p.Z < Number(split.lower.AltitudeMax) ? 'lower' : 'upper') : ''
}
export function radarPoint(map: string, p: Point) {
  const meta = Object.hasOwn(maps, map) ? maps[map as keyof typeof maps] : undefined
  if (!meta || ![p.X, p.Y, p.Z].every(Number.isFinite)) return
  const x = (((p.X - meta.pos_x) / meta.scale) * 400) / 1024,
    y = (((meta.pos_y - p.Y) / meta.scale) * 400) / 1024
  if (x < 0 || y < 0 || x >= 400 || y >= 400) return
  const floor = radarFloor(map, p)
  const key = map.replace(/_night$/, '') + (floor === 'lower' ? '_lower' : '')
  return { x, y, key, floor }
}
export function landmark(map: string, place: string, p: Point) {
  const point = radarPoint(map, p)
  if (!point) return place
  const { x, y, key } = point
  let name = '',
    distance = Infinity
  for (const [label, u, v, r, site] of landmarks[key] ?? []) {
    const d = Math.hypot(x - u, y - v)
    if (d > r || d >= distance) continue
    if (site && place && place !== site + ' Site') continue
    if (!site && (place === 'A Site' || place === 'B Site')) continue
    const qualifiers =
      place
        .toLowerCase()
        .match(/\b(a|b|upper|lower|top|bottom|north|south|east|west|short|long|second|alt|back|front)\b/g) ??
      []
    const tokens = label.toLowerCase().split(/\s+/)
    if (!site && qualifiers.some((word) => !tokens.includes(word))) continue
    if (
      !site &&
      place &&
      !/^(?:Mid|Outside|Yard|Hallway|Alley|Courtyard|Warehouse|Garage|Lobby|Ramp|Tunnel|Upper|Lower|Main Hall|Back Yard|Front Yard|T Spawn|CT Spawn)$/i.test(
        place,
      ) &&
      !place
        .toLowerCase()
        .split(/\s+/)
        .some((word) => word.length > 2 && label.toLowerCase().includes(word))
    )
      continue
    distance = d
    name = label
  }
  if (name) return name
  return place || radarReference(map, p)
}
export function radarReference(map: string, p: Point) {
  const pt = radarPoint(map, p)
  if (!pt) return radarFloor(map, p)
  return [pt.floor, String.fromCharCode(65 + Math.floor(pt.x / 20)) + (Math.floor(pt.y / 20) + 1)]
    .filter(Boolean)
    .join(' ')
}
