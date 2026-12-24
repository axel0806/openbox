import test from 'node:test'
import assert from 'node:assert/strict'
import {
  crossesArea,
  findPatterns,
  indexPatterns,
  throwTiming,
  patternSeconds,
} from '../src/patternEngine.ts'

test('countdown searches use the same timeline as elapsed seconds', () => {
  assert.equal(patternSeconds('1:43', 0), 12)
  assert.equal(patternSeconds('01:40', 0), 15)
  assert.equal(patternSeconds('1:41', 0), 14)
  assert.equal(patternSeconds('0:00', 0), 115)
  assert.equal(patternSeconds('122.5', 0), 122.5)
  assert.equal(patternSeconds('', 90), 90)
  for (const time of ['1:56', '0:70', '1:', '-1']) assert.equal(patternSeconds(time, 0), null)
})

const box = { kind: 'box', a: [52, 3], b: [48, -3] }
const path = [
  [0, 0],
  [100, 0],
]
test('flight filters include sparse segments, reversed boxes and tangent circles', () => {
  assert.ok(crossesArea(path, box))
  assert.ok(
    crossesArea(
      [
        [50, 10],
        [50, -10],
      ],
      box,
    ),
  )
  assert.ok(
    !crossesArea(
      [
        [0, 5],
        [100, 5],
      ],
      box,
    ),
  )
  assert.ok(
    !crossesArea(
      [
        [0, 0],
        [0, 0],
      ],
      box,
    ),
  )
  assert.ok(
    !crossesArea(
      [
        [90, 0],
        [100, 0],
      ],
      box,
    ),
  )
  assert.ok(crossesArea(path, { kind: 'circle', center: [50, 3], radius: 3 }))
  assert.ok(!crossesArea(path, { kind: 'circle', center: [50, 4], radius: 3 }))
})
const toss = (Time, Path = path, Player = 'CT1') => ({
  Time,
  Player,
  Path,
  Kind: 'Utility',
  Weapon: 'Molotov',
})
const round = (Events, Duration = 100) => ({
  Players: ['CT1', 'T1'],
  Teams: ['Blue', 'Gold'],
  CT: 1,
  Winner: 0,
  Events,
  Duration,
})
const game = {
  Map: 'de_mirage',
  id: 'example',
  Rounds: [
    round([toss(12)]),
    round([toss(36), toss(15)]),
    round([toss(32), toss(31)]),
    round([toss(10, path, 'T1')]),
    round([toss(9, null)]),
    round([], 14),
    round([
      toss(12, [
        [0, 5],
        [100, 5],
      ]),
    ]),
    round([toss(18, null), toss(27)]),
    round([toss(NaN)]),
    round([toss(102)]),
    round([toss(40), toss(50, null)]),
    round([toss(10, null), toss(40)]),
  ],
}
const clips = game.Rounds.map((_, n) => ({ game, n }))
const index = indexPatterns([...clips, clips[0]], game.Map)
const filters = {
  from: 11,
  to: 13,
  side: 'CT',
  team: 'Blue',
  player: 'CT1',
  origin: null,
  landing: null,
  through: box,
  tolerance: 20,
  weapon: 'Molotov',
}
test('timing scans beyond search window and counts first matching throw per eligible round', () => {
  const found = findPatterns(index, filters)
  assert.equal(found.total, 1)
  const result = throwTiming(index, filters, found.groups[0].representative, 15)
  assert.deepEqual(result.early, [
    { index: 0, time: 12 },
    { index: 1, time: 15 },
  ])
  assert.deepEqual(result.late, [
    { index: 2, time: 31 },
    { index: 10, time: 40 },
  ])
  assert.deepEqual(result.absent, [
    { index: 3, time: 15 },
    { index: 6, time: 15 },
  ])
  assert.equal(result.ended, 1)
  assert.equal(result.unknown, 5)
})
