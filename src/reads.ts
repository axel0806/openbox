import { callouts, placeName } from './callouts.ts'
import { firstDuel, type Vec } from './model.ts'
import { utilityType } from './statsEngine.ts'
import type { Filters, PatternIndex, Side } from './patternEngine.ts'
import type { Evidence, Finding } from './scouting.ts'

type Clip = PatternIndex['rounds'][number]
const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1])
const clockLabel = (t: number) => Math.round(t) + 's'
export function tacticalReads(index: PatternIndex, map: string, f: Filters, side: Side) {
  const result: Finding[] = []
  const team = side === 'CT' ? 0 : 1
  const clips = index.rounds.filter(
    (c) =>
      c.round.Teams[team] === f.team &&
      c.round.Duration >= f.from &&
      (!f.player || c.actors.get(f.player)?.side === side),
  )
  if (clips.length < 2 || f.to < f.from) return result
  const places = callouts(
    map,
    clips.map((c) => c.round),
  )
  const nearest = (p: Vec) =>
    places.reduce((best, c) => (distance(c.center, p) < distance(best.center, p) ? c : best), places[0])
  const within = (t: number) => t >= f.from && t <= f.to
  const evidence = (c: Clip, time: number, player = '', detail = '', until = time + 4): Evidence => ({
    index: c.index,
    n: c.n,
    demo: c.demo,
    time,
    until: Math.min(c.round.Duration, until),
    player,
    detail,
  })
  const add = (
    kind: string,
    label: string,
    scenario: string,
    yes: Evidence[],
    no: Evidence[],
    plan: string,
    actor?: string,
  ) => {
    if (yes.length < 2) return
    result.push({ kind, label, scenario, yes, no, plan, side, actor, team: f.team })
  }
  // Opening duels have a different denominator from all played rounds.
  const duels = clips.flatMap((c) => {
    const k = firstDuel(c.round)
    if (!k || !within(k.Time)) return []
    const won = c.actors.get(k.Player)?.side === side
    const player = won ? k.Player : k.Victim
    const slot = c.actors.get(player)?.slot
    if (slot === undefined) return []
    const snap = c.round.Frames.findLast((s) => s.Time <= k.Time)
    const place = placeName(snap?.P[slot]?.Place, map)
    const trade = c.round.Events.some(
      (e) =>
        e.Kind === 'Kill' &&
        e.Time >= k.Time &&
        e.Time <= k.Time + 5 &&
        e.Victim === k.Player &&
        c.actors.get(e.Player)?.side === c.actors.get(k.Victim)?.side,
    )
    return [
      {
        player,
        won,
        trade,
        place,
        hit: evidence(
          c,
          k.Time,
          player,
          [place, won ? 'Won opening' : 'Lost opening', trade ? 'traded within 5s' : 'no trade in 5s']
            .filter(Boolean)
            .join(' · '),
          k.Time + 5,
        ),
      },
    ]
  })
  for (const player of new Set(duels.map((d) => d.player))) {
    if (f.player && f.player !== player) continue
    const involved = duels.filter((d) => d.player === player)
    const wins = involved.filter((d) => d.won).length
    if (involved.length >= 3 && involved.length / duels.length >= 0.35) {
      const places = involved.map((d) => d.place).filter(Boolean)
      const common = places.sort(
        (a, b) => places.filter((x) => x === b).length - places.filter((x) => x === a).length,
      )[0]
      const where = common && places.filter((p) => p === common).length >= 2 ? ' near ' + common : ''
      add(
        'Opening duels',
        'Took the opening duel and won ' + wins + ' of ' + involved.length,
        'First enemy kill',
        involved.map((d) => d.hit),
        duels.filter((d) => d.player !== player).map((d) => d.hit),
        wins > involved.length / 2
          ? 'Avoid giving this player an isolated opener' +
              where +
              '. Flash the angle and swing with a trade ready.'
          : 'Set a crossfire' + where + ' and hold the second angle for the trade.',
        player,
      )
    }
  }
  const losses = duels.filter((d) => !d.won && (!f.player || f.player === d.player))
  add(
    'Opening duels',
    'Opening death went untraded for 5s',
    'Lost opener',
    losses.filter((d) => !d.trade).map((d) => d.hit),
    losses.filter((d) => d.trade).map((d) => d.hit),
    'After the pick, fall back and hold the delayed trade. Check the exceptions for where the second player was close.',
  )
  // Use one fixed checkpoint per round to avoid counting repeated jiggles.
  if (within(18)) {
    const early = clips.flatMap((c) => {
      const r = c.round
      if (r.Duration < 18) return []
      const snap = r.Frames.findLast((s) => s.Time <= 18)
      if (!snap) return []
      const positions = snap.P.flatMap((p, i) =>
        Number(i >= r.CT) === team && p.HP > 0
          ? [{ player: r.Players[i], place: placeName(p.Place, map), p: [p.X, p.Y] as Vec }]
          : [],
      )
      return positions.length ? [{ c, positions }] : []
    })
    if (!f.player && side === 'CT')
      for (const site of ['A Site', 'B Site']) {
        const center = places.find((p) => p.name === site)?.center
        if (!center) continue
        const yes: Evidence[] = [],
          no: Evidence[] = []
        for (const { c, positions } of early) {
          const defenders = positions.filter((p) => distance(p.p, center) <= 800)
          const h = evidence(
            c,
            18,
            defenders.map((p) => p.player).join(' + ') || 'None',
            defenders.length + ' nearby · ' + defenders.map((p) => p.place).join(', '),
          )
          ;(defenders.length <= 1 ? yes : no).push(h)
        }
        if (yes.length >= 3 && yes.length >= 2 * no.length)
          add(
            'Setup',
            site + ' had at most one CT within 800 units',
            '18s after freeze',
            yes,
            no,
            'Test a quick ' +
              site +
              ' hit with a flash for the anchor. Watch for support just outside the radius before committing.',
          )
      }
    const grouped = new Map<string, { player: string; place: string; hits: Evidence[] }>()
    for (const { c, positions } of early) {
      for (const { player, place } of positions) {
        if (!place || (f.player && f.player !== player) || /spawn/i.test(place)) continue
        const key = JSON.stringify([player, place])
        if (!grouped.has(key)) grouped.set(key, { player, place, hits: [] })
        grouped.get(key)!.hits.push(evidence(c, 18, player, place))
      }
    }
    for (const { player, place, hits } of grouped.values()) {
      const eligible = early.filter((x) => x.positions.some((p) => p.player === player))
      if (hits.length < 3 || hits.length / eligible.length < 0.5) continue
      const no = eligible
        .filter((x) => !hits.some((h) => h.index === x.c.index))
        .map((x) => evidence(x.c, 18, player, x.positions.find((p) => p.player === player)!.place))
      add(
        'Setup',
        'At ' + place + ' at 18s',
        'Alive at 18s',
        hits,
        no,
        'Test a flash into ' + place + ' just before 18s. Have a second player watch the escape route.',
        player,
      )
    }
  }
  // Cluster opening utility by player, grenade and landing, retaining one throw per round.
  const buckets: { player: string; kind: string; end: Vec; hits: Evidence[] }[] = []
  for (const c of clips)
    for (const e of c.round.Events) {
      if (
        e.Kind !== 'Utility' ||
        !e.Path?.length ||
        e.Time > 35 ||
        !within(e.Time) ||
        c.actors.get(e.Player)?.side !== side ||
        (f.player && e.Player !== f.player)
      )
        continue
      const end = e.Path.at(-1)!,
        kind = utilityType(e.Weapon)
      if (!['Flash', 'Smoke', 'HE', 'Fire'].includes(kind)) continue
      let group = buckets.find((g) => g.kind === kind && g.player === e.Player && distance(end, g.end) <= 260)
      if (!group) {
        group = { player: e.Player, kind, end, hits: [] }
        buckets.push(group)
      }
      if (group.hits.some((h) => h.index === c.index)) continue
      const release = c.round.Frames.findLast((s) => s.Time <= e.Time)?.P[c.actors.get(e.Player)!.slot]
      group.hits.push({
        ...evidence(
          c,
          e.Time,
          e.Player,
          'From ' + (placeName(release?.Place, map) || 'unknown') + ' · lands ' + clockLabel(e.Land),
          e.Land + 3,
        ),
        event: e,
      })
    }
  for (const { player, kind, end, hits } of buckets) {
    const place = nearest(end)
    if (!place || distance(place.center, end) > 650 || /spawn/i.test(place.name)) continue
    const eligible = clips.filter((c) => c.actors.get(player)?.side === side)
    if (hits.length < 3 || hits.length / eligible.length < 0.25) continue
    const stamps = hits.map((h) => h.event!.Land).sort((a, b) => a - b)
    const median = (stamps[Math.floor((stamps.length - 1) / 2)] + stamps[Math.floor(stamps.length / 2)]) / 2
    const no = eligible
      .filter((c) => !hits.some((h) => h.index === c.index))
      .map((c) => evidence(c, Math.min(median, c.round.Duration), player, 'No matching throw'))
    const timing = clockLabel(median)
    const plan =
      kind === 'Flash'
        ? 'Turn off ' + place.name + ' just before ' + timing + ' and hold for the follow-up swing.'
        : kind === 'Smoke'
          ? 'Hold the edge near ' + place.name + ' at ' + timing + '. Save a re-smoke for the fade.'
          : 'Delay the fight near ' +
            place.name +
            ' until the ' +
            kind.toLowerCase() +
            ' clears. Compare the exceptions for earlier pressure.'
    add(
      'Utility timing',
      kind + ' near ' + place.name + ' · typical landing ' + timing,
      'Throws in first 35s',
      hits,
      no,
      plan,
      player,
    )
    // Compare entries after a recognizable cue against the same clock in rounds without it.
    const byIndex = new Map(clips.map((c) => [c.index, c.round]))
    const controls = no.filter((h) => byIndex.get(h.index)!.Duration >= median + 10)
    if (
      controls.length < 3 ||
      Math.max(...stamps) - Math.min(...stamps) > 12 ||
      hits.some((h) => byIndex.get(h.index)!.Duration < h.event!.Land + 10)
    )
      continue
    function entries(h: Evidence, at: number) {
      const r = byIndex.get(h.index)!
      const before = r.Frames.findLast((s) => s.Time <= at)
      const seen = new Map<string, { time: number; player: string }>()
      if (!before) return seen
      const previous = before.P.map((p) => p.Place)
      for (const frame of r.Frames) {
        if (frame.Time <= at) continue
        if (frame.Time > at + 10) break
        frame.P.forEach((p, i) => {
          if (Number(i >= r.CT) !== team || p.HP <= 0 || !p.Place || previous[i] === p.Place) return
          previous[i] = p.Place
          const where = placeName(p.Place, map)
          if (!seen.has(where) && !/spawn/i.test(where) && distance(end, [p.X, p.Y]) <= 1350)
            seen.set(where, { time: frame.Time, player: r.Players[i] })
        })
      }
      return seen
    }
    const withCue = hits.map((h) => entries(h, h.event!.Land)),
      without = controls.map((h) => entries(h, median))
    const candidates = [...new Set(withCue.flatMap((m) => [...m.keys()]))]
      .map((where) => {
        const count = withCue.filter((m) => m.has(where)).length
        const other = without.filter((m) => m.has(where)).length
        return { where, count, other, diff: count / hits.length - other / controls.length }
      })
      .filter((x) => x.count >= 3 && x.count / hits.length >= 0.7 && x.diff >= 0.4)
      .sort((a, b) => b.diff - a.diff)
    const best = candidates.find(({ where }) => {
      const delays = withCue
        .flatMap((m, i) => (m.has(where) ? [m.get(where)!.time - hits[i].event!.Land] : []))
        .sort((a, b) => a - b)
      return delays[Math.floor(delays.length / 2)] >= 1.5
    })
    if (best) {
      const yes: Evidence[] = [],
        miss: Evidence[] = []
      hits.forEach((h, i) => {
        const arrival = withCue[i].get(best.where)
        const land = h.event!.Land
        const evidence = {
          ...h,
          until: land + 10,
          detail:
            h.detail +
            ' · ' +
            (arrival === undefined
              ? 'No entry'
              : arrival.player + ' enters ' + best.where + ' +' + (arrival.time - land).toFixed(1) + 's'),
        }
        ;(arrival === undefined ? miss : yes).push(evidence)
      })
      const delays = withCue.flatMap((m, i) =>
        m.has(best.where) ? [m.get(best.where)!.time - hits[i].event!.Land] : [],
      )
      const lo = Math.min(...delays).toFixed(1),
        hi = Math.max(...delays).toFixed(1)
      const window = (lo === hi ? lo : lo + '–' + hi) + 's'
      result.push({
        team: f.team,
        side,
        kind: 'Utility follow-up',
        scenario: '10s after landing',
        actor: player,
        label:
          kind + ' near ' + place.name + ' → ' + side + ' enters ' + best.where + ' ' + window + ' later',
        yes,
        no: miss,
        baseline: { hits: best.other, total: controls.length, at: median },
        controls: controls.map((h, i) => ({
          ...h,
          until: median + 10,
          detail: without[i].has(best.where) ? 'Entry observed' : 'No entry',
        })),
        plan:
          'Watch for the ' +
          kind.toLowerCase() +
          ' near ' +
          place.name +
          ' around ' +
          timing +
          '. Hold ' +
          best.where +
          ' for the next 10s. Keep the opposite side covered until you see a player.',
      })
    }
  }
  return result
}
