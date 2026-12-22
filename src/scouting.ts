import { callouts, placeName } from './callouts.ts'
import { utilityType } from './statsEngine.ts'
import { detect } from './habits.ts'
import { tacticalReads } from './reads.ts'
import type { Filters, PatternIndex } from './patternEngine.ts'
import type { Moment, Vec } from './model.ts'

export type Evidence = {
  detail?: string
  index: number
  demo: number
  n: number
  time: number
  until: number
  player: string
  event?: Moment
}
export type Finding = {
  team?: string
  actor?: string
  plan?: string
  baseline?: { hits: number; total: number; at: number }
  controls?: Evidence[]
  kind: string
  label: string
  side: string
  scenario: string
  yes: Evidence[]
  no: Evidence[]
}
const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1])
export function scout(index: PatternIndex, map: string, f: Filters) {
  const teams = f.team ? [f.team] : index.teams
  const rows = teams.flatMap((team) => {
    const rounds = index.rounds.filter((c) => c.round.Teams.includes(team))
    return teamReport({ ...index, rounds }, map, { ...f, team }).map((r) => ({ ...r, team }))
  })
  function score(a: Finding) {
    const n = a.yes.length,
      total = n + a.no.length
    const priority = a.baseline
      ? 1.7 + (a.yes.length / total - a.baseline.hits / a.baseline.total)
      : a.kind === 'Site response'
        ? 1.5
        : a.kind === 'Opening duels'
          ? 1.2
          : a.kind === 'Rotations'
            ? 1.3
            : a.kind === 'Setup'
              ? 0.7
              : 1
    return ((priority * n) / (total + 3)) * Math.min(1, n / 3)
  }
  const sorted = rows.sort((a, b) => score(b) - score(a))
  const seen = new Set<string>()
  const first: Finding[] = [],
    more: Finding[] = []
  for (const row of sorted) {
    const key = JSON.stringify([row.team, row.side, row.kind])
    if (seen.has(key)) more.push(row)
    else first.push(row)
    seen.add(key)
  }
  return [...first, ...more]
}
function teamReport(index: PatternIndex, map: string, f: Filters) {
  const places = callouts(
    map,
    index.rounds.map((c) => c.round),
  )
  const findings: Finding[] = []
  const flashes: { point: Vec; label: string }[] = []
  const context = new Map<
    string,
    { scenario: string; side: string; cases: { base: Evidence; seen: Map<string, Evidence> }[] }
  >()
  for (const c of index.rounds) {
    const r = c.round
    for (const site of ['A', 'B']) {
      const location = site + ' Site'
      const center = places.find((p) => p.name === location)?.center
      if (!center) continue
      const plant = r.Events.find((e) => e.Kind === 'Plant')
      const entries = new Map<number, number>()
      let at: number | undefined
      for (const frame of r.Frames) {
        if (plant && frame.Time > plant.Time) break
        frame.P.forEach((p, i) => {
          if (i >= r.CT && p.HP > 0 && placeName(p.Place, map) === location && !entries.has(i))
            entries.set(i, frame.Time)
        })
        if ([...entries.values()].filter((t) => frame.Time - t <= 6).length >= 2) {
          at = frame.Time
          break
        }
      }
      if (at === undefined || at < f.from || at > f.to) continue
      const t = at
      const near = (p: Vec) => distance(p, center) <= 1000
      const utility = r.Events.filter(
        (e) =>
          e.Kind === 'Utility' &&
          e.Path?.length &&
          e.Land >= t - 10 &&
          e.Land <= t + 2 &&
          near(e.Path.at(-1)!),
      )
      const setup = utility.filter((e) => c.actors.get(e.Player)?.side === 'T').length >= 2
      const scenario = site + (setup ? ' execute' : ' fast entry')
      const kill = (r.Contacts ?? r.Events.filter((e) => e.Kind === 'Kill')).find((e) => {
        if (e.Time < t - 5 || e.Time > t + 5) return false
        const a = c.actors.get(e.Player),
          b = c.actors.get(e.Victim)
        if (!a || !b || a.side === b.side) return false
        const p = r.Frames.findLast((s) => s.Time <= e.Time)?.P[b.slot]
        return p && near([p.X, p.Y])
      })
      const role = (slot: number, time: number) => {
        const freq = new Map<string, number>()
        for (const snap of r.Frames) {
          if (snap.Time > time) break
          const p = snap.P[slot]
          if (snap.Time < time - 5 || !p?.HP || !p.Place) continue
          const place = placeName(p.Place, map)
          freq.set(place, (freq.get(place) ?? 0) + 1)
        }
        return [...freq].sort((a, b) => b[1] - a[1])[0]?.[0]
      }
      for (const side of ['CT', 'T'] as const) {
        if (
          (f.side && side !== f.side) ||
          (f.team && r.Teams[side === 'CT' ? 0 : 1] !== f.team) ||
          (f.player && c.actors.get(f.player)?.side !== side)
        )
          continue
        const key = side + scenario
        if (!context.has(key)) context.set(key, { scenario, side, cases: [] })
        const base = {
          index: c.index,
          n: c.n,
          demo: c.demo,
          time: Math.max(0, t - 5),
          until: Math.min(t + 5, r.Duration),
          player: '',
        }
        const seen = new Map<string, Evidence>()
        context.get(key)!.cases.push({ base, seen })
        if (kill) {
          const player = c.actors.get(kill.Player)?.side === side ? kill.Player : kill.Victim
          const place = role(c.actors.get(player)!.slot, kill.Time)
          if (place && (!f.player || player === f.player))
            seen.set(place + ' player involved in first nearby ' + (r.Contacts ? 'damage' : 'kill'), {
              ...base,
              time: kill.Time,
              player,
            })
        }
        for (const e of utility) {
          const actor = c.actors.get(e.Player)
          if (
            actor?.side !== side ||
            (f.player && e.Player !== f.player) ||
            utilityType(e.Weapon) !== 'Flash'
          )
            continue
          const place = role(actor.slot, e.Time)
          if (!place) continue
          const point = e.Path!.at(-1)!
          let cluster = flashes.find((v) => distance(v.point, point) < 240)
          if (!cluster) {
            const nearest = [...places].sort(
              (a, b) => distance(a.center, point) - distance(b.center, point),
            )[0]
            cluster = { point, label: nearest.name + ' #' + (flashes.length + 1) }
            flashes.push(cluster)
          }
          const label = place + ' player flashes ' + cluster.label
          if (!seen.has(label))
            seen.set(label, { ...base, time: e.Time, until: Math.max(e.Land, t), player: e.Player, event: e })
        }
      }
    }
  }
  for (const { scenario, side, cases } of context.values()) {
    const labels = new Set(cases.flatMap((c) => [...c.seen.keys()]))
    for (const label of labels) {
      const yes: Evidence[] = [],
        no: Evidence[] = []
      for (const c of cases) {
        const hit = c.seen.get(label)
        if (hit) yes.push(hit)
        else no.push(c.base)
      }
      const actor = yes.every((h) => h.player === yes[0].player) ? yes[0].player : undefined
      const origin = label.split(' player ')[0]
      const plan = label.includes(' flashes ')
        ? 'On the next ' +
          scenario +
          ', have one player turn from the flash while a second watches the swing from ' +
          origin +
          '.'
        : 'When you run into this setup, clear ' +
          origin +
          ' in a pair. Review the first duel to check the angle before committing.'
      findings.push({ kind: 'Site response', label, scenario, side, yes, no, actor, plan })
    }
  }
  for (const side of ['CT', 'T'] as const)
    if (!f.side || f.side === side) findings.push(...tacticalReads(index, map, f, side))
  for (const mode of ['Rotations', 'Utility pairs'] as const) {
    const groups = detect(index, map, f, mode)
    for (const g of groups
      .filter((g) => g.rounds.length >= 2 && !/spawn|sector/i.test(g.label))
      .slice(0, 10)) {
      const ids = new Set(g.rounds.map((h) => h.index))
      const no = index.rounds
        .filter(
          (c) =>
            !ids.has(c.index) &&
            c.round.Duration >= f.from &&
            [...c.actors].some(
              ([name, a]) =>
                a.side === g.side && (!f.team || f.team === a.team) && (!f.player || f.player === name),
            ),
        )
        .map((c) => ({
          index: c.index,
          n: c.n,
          demo: c.demo,
          time: f.from,
          until: Math.min(c.round.Duration, f.to),
          player: '',
        }))
      const [a, b] = g.label.split(' → ')
      findings.push({
        plan:
          mode === 'Rotations'
            ? 'Show pressure at ' +
              b +
              ' and leave a lurker watching the exit from ' +
              a +
              '. Check when the defender actually leaves before calling a split.'
            : 'If you see the first ' +
              a.toLowerCase() +
              ', anticipate ' +
              b.split(' · ')[0].toLowerCase() +
              ' near ' +
              g.label.split(' · ')[1] +
              '. Hold a second angle through the utility.',
        kind: mode,
        label: g.label,
        side: g.side,
        scenario: 'filtered rounds',
        yes: g.rounds,
        no,
      })
    }
  }
  return findings
}

export function agentFacts(rows: Finding[]) {
  const teams = [...new Set(rows.map((r) => r.team))]
  const players = [...new Set(rows.map((r) => r.actor).filter(Boolean))]
  return rows.map((r, id) => ({
    id,
    team: teams.indexOf(r.team) + 1,
    actor: r.actor ? players.indexOf(r.actor) + 1 : 0,
    baseline: r.baseline,
    medianDuration:
      r.kind === 'Rotations'
        ? Math.round(r.yes.map((h) => h.until - h.time).sort((a, b) => a - b)[Math.floor(r.yes.length / 2)])
        : undefined,
    times: r.yes.slice(0, 12).map((h) => Math.round(h.event?.Land ?? h.time)),
    kind: r.kind,
    side: r.side,
    scenario: r.scenario,
    label: r.label,
    hits: r.yes.length,
    total: r.yes.length + r.no.length,
    matches: new Set([...r.yes, ...r.no].map((h) => h.demo)).size,
  }))
}
