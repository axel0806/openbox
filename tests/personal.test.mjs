import test from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { personalIndex, record, coaching, partition } from '../src/personalEngine.ts'
const game = JSON.parse(gunzipSync(readFileSync('server/example.json.gz')))
game.id = 'example'
const rows = personalIndex(game)
test('player profile duels reconcile with both sides of each kill and opening', () => {
  const t = record(rows)
  assert.equal(t.kills, 62)
  assert.equal(t.kills, t.enemyDeaths)
  assert.equal(t.openWins, 9)
  assert.equal(t.openLosses, 9)
  assert.equal(t.damage, 6824)
  assert.equal(t.headshots, 34)
  assert.equal(partition(rows, (r) => r.id).length, 10)
  for (const r of rows) {
    assert.equal(r.duels.filter((d) => d.won).length, r.kills)
    for (const d of r.duels)
      assert.ok(
        rows.some(
          (x) =>
            x.n === r.n &&
            x.name === d.opponent &&
            x.duels.some((y) => y.opponent === r.name && y.time === d.time && y.won !== d.won),
        ),
      )
  }
})
test('clutch windows match the living players and all coaching queues stay in the round', () => {
  assert.equal(rows.filter((r) => r.clutch).length, 10)
  for (const r of rows.filter((r) => r.clutch)) {
    const round = game.Rounds[r.n]
    const frame = round.Frames.find((f) => f.Time === r.clutch.time)
    assert.ok(frame.P[r.slot].HP > 0)
    assert.equal(frame.P.filter((p, i) => p.HP > 0 && i < round.CT === r.slot < round.CT).length, 1)
    assert.equal(frame.P.filter((p) => p.HP > 0).length, r.clutch.against + 1)
  }
  for (const c of coaching(rows))
    for (const h of c.items) {
      assert.ok(h.time >= 0 && h.time <= h.row.duration)
      if (h.until !== undefined) assert.ok(h.until > h.time && h.until <= h.row.duration)
    }
})
test('profile matches Steam IDs even after a rename, excludes ambiguous names', () => {
  const sample = structuredClone(game)
  for (const r of sample.Rounds) r.IDs = r.Players.map((_, i) => String(500 + i))
  sample.Rounds[0].Players[0] = 'Renamed'
  assert.equal(personalIndex(sample).filter((p) => p.id === '500').length, 9)
  sample.Rounds[0].Players[1] = 'Renamed'
  assert.ok(!personalIndex(sample).some((p) => p.name === 'Renamed'))
})
