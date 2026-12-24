import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import maps from '../src/maps.json' with { type: 'json' }
import { landmarks, radarPoint, radarReference, landmark } from '../src/landmarks.ts'
import { detailedPosition, lane, opposition, pistolReport } from '../src/pistols.ts'
test('pistol rankings and opponent matches distinguish floors without splitting adjacent grid cells', () => {
  for (const map of ['de_nuke', 'de_train', 'de_vertigo', 'ar_baggage']) {
    const split = Number(maps[map].verticalsections.lower.AltitudeMax)
    const row = (x, z) => {
      const coords = Array.from({ length: 5 }, (_, i) => world(map, i ? 111 : x, 111, i ? split + 10 : z))
      return {
        map,
        win: true,
        players: coords.map((_, i) => ({ name: String(i), visits: [{ place: 'Hall', from: 0, until: 20 }] })),
        snapshots: {
          12: { time: 12, alive: 5, coords, opposition: coords.map((p) => ({ ...p, place: 'Hall' })) },
        },
      }
    }
    const rows = [row(99, split), row(101, split), row(99, split - 1)]
    const custom = rows.map((r) => ({ ...r.snapshots[12].coords[0], map, name: 'Hold' }))
    for (const exact of [true, false]) {
      const report = pistolReport(rows, 12, exact, custom)
      assert.deepEqual(
        report.groups.map((g) => g.items.length),
        [2, 1],
      )
      assert.match(report.names.get(rows[2]), /\(lower\)/)
      for (const r of rows) assert.equal(report.names.get(r), opposition(r, 12, exact, custom))
    }
  }
})
test('off-radar Nuke Ramp and Secret holds retain floors for both teams', () => {
  const map = 'de_nuke'
  const row = (z) => {
    const coords = Array.from({ length: 5 }, (_, i) => world(map, i ? 110 : -2, 100, i ? -490 : z))
    const opposition = coords.map((p, i) => ({ ...p, place: i ? 'Secret' : 'Ramp' }))
    return {
      map,
      win: true,
      players: opposition.map(({ place }) => ({ visits: [{ place, from: 0, until: 20 }] })),
      snapshots: { 12: { time: 12, alive: 5, coords, opposition } },
    }
  }
  const rows = [row(-495), row(-496)]
  for (const exact of [true, false]) {
    const report = pistolReport(rows, 12, exact)
    assert.equal(report.groups.length, 2)
    assert.match(report.names.get(rows[1]), exact ? /Ramp \(lower\)/ : /B \(lower\)/)
    for (const r of rows) assert.equal(report.names.get(r), opposition(r, 12, exact))
  }
  const upper = rows[0].snapshots[12].coords[0]
  assert.equal(detailedPosition(map, 'Ramp', upper, [{ map, ...upper, Z: -496, name: 'Downstairs' }]), 'Ramp')
})
test('recorded callouts retain direction and side when nearby areas disagree', () => {
  for (const [map, place, x, y, expected] of [
    ['de_dust2', 'Upper Tunnel', 58, 112, 'Upper tunnels exit'],
    ['de_dust2', 'Lower Tunnel', 58, 112, 'Lower Tunnel'],
    ['de_dust2', 'B Site', 104, 108, 'B Car'],
    ['de_overpass', 'Short B', 249, 142, 'B Short exit'],
    ['de_overpass', 'Long A', 145, 78, 'A Long exit'],
    ['de_overpass', 'Long B', 145, 78, 'Long B'],
    ['de_ancient', 'Top Mid', 192, 233, 'Top Mid'],
    ['de_ancient', 'Donut', 139, 182, 'Donut east'],
    ['de_cache', 'Checkers', 180, 275, 'B Checkers'],
    ['de_cache', 'Garage', 286, 220, 'Mid garage'],
  ])
    assert.equal(landmark(map, place, world(map, x, y)), expected)
  assert.equal(lane('de_ancient_night', 'Donut'), 'A')
})
function world(map, x, y, Z = 0) {
  const m = maps[map]
  return { X: Math.round(m.pos_x + x * 2.56 * m.scale), Y: Math.round(m.pos_y - y * 2.56 * m.scale), Z }
}
test('every shipped radar and floor resolves anchors with integer demo coordinates', () => {
  for (const file of readdirSync('public/radars').filter((f) => f.endsWith('.png'))) {
    const map = file.replace(/(_lower)?\.png$/, '')
    if (map === 'de_mirage') continue
    const z =
      Number(maps[map].verticalsections?.lower.AltitudeMax ?? 0) + (file.includes('_lower') ? -100 : 100)
    const key = radarPoint(map, world(map, 100, 100, z)).key
    assert.ok(landmarks[key]?.length, map)
    for (const [name, x, y, , site] of landmarks[key]) {
      assert.equal(
        detailedPosition(map, site ? site + ' Site' : '', world(map, x, y, z)),
        name,
        map + ' ' + name,
      )
    }
  }
})
test('multilevel maps separate altitude, landmark, grid and saved labels', () => {
  for (const map of ['de_nuke', 'de_train', 'de_vertigo', 'ar_baggage']) {
    const split = Number(maps[map].verticalsections.lower.AltitudeMax)
    const low = world(map, 230, 200, split - 1),
      high = { ...low, Z: split + 1 }
    assert.notEqual(radarReference(map, low), radarReference(map, high))
    assert.notEqual(detailedPosition(map, '', high, [{ ...low, map, name: 'Lower hold' }]), 'Lower hold')
  }
})
test('landmark bounds, conflicting callouts, fallback and alias handling', () => {
  const p = { X: 347, Y: 2766, Z: 160 }
  assert.equal(landmark('de_inferno', 'B Site', p), 'B Fountain')
  assert.equal(landmark('de_inferno', 'A Site', p), 'A Site')
  assert.equal(landmark('de_inferno', 'B Site', { ...p, X: p.X + 160 }), 'B Site')
  assert.equal(landmark('de_inferno', 'Banana', p), 'Banana')
  assert.equal(landmark('unknown', 'Somewhere', p), 'Somewhere')
  assert.equal(landmark('de_ancient_night', 'A Site', world('de_ancient', 118, 105)), 'A Default')
  assert.equal(radarReference('rush_001', world('rush_001', 110, 185)), 'F10')
  assert.equal(radarReference('cs_office', { ...p, X: NaN }), '')
})
