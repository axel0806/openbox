import test from 'node:test'
import assert from 'node:assert/strict'
import { formation, draft, preferences, validSeries } from '../src/setupEngine.ts'

test('setup counts simultaneous players across zones, missing samples are not empty sites', () => {
  const row = {
    snapshots: { 10: { time: 10.1, alive: 5 } },
    players: ['Banana', 'B Site', 'B Site', 'Mid', 'A Site'].map((place, i) => ({
      name: 'p' + i,
      visits: [
        { place: 'Banana', from: 0, until: 8 },
        { place, from: 9, until: 11 },
      ],
    })),
  }
  const absent = { ...row, snapshots: {} }
  const partial = { ...row, players: row.players.slice(1) }
  const planted = { ...row, plantTime: 10 }
  const result = formation([row, absent, partial, planted], 10, ['Banana', 'B Site'], true)
  assert.deepEqual(result.groups.get(3), [row])
  assert.deepEqual(result.stacked, [row])
  assert.deepEqual(result.other, [])
  assert.equal(result.eligible.length, 1)
  assert.equal(result.lineups[0][0], 'p0 + p1 + p2')
  assert.equal(formation([row], 10, ['Mid'], true).groups.get(1).length, 1)
  assert.equal(formation([row], 10, ['Market'], true).groups.get(0).length, 1)
  assert.equal(formation([row], 10, ['Banana'], true).groups.get(1).length, 1)
  const dead = {
    ...row,
    snapshots: { 10: { time: 10.1, alive: 4 } },
    players: row.players.map((p, i) => (i ? p : { ...p, visits: [] })),
  }
  assert.equal(formation([dead], 10, ['Banana'], true).eligible.length, 0)
  assert.equal(formation([dead], 10, ['Banana'], false).eligible.length, 1)
})

const pool = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
const series = { teams: ['Ax', 'Bx'], pool, format: 'BO3', moves: pool.slice(0, 6) }
test('veto plays picks in order followed by one decider across three formats', () => {
  for (const [format, expected] of [
    ['BO1', ['g']],
    ['BO3', ['c', 'd', 'g']],
    ['BO5', ['c', 'd', 'e', 'f', 'g']],
  ]) {
    const value = { ...series, format }
    assert.deepEqual(draft(value).played, expected)
    assert.equal(draft(value).next, undefined)
    assert.deepEqual(draft({ ...value, moves: ['a'] }).next, { team: 'Bx', action: 'Ban' })
  }
  assert.ok(validSeries(series, pool))
  assert.ok(!validSeries({ ...series, moves: ['a', 'a'] }, pool))
  assert.ok(!validSeries({ ...series, moves: ['z'] }, pool))
  assert.ok(!validSeries({ ...series, pool: pool.slice(1) }, pool))
})

test('veto preferences follow team names across order changes and skip other formats and unfinished series', () => {
  const history = [
    series,
    { ...series, teams: ['Bx', 'AX'] },
    { ...series, format: 'BO5' },
    { ...series, moves: ['a'] },
  ]
  assert.deepEqual(preferences(history, ' ax ', 'b', 'BO3'), { samples: 2, bans: 1, picks: 0 })
  assert.deepEqual(preferences(history, 'Ax', 'c', 'BO3'), { samples: 2, bans: 0, picks: 1 })
  assert.deepEqual(preferences(history, 'Ax', 'h', 'BO3'), { samples: 0, bans: 0, picks: 0 })
  assert.deepEqual(preferences(history, 'Ax', 'e', 'BO3'), { samples: 2, bans: 0, picks: 0 })
})
