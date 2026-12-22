import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { scout, agentFacts } from '../src/scouting.ts'
import { detect, modes } from '../src/habits.ts'
import { indexPatterns } from '../src/patternEngine.ts'
import { cleanFacts, recommendations } from '../server/analyst.mjs'

const demo = JSON.parse(gunzipSync(readFileSync('server/example.json.gz')))
const filters = { from: 0, to: Infinity, side: '', player: '', team: '' }
const build = (game) =>
  indexPatterns(
    game.Rounds.map((_, n) => ({ game, n })),
    game.Map,
  )
test('patterns count distinct rounds once even when several teammates rotate', () => {
  const index = build(demo)
  for (const mode of modes) {
    const groups = detect(index, demo.Map, filters, mode)
    assert.ok(groups.length)
    for (const g of groups) {
      assert.equal(g.rounds.length, new Set(g.hits.map((h) => h.index)).size)
      assert.ok(g.rounds.length <= g.eligible)
      assert.ok(g.hits.every((h) => h.time >= 0 && h.until >= h.time && h.until <= demo.Rounds[h.n].Duration))
    }
  }
  const group = detect(index, demo.Map, { ...filters, side: 'CT' }, 'Rotations', 'switch').find(
    (g) => g.label === 'B Site → A Site',
  )
  assert.equal(group.rounds.length, 2)
  assert.equal(group.hits.length, 3)
})
function scenario(useFlash, contact) {
  const point = (Place, X) => ({ Place, X, Y: 0, HP: 100 })
  const Frames = Array.from({ length: 24 }, (_, Time) => ({
    Time,
    P: [
      point('SnipersNest', -1450),
      point('Catwalk', -260),
      point(Time >= 14 ? 'BombsiteA' : 'Middle', Time >= 14 ? 0 : -800),
      point(Time >= 15 ? 'BombsiteA' : 'Middle', Time >= 15 ? 10 : -800),
    ],
  }))
  const grenade = (Player, Weapon) => ({
    Player,
    Kind: 'Utility',
    Time: 11,
    Land: 13,
    Weapon,
    Path: [
      [-1000, 1],
      [10, 0],
    ],
  })
  return {
    CT: 2,
    Duration: 23,
    Teams: ['Defenders', 'Attackers'],
    Players: ['PrivateA', 'PrivateB', 'PrivateC', 'PrivateD'],
    Frames,
    Winner: 0,
    Events: [
      grenade('PrivateC', 'Smoke Grenade'),
      grenade('PrivateD', 'Molotov'),
      ...(useFlash ? [grenade('PrivateA', 'Flashbang')] : []),
    ],
    Contacts: contact ? [{ Time: 15, Player: 'PrivateC', Victim: 'PrivateB' }] : [],
  }
}
test('site responses use the role before the play, preserve counterexamples and redact names', () => {
  const game = {
    Map: 'de_mirage',
    Rounds: [scenario(true, true), scenario(false, true), scenario(true, false)],
  }
  const rows = scout(build(game), game.Map, { ...filters, side: 'CT' })
  const support = rows.find((f) => f.label.startsWith('Window player flashes'))
  assert.equal(support.scenario, 'A execute')
  assert.deepEqual(
    support.yes.map((h) => h.index),
    [0, 2],
  )
  assert.equal(support.no[0].index, 1)
  assert.equal(support.yes[0].event.Weapon, 'Flashbang')
  const first = rows.find((f) => f.label.startsWith('Catwalk player involved'))
  assert.equal(first.yes.length, 2)
  assert.equal(first.no.length, 1)
  const facts = cleanFacts(agentFacts(rows))
  assert.ok(!JSON.stringify(facts).includes('Private'))
  assert.ok(!JSON.stringify(facts).includes('Defenders'))
  assert.equal(
    scout(build(game), game.Map, { ...filters, from: 16 }).filter((r) => r.kind === 'Site response').length,
    0,
  )
})
test('utility cues keep teams separate, link teammate movement and reject a common baseline', () => {
  const rounds = Array.from({ length: 12 }, (_, i) => {
    const r = scenario(i < 3 || i >= 6, false)
    if (i >= 6) r.Teams = ['Another team', 'Other attackers']
    if (i < 3) for (const f of r.Frames.filter((f) => f.Time >= 18)) f.P[1].Place = 'Connector'
    return r
  })
  const game = { Map: 'de_mirage', Rounds: rounds }
  const read = () => scout(build(game), game.Map, { ...filters, side: 'CT' }).filter((f) => f.baseline)
  const [cue] = read()
  assert.equal(cue.team, 'Defenders')
  assert.match(cue.label, /Connector 5.0s/)
  assert.deepEqual(
    cue.yes.map((h) => h.n),
    [0, 1, 2],
  )
  assert.deepEqual(
    cue.controls.map((h) => h.n),
    [3, 4, 5],
  )
  assert.deepEqual(cue.baseline, { hits: 0, total: 3, at: 13 })
  const payload = cleanFacts(agentFacts([cue]))
  assert.doesNotMatch(JSON.stringify(payload), /Private|Defenders/)
  rounds[5].Duration = 19
  assert.equal(read().length, 0)
  rounds[5].Duration = 23
  for (const r of rounds) for (const f of r.Frames.filter((f) => f.Time >= 18)) f.P[1].Place = 'Connector'
  assert.equal(read().length, 0)
})
test('agent accepts only references to observed patterns', () => {
  const picks = [{ id: 0, advice: 'Compare the setup.' }]
  assert.deepEqual(recommendations({ picks }, 1), picks)
  assert.throws(() => recommendations({ picks }, 0))
  assert.throws(() => recommendations({ picks: [...picks, ...picks] }, 2))
  assert.throws(() => cleanFacts([{ id: 0, label: 'not a sample' }]))
  const rows = scout(build(demo), demo.Map, filters)
  assert.ok(cleanFacts(agentFacts(rows.slice(0, 60))).length)
})
