import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import {
  parseSearch,
  searchNames,
  findRounds,
  similarRounds,
  parseSequence,
  findSequences,
} from '../src/searchEngine.ts'
import {
  bounds,
  clipWindow,
  mergeClips,
  encodePlaylist,
  decodePlaylist,
  segment,
  resolvePlaylist,
} from '../src/playlist.ts'
import { indexPatterns, findPatterns, buildHeatmap } from '../src/patternEngine.ts'
import { analyzeClips, scopeRounds, playerTotals, buildReview, reviewQueue } from '../src/statsEngine.ts'
import maps from '../src/maps.json' with { type: 'json' }
import { tendencies } from '../src/tendencyEngine.ts'
import { callouts } from '../src/callouts.ts'
import { matches, clean, matchingComments } from '../src/model.ts'
import { putCue, position, isPlan } from '../src/animation.ts'
const game = JSON.parse(gunzipSync(readFileSync(new URL('../server/example.json.gz', import.meta.url))))
const clips = game.Rounds.map((_, n) => ({ game, n }))
test('comment search combines exact round, elapsed time and text without reordering stored notes', () => {
  const notes = [
    { round: 10, time: 12, text: 'Flash middle' },
    { round: 0, time: 12.5, text: 'Flash short' },
    { round: 0, time: 4, text: 'Smoke window' },
  ]
  assert.deepEqual(matchingComments(notes, ['r1', 'flash', '0:12']), [notes[1]])
  assert.deepEqual(matchingComments(notes, []), [notes[2], notes[1], notes[0]])
  assert.equal(notes[0].round, 10)
})
test('prep clips clamp to round boundaries and keep existing coaching work on repeat saves', () => {
  assert.deepEqual(clipWindow(5, 80, 'context'), { time: 0, until: 15, exact: true })
  assert.deepEqual(clipWindow(77, 80, 'context'), { time: 67, until: 80, exact: true })
  assert.deepEqual(clipWindow(15, 80, 'round'), { time: 0 })
  const clip = segment(clips[0], {
    ...clipWindow(8, game.Rounds[0].Duration, 'context'),
    note: 'Opening',
    lower: true,
  })
  const list = { title: 'Prep', map: game.Map, items: [{ ...clip, owner: 'IGL', done: true }] }
  const incoming = { ...list, items: [clip, { ...clip, note: 'Trade' }] }
  const saved = mergeClips(list, incoming)
  assert.equal(saved.items.length, 2)
  assert.equal(saved.items[0].done, true)
  assert.equal(saved.items[0].owner, 'IGL')
  assert.equal(list.items.length, 1)
  assert.equal(resolvePlaylist(decodePlaylist(encodePlaylist(saved)), clips)[1].exact, true)
  assert.equal(resolvePlaylist(decodePlaylist(encodePlaylist(saved)), clips)[0].lower, true)
  assert.throws(() => mergeClips(list, { ...incoming, map: 'another' }), /same map/)
})
const search = (text) => findRounds(clips, parseSearch(text, searchNames(clips)))
const index = indexPatterns(clips, game.Map)
const filters = {
  team: '',
  side: '',
  player: '',
  from: 0,
  to: Infinity,
  weapon: '',
  origin: null,
  landing: null,
  tolerance: 110,
}
const stats = analyzeClips(clips)
const scope = { team: '', side: '', player: '' }
const entries = scopeRounds(stats.rounds, scope)

test('special kill searches use recorded flags and credit the flash assister', () => {
  const r = structuredClone(game.Rounds[0])
  const e = r.Events.find((e) => e.Kind === 'Kill')
  const helper = r.Players.find(
    (name, i) => name !== e.Player && i < r.CT === r.Players.indexOf(e.Player) < r.CT,
  )
  const local = [{ game: { ...game, Rounds: [r] }, n: 0 }]
  function run(q) {
    const parsed = parseSearch(q, searchNames(local))
    assert.ok(!parsed.issue, parsed.issue)
    return findRounds(local, parsed).map((hit) => hit.time)
  }
  assert.deepEqual(run('Wallbangs'), [])
  Object.assign(e, {
    Weapon: 'AWP',
    Wallbang: true,
    ThroughSmoke: true,
    NoScope: true,
    AttackerBlind: true,
    AssistedFlash: true,
    Assister: helper,
  })
  for (const q of [
    'Wallbangs',
    'kills through smoke',
    'No-scope with AWP',
    'Blind kills',
    helper + ' flash assists',
  ])
    assert.deepEqual(run(q), [e.Time], q)
  assert.deepEqual(run(e.Player + ' flash assists'), [])
  assert.deepEqual(run('No-scope with AK-47'), [])
})

test('individual review moments include both teams and respect time bounds', () => {
  const all = search('kills before 50s')
  for (const hit of all) {
    const r = game.Rounds[hit.index]
    const kills = r.Events.filter((e) => e.Kind === 'Kill' && e.Player !== e.Victim && e.Time < 50).map(
      (e) => e.Time,
    )
    assert.deepEqual(hit.moments, [...new Set(kills)])
  }
  assert.ok(all.some((hit) => hit.moments.length > 2))
})
test('multi-kill windows require one player and exclude teammates', () => {
  const r = structuredClone(game.Rounds[0])
  const [a, b] = r.Players
  const [c, d] = r.Players.slice(r.CT)
  const local = [{ game: { ...game, Rounds: [r] }, n: 0 }]
  const run = () => findRounds(local, parseSearch('2 kills 5s apart', searchNames(local)))
  r.Events = [
    { Kind: 'Kill', Player: a, Victim: c, Time: 20 },
    { Kind: 'Kill', Player: b, Victim: d, Time: 24 },
  ]
  assert.equal(run().length, 0)
  Object.assign(r.Events[1], { Player: a, Victim: b })
  assert.equal(run().length, 0)
  Object.assign(r.Events[1], { Victim: d, Time: 25 })
  assert.deepEqual(
    run().map((x) => [x.time, x.until]),
    [[20, 25]],
  )
  r.Events[1].Time = 25.001
  assert.equal(run().length, 0)
})
test('named routes match living players at ordered samples', () => {
  const names = callouts(game.Map, game.Rounds).map((l) => l.name)
  assert.ok(names.includes('Window'))
  const q = parseSequence('Mid then Connector', searchNames(clips), names)
  const hits = findSequences(clips, q.sequence)
  assert.equal(hits.length, 8)
  for (const hit of hits) {
    const r = game.Rounds[hit.index]
    const start = r.Frames.find((f) => f.Time === hit.time),
      end = r.Frames.find((f) => f.Time === hit.until)
    assert.ok(hit.until > hit.time)
    assert.ok(
      start.P.some(
        (p, i) => p.HP > 0 && p.Place === 'Middle' && end.P[i].HP > 0 && end.P[i].Place === 'Connector',
      ),
    )
  }
})

test('advanced filters require a common team and simultaneous player counts', () => {
  const count = (fields) => game.Rounds.filter((r) => matches(r, { ...clean, ...fields })).length
  assert.equal(count({ side: 'CT', opening: 'Won' }), 1)
  assert.equal(count({ side: 'CT', awps: '1' }), 1)
  assert.equal(count({ side: 'T', enemyAwps: '1' }), 1)
  assert.equal(count({ site: 'A' }), 3)
  assert.equal(count({ site: 'No plant', checkpoint: 'Plant' }), 0)
  assert.equal(count({ checkpoint: 'First duel', alive: '4', against: '5', advantage: 'Behind' }), 9)
  assert.equal(count({ alive: '4', against: '5', advantage: 'Ahead' }), 0)
})

test('tendency evidence and denominators match the recorded player slots and rounds', () => {
  const reports = tendencies(scopeRounds(stats.rounds, { ...scope, team: 'name:North' }))
  const row = reports.find((r) => r.condition.includes('Finn at 12s') && r.label === 'B Site')
  assert.equal(row.total, 9)
  assert.equal(row.hits.length, 7)
  for (const h of row.hits) {
    const r = game.Rounds[h.index]
    assert.equal(r.Frames.find((f) => f.Time === h.time).P[r.Players.indexOf('Finn')].Place, 'BombsiteB')
  }
  assert.equal(reports.find((r) => r.condition.includes('Round outcome') && r.label === 'Lost').total, 8)
  assert.ok(reports.every((r) => new Set(r.hits.map((h) => h.index)).size === r.hits.length && r.rate <= 1))
})

test('animated plans interpolate independent tracks, replace cues and reject malformed imports', () => {
  let plan = {
    starts: [
      [0, 0],
      [400, 400],
    ],
    ct: 1,
    cues: [],
  }
  plan = putCue(plan, { slot: 0, at: 5, kind: 'Move', point: [100, 200] })
  plan = putCue(plan, { slot: 0, at: 2, kind: 'Smoke', point: [320, 200] })
  assert.deepEqual(position(plan, 0, 2), [40, 80])
  assert.deepEqual(position(plan, 0, -0.001), [0, 0])
  assert.deepEqual(position(plan, 1, 2), [400, 400])
  plan = putCue(plan, { slot: 0, at: 5, kind: 'Move', point: [200, 200] })
  assert.equal(plan.cues.length, 2)
  assert.deepEqual(position(plan, 0, 8), [200, 200])
  assert.ok(isPlan(JSON.parse(JSON.stringify(plan)), 2))
  for (const bad of [{ at: 121 }, { point: [1, -1] }, { slot: 2 }, { kind: 'Other' }])
    assert.ok(!isPlan({ ...plan, cues: [{ ...plan.cues[0], ...bad }] }, 2))
})

test('ordered searches keep one actor, a strict event order and an elapsed time limit', () => {
  const { sequence, issue } = parseSequence('flash then death', searchNames(clips))
  assert.equal(issue, '')
  const hits = findSequences(clips, sequence)
  assert.equal(hits.length, 7)
  assert.deepEqual([hits[0].index, hits[0].time, hits[0].until], [1, 15.047, 23.016])
  assert.ok(findSequences(clips, { ...sequence, span: 5 }).every((h) => h.until - h.time <= 5))
  assert.ok(
    findSequences(clips, { ...sequence, player: 'Echo', side: 1 }).every((h) =>
      h.reason.startsWith('Echo (T)'),
    ),
  )
  assert.ok(parseSequence('CT flash then T death', searchNames(clips)).issue)
  const kill = { label: 'Kill', event: { kind: 'kill', count: 1 } }
  const zone = { label: 'Ramp', area: { center: [50, 10], radius: 10 } }
  const sample = {
    Players: ['A', 'B'],
    CT: 1,
    Teams: ['CT', 'T'],
    Duration: 50,
    Events: [{ Kind: 'Kill', Time: 12, Player: 'A', Victim: 'B', Weapon: 'AWP' }],
    Frames: [1, 10].map((Time) => ({
      Time,
      P: [
        { X: 50, Y: 10, HP: 100 },
        { X: 80, Y: 90, HP: 100 },
      ],
    })),
  }
  const one = [{ game: { Rounds: [sample] }, n: 0 }]
  assert.equal(findSequences(one, { steps: [kill, kill] }).length, 0)
  assert.equal(findSequences(one, { steps: [zone, kill], span: 3 })[0].time, 10)
  assert.equal(findSequences(one, { steps: [kill, zone] }).length, 0)
  assert.equal(findSequences(one, { steps: [zone, kill], span: 1 }).length, 0)
  assert.equal(
    findSequences(one, { steps: [zone, { label: 'Death', event: { kind: 'death', count: 1 } }] }).length,
    0,
  )
})

test('playlist exchange rebinds local demo IDs, preserves duplicate rounds and rejects invalid timing', () => {
  const source = { ...game, id: 'private-library-id' }
  const items = [
    segment({ game: source, n: 1 }, { time: 15, until: 23, note: 'Check spacing' }),
    segment({ game: source, n: 1 }, { time: 0 }),
  ]
  const raw = encodePlaylist({ map: game.Map, title: 'A hits', items })
  assert.ok(!raw.includes(source.id))
  const copy = decodePlaylist(raw)
  assert.deepEqual(resolvePlaylist(copy, [clips[1]]), [
    { index: 0, time: 15, until: 23, note: 'Check spacing' },
    { index: 0, time: 0, until: undefined, note: '' },
  ])
  assert.throws(() => resolvePlaylist(copy, [clips[0]]), /Multi-view/)
  for (const time of [-1, 24, null, 'bad']) {
    const data = JSON.parse(raw)
    data.items[0].time = time
    assert.throws(() => decodePlaylist(JSON.stringify(data)), /invalid/)
  }
  copy.items[0].until = 50000
  assert.throws(() => resolvePlaylist(copy, clips), /exceeds/)
})

test('precise clips preserve assignments and bypass search padding', () => {
  const item = segment(clips[0], { time: 4.25, until: 7.5, exact: true, owner: 'Anchor', done: false })
  const list = { title: 'Practice', map: game.Map, items: [item] }
  const [hit] = resolvePlaylist(decodePlaylist(encodePlaylist(list)), clips)
  assert.deepEqual(bounds(hit, 100), [4.25, 7.5])
  assert.equal(hit.owner, 'Anchor')
  assert.equal(hit.done, false)
  assert.deepEqual(bounds({ ...hit, exact: false }, 100), [1.25, 12.5])
  for (const bad of [{ until: 4.25 }, { until: undefined }, { exact: 1 }, { owner: {} }, { done: 'false' }])
    assert.throws(() => decodePlaylist(encodePlaylist({ ...list, items: [{ ...item, ...bad }] })), /invalid/)
})

test('opening kill searches and player reviews seek to the recorded event', () => {
  const results = search('opening kills')
  const expected = clips.map(({ n }) => ({
    index: n,
    time: game.Rounds[n].Events.find((e) => e.Kind === 'Kill').Time,
  }))
  assert.deepEqual(
    results.map(({ index, time }) => ({ index, time })),
    expected,
  )
  assert.deepEqual(reviewQueue(buildReview(entries, '', { kind: 'opening' })), expected)
  const early = search('opening kills before 20s')
  assert.deepEqual(
    early.map((hit) => hit.index),
    expected.filter((e) => e.time < 20).map((e) => e.index),
  )
  const similar = similarRounds(clips, 0, 0, 20)
  assert.equal(similar.length, clips.length - 1)
  assert.ok(
    similar.every(
      (hit, i) =>
        hit.index !== 0 && hit.score >= 0 && hit.score <= 1 && (!i || hit.score <= similar[i - 1].score),
    ),
  )
})

test('cross-demo analysis keeps separate rounds and counts each side once', () => {
  const copy = { ...game, id: 'second' }
  const both = [...clips, ...clips.map(({ n }) => ({ game: copy, n }))]
  const data = analyzeClips(both)
  assert.equal(data.games, 2)
  assert.equal(scopeRounds(data.rounds, { ...scope, side: 'CT' }).length, both.length)
  assert.equal(entries.length, 2 * clips.length)
  const totals = playerTotals(entries.flatMap((e) => e.players))
  assert.equal(totals.openWins, clips.length)
  assert.equal(totals.openLosses, totals.openWins)
  assert.equal(totals.kills, 62)
  assert.equal(totals.deaths, totals.kills)
  assert.equal(totals.damage, 6824)
  assert.equal(totals.tradeKills, totals.tradedDeaths)
  assert.equal(totals.damageRounds, 90)
})

test('throw clusters respect origin, landing, weapon and time filters', () => {
  const all = findPatterns(index, filters)
  assert.equal(all.total, 150)
  assert.equal(
    all.groups.reduce((n, g) => n + g.throws.length, 0),
    all.total,
  )
  const { path, event, key } = all.groups[0].representative
  const area = (center) => ({ kind: 'circle', center, radius: 1 })
  const limited = {
    ...filters,
    weapon: event.Weapon,
    origin: area(path[0]),
    landing: area(path.at(-1)),
    from: event.Time,
    to: event.Time,
  }
  const subset = findPatterns(index, limited)
  assert.deepEqual(
    subset.groups.flatMap((g) => g.throws.map((t) => t.key)),
    [key],
  )
  assert.equal(findPatterns(index, { ...limited, landing: area([1e6, 1e6]) }).total, 0)
})

test('heatmaps match recorded kill totals and exclude empty time windows', () => {
  for (const mode of ['kills', 'deaths', 'positions']) {
    const heat = buildHeatmap(index, filters, mode, maps[game.Map])
    assert.ok(heat.peak > 0)
    if (mode !== 'positions') assert.equal(heat.total, 62)
    const empty = buildHeatmap(index, { ...filters, from: index.duration + 1 }, mode, maps[game.Map])
    assert.equal(empty.total, 0)
  }
})
