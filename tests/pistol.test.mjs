import test from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { summarize, contactOrder } from '../src/prepEngine.ts'
import { loadout, pistolReport, pace, detailedPosition, opposition, failureGroups } from '../src/pistols.ts'

const game = JSON.parse(gunzipSync(readFileSync('server/example.json.gz')))
game.id = 'example'
const data = summarize(game)
const [ct, t] = ['CT', 'T'].map((side) => data.sides.find((r) => r.side === side && r.pistol))
test('detailed setups separate floors, teammate boosts, custom spots and opposing formations', () => {
  const floor = { X: 50, Y: -2000, Z: -164 }
  assert.equal(detailedPosition('de_mirage', 'A Site', floor), 'Underbalc')
  assert.equal(detailedPosition('de_mirage', 'Palace', { ...floor, Z: -30 }), 'Palace')
  assert.equal(
    detailedPosition('de_mirage', 'Apartments', { X: -1300, Y: 800, Z: -60, Boosted: true }),
    'Boosted B Apps',
  )
  const custom = [{ ...floor, map: 'de_mirage', name: 'Shadow' }]
  assert.equal(detailedPosition('de_mirage', 'A Site', floor, custom), 'Shadow')
  assert.equal(detailedPosition('de_mirage', 'Palace', { ...floor, Z: -30 }, custom), 'Palace')
  assert.equal(detailedPosition('de_inferno', 'A Site', floor, custom), 'A Site')
  assert.equal(opposition(ct, 12, true), pistolReport([t], 12, true).names.get(t))
  assert.equal(ct.opponent, 'Apex')
  assert.equal(t.opponent, 'North')
})
test('failure rates include wins under the same conditions and exclude unrelated rounds', () => {
  const rows = [ct, { ...ct, win: true }, { ...ct, win: true, site: 'A' }]
  const b = failureGroups(rows).find((c) => c.label === 'B plant')
  assert.equal(b.sample.length, 2)
  assert.deepEqual(b.losses, [ct])
  assert.deepEqual(failureGroups([t]), [])
})
test('pistols use score and separate the two teams, starting equipment and throw times', () => {
  assert.equal(data.sides.filter((r) => r.pistol).length, 2)
  assert.equal(loadout(ct), '3 armor · 1 Flashbang · 1 kit')
  assert.equal(ct.firstThrow.Time, 22.078)
  assert.equal(t.firstThrow.Time, 13.859)
  assert.equal(ct.hasContacts, false)
  const half = structuredClone(game)
  half.Rounds = half.Rounds.slice(0, 2)
  half.Rounds[0].Score = [8, 4]
  half.Rounds[1].Score = [9, 4]
  assert.deepEqual(
    summarize(half)
      .sides.filter((r) => r.pistol)
      .map((r) => r.n),
    [0, 0],
  )
})
test('rank formations independent of player order, exclude incomplete data, separate exact spots', () => {
  const alternate = structuredClone(ct)
  alternate.players.reverse()
  alternate.players.forEach((p) =>
    p.visits.forEach((v) => {
      if (v.place === 'Market') v.place = 'B Site'
    }),
  )
  const missing = { ...ct, snapshots: [] }
  const rushed = {
    ...ct,
    players: ct.players.map((p) => ({ ...p, visits: [{ from: 0, until: 20, place: 'A Site' }] })),
  }
  const rows = [rushed, ct, alternate, missing]
  const report = pistolReport(rows, 12, false)
  assert.equal(report.groups[0].title, '1 A · 2 B · 1 CT Spawn · 1 Mid')
  assert.deepEqual(report.groups[0].items, [ct, alternate])
  assert.equal(report.names.size, 3)
  assert.deepEqual(report.missing, [missing])
  assert.equal(pistolReport(rows, 12, true).groups.length, 3)
  assert.equal(pistolReport([{ ...ct, plantTime: 10 }], 12, true).names.size, 0)
})
test('pace separates missing events and ties from observed order', () => {
  assert.deepEqual(
    pace([ct, t, {}], (r) => r.firstThrow?.Time, 13.859).map((g) => g.length),
    [1, 1, 1],
  )
  assert.equal(contactOrder(ct), '')
  assert.equal(contactOrder({ ...ct, firstDamage: 20 }), 'Damage first')
  assert.equal(contactOrder({ ...t, firstDamage: 20 }), 'Utility first')
  assert.equal(contactOrder({ ...t, firstDamage: 13.859 }), 'Same time')
  assert.equal(contactOrder({ firstDamage: 8 }), 'Damage first')
})
