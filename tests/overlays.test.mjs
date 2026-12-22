import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, expiry, flight, sampleOverlays, inBox } from '../src/overlays.ts'
import { clean, matches } from '../src/model.ts'

const smoke = {
  Player: 'A',
  Kind: 'Utility',
  Time: 1,
  Land: 4,
  Path: [
    [0, 0],
    [10, 10],
    [30, 10],
  ],
  Samples: [1, 2, 4],
  Weapon: 'Smoke Grenade',
}
const P = ['A', 'B', 'C', 'D'].map((_, i) => ({ HP: 100, X: i, Y: 0, Gun: i === 3 ? 'AK-47' : 'AWP' }))
const round = {
  Players: ['A', 'B', 'C', 'D'],
  CT: 3,
  Teams: ['One', 'Two'],
  Frames: [{ Time: 0, P }],
  Duration: 40,
  Events: [smoke],
}
const overlay = { index: 7, number: 8, offset: 2, round }
test('synced utility follows event samples and expires independently of the reference round', () => {
  assert.deepEqual(flight(smoke, 1.5), [5, 5])
  assert.deepEqual(flight(smoke, 3), [20, 10])
  assert.equal(expiry(smoke), 22)
  const at = (t) => sampleOverlays([overlay], t, 'CT', '', defaults, true)
  assert.deepEqual(at(1)[0].throws[0].point, [20, 10])
  assert.equal(at(20)[0].throws.length, 0)
  assert.equal(at(39).length, 0)
})
test('box selection handles reverse dragging, filters and one hit per round', () => {
  const samples = (view) => sampleOverlays([overlay], 1, '', '', { ...defaults, ...view }, true)
  const ids = (view) => inBox(samples(view), [30, 30], [-1, -1], (p) => p)
  assert.deepEqual(ids({}), [7])
  assert.deepEqual(ids({ dots: false, players: ['B', 'D'] }), [])
  assert.deepEqual(ids({ dots: false, grenades: ['Smoke'] }), [7])
  assert.deepEqual(ids({ dots: false, grenades: ['HE'] }), [])
  assert.equal(samples({ players: ['B', 'D'] })[0].players.length, 2)
})
test('exact AWP counts distinguish triple from double setups and preserve 2+', () => {
  const check = (awps) => matches(round, { ...clean, side: 'CT', awps, enemyAwps: '0' })
  assert.ok(check('3'))
  assert.ok(check('2+'))
  assert.equal(check('2'), false)
})
