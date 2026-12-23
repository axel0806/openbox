import test from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import {
  locations,
  finishes,
  summarize,
  metrics,
  selectRows,
  leaders,
  suggest,
  rosterMatch,
  validBoard,
} from '../src/prepEngine.ts'
const game = JSON.parse(gunzipSync(readFileSync('server/example.json.gz')))
game.id = 'example'
const data = summarize(game)
const board = {
  title: 'Mirage',
  sources: [{ id: 'example', team: 0, baseline: false }],
  notes: '',
  map: '',
  side: '',
  buy: '',
  enemy: '',
}
test('prep filters both buys and keeps comparison denominators separate', () => {
  const store = new Map([['example', data]])
  assert.ok(validBoard(board))
  assert.ok(!validBoard({ ...board, sources: [...board.sources, ...board.sources] }))
  const rows = selectRows(board, store, false)
  assert.equal(rows.length, 9)
  assert.equal(selectRows(board, store, true).length, 0)
  const r = rows[0]
  assert.deepEqual(
    selectRows({ ...board, buy: r.buy, enemy: r.enemy }, store, false),
    rows.filter((x) => x.buy === r.buy && x.enemy === r.enemy),
  )
  assert.equal(metrics(rows)[0].hits.length, game.Rounds.filter((r) => r.Winner === 0).length)
  assert.equal(leaders(rows).length, 5)
  assert.equal(JSON.stringify(data).includes('Frames'), false)
})
test('Steam IDs match a renamed roster through a side swap and omit uncertain rounds', () => {
  const a = structuredClone(game.Rounds[0])
  a.IDs = a.Players.map((_, i) => String(100 + i))
  const b = structuredClone(a)
  b.IDs = a.IDs.slice(5).concat(a.IDs.slice(0, 5))
  b.Players = b.Players.map((n) => n + 'x')
  b.Teams = ['One', 'Two']
  const c = structuredClone(a)
  c.IDs = c.IDs.map((v) => '9' + v)
  const index = summarize({ ...game, Rounds: [a, b, c] })
  assert.equal(suggest(index, 0, summarize({ ...game, Rounds: [b] })), 1)
  assert.deepEqual(
    index.sides.filter((r) => r.group === 0).map((r) => r.side),
    ['CT', 'T'],
  )
  assert.equal(leaders(index.sides.filter((r) => r.group === 0)).length, 5)
})

test('roster discovery requires three distinct players on one side, regardless of clan name', () => {
  const anchor = {
    ...data,
    playerNames: { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 'name:standin': 'Standin' },
    rosters: [
      ['1', '2', '3', '4', 'name:standin'],
      ['6', '7', '8'],
    ],
  }
  const find = (a, b) => rosterMatch(anchor, 0, { ...data, rosters: [a, b] })
  assert.deepEqual(find(['6'], ['3', '1', '2']), {
    team: 1, count: 3, names: 0, players: ['C', 'A', 'B'],
  })
  assert.deepEqual(find(['4', '3', 'name:standin'], []), {
    team: 0, count: 3, names: 1, players: ['D', 'C', 'Standin'],
  })
  assert.equal(find(['1', '2', '2'], []), undefined)
  assert.equal(find(['1', '2', '3'], ['3']), undefined)
  assert.equal(find(['1', '2'], ['3', '4']), undefined)
})

test('position windows deduplicate teammates and split by confirmed plant', () => {
  const rows = data.sides.filter((r) => r.side === 'T')
  const first = rows[0]
  const entered = {
    ...first,
    players: first.players.map((p) => ({
      ...p,
      visits: [
        { place: 'Mid', from: 5, until: 20 },
        { place: 'Mid', from: 29, until: 44 },
      ],
    })),
  }
  const sample = [
    { ...entered, site: 'A', plantTime: 12 },
    { ...entered, site: 'B', plantTime: 60 },
    { ...entered, site: undefined, plantTime: undefined },
  ]
  const group = locations(sample, 10, 40, '', true)[0]
  assert.equal(group.items.length, 3)
  assert.deepEqual(
    finishes(group.items).map((set) => set.length),
    [1, 1, 1],
  )
  assert.equal(group.times.get(sample[0]), 10)
  assert.equal(locations(sample, 30, 45, first.players[0].id, true)[0].items.length, 2)
  assert.equal(locations(sample, 21, 28).length, 0)
})
