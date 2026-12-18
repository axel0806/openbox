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
import { encodePlaylist, decodePlaylist, segment, resolvePlaylist } from '../src/playlist.ts'
import { indexPatterns, findPatterns, buildHeatmap } from '../src/patternEngine.ts'
import { analyzeClips, scopeRounds, playerTotals, buildReview, reviewQueue } from '../src/statsEngine.ts'
import maps from '../src/maps.json' with { type: 'json' }
const game = JSON.parse(gunzipSync(readFileSync(new URL('../server/example.json.gz', import.meta.url))))
const clips = game.Rounds.map((_, n) => ({ game, n }))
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
