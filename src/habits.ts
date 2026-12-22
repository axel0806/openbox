import { callouts, placeName } from './callouts.ts'
import { utilityType } from './statsEngine.ts'
import type { Vec } from './model.ts'
import type { PatternIndex, Filters, Side } from './patternEngine.ts'

export const modes = ['Rotations', 'Routes', 'Holds', 'Utility pairs'] as const
export type Mode = (typeof modes)[number]
type Hit = {
  index: number
  demo: number
  n: number
  player: string
  time: number
  until: number
  paths: Vec[][]
  won: boolean | null
  plant?: number
  site?: string
}
type Group = { key: string; label: string; side: Side; hits: Hit[] }
type Sample = { p: Vec; t: number; place: string }
type Visit = { place: string; start: number; end: number }
const dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1])
const seconds = (visit: Visit, track: Sample[]) => track[visit.end].t - track[visit.start].t
function visits(track: Sample[]) {
  const result: Visit[] = []
  for (const [i, s] of track.entries()) {
    const last = result.at(-1)
    if (last && last.place === s.place) last.end = i
    else result.push({ place: s.place, start: i, end: i })
  }
  return result.filter((v) => v.place && seconds(v, track) >= 0.35)
}
function trace(track: Sample[], a: number, b: number) {
  const points: Vec[] = [track[a].p]
  for (let i = a + 1; i < b; i++) if (dist(points.at(-1)!, track[i].p) > 35) points.push(track[i].p)
  points.push(track[b].p)
  return points
}
export function detect(index: PatternIndex, map: string, filters: Filters, mode: Mode, phase = '') {
  const groups = new Map<string, Group>()
  const eligible = { CT: 0, T: 0 }
  const places =
    mode === 'Utility pairs'
      ? callouts(
          map,
          index.rounds.map((c) => c.round),
        )
      : []
  function target(p: Vec) {
    let best = 560,
      label = ''
    for (const place of places) {
      const d = dist(place.center, p)
      if (d < best) {
        best = d
        label = place.name
      }
    }
    return label || 'Sector ' + Math.floor(p[0] / 420) + ',' + Math.floor(p[1] / 420)
  }
  const aliases = new Map<string, string>()
  function name(raw = '') {
    if (!aliases.has(raw)) aliases.set(raw, placeName(raw, map))
    return aliases.get(raw)!
  }
  for (const clip of index.rounds) {
    const r = clip.round
    if (r.Duration < filters.from || filters.from > filters.to) continue
    const plant = r.Events.find((e) => e.Kind === 'Plant')
    const frames = r.Frames.filter((f) => f.Time >= filters.from && f.Time <= filters.to)
    for (const side of ['CT', 'T'] as const) {
      const team = side === 'CT' ? 0 : 1
      if ((filters.side && filters.side !== side) || (filters.team && filters.team !== r.Teams[team]))
        continue
      const slots = [...clip.actors].filter(([, a]) => a.side === side)
      const picked = slots.filter(([player]) => !filters.player || filters.player === player)
      if (!picked.length) continue
      eligible[side]++
      function record(label: string, player: string, time: number, until: number, paths: Vec[][]) {
        if (mode === 'Rotations') {
          if (phase === 'switch' && !/^[AB] Site →/.test(label)) return
          if (phase === 'post' && (!plant || time < plant.Time)) return
          if (phase === 'pre' && plant && time >= plant.Time) return
          if (
            phase === 'retake' &&
            (side !== 'CT' || !plant || until < plant.Time || !label.endsWith(plant.Site + ' Site'))
          )
            return
        }
        const key = side + ' · ' + label
        let g = groups.get(key)
        if (!g) {
          g = { key, label, side, hits: [] }
          groups.set(key, g)
        }
        g.hits.push({
          index: clip.index,
          n: clip.n,
          demo: clip.demo,
          player,
          time,
          until,
          paths,
          won: r.Winner < 0 ? null : r.Winner === team,
          plant: plant?.Time,
          site: plant?.Site,
        })
      }
      if (mode === 'Utility pairs') {
        const throws = r.Events.filter(
          (e) =>
            e.Kind === 'Utility' &&
            e.Path?.length &&
            e.Time >= filters.from &&
            e.Time <= filters.to &&
            clip.actors.get(e.Player)?.side === side,
        )
        for (const [i, a] of throws.entries()) {
          for (let j = i + 1; j < throws.length; j++) {
            const b = throws[j]
            if (b.Time - a.Time > 6) break
            if (filters.player && a.Player !== filters.player && b.Player !== filters.player) continue
            const x = a.Path!.at(-1)!,
              y = b.Path!.at(-1)!
            if (dist(x, y) > 1200) continue
            const label =
              utilityType(a.Weapon) +
              ' → ' +
              utilityType(b.Weapon) +
              ' · ' +
              target([(x[0] + y[0]) / 2, (x[1] + y[1]) / 2])
            record(
              label,
              [...new Set([a.Player, b.Player])].join(' + '),
              a.Time,
              Math.min(r.Duration, Math.max(a.Land, b.Land, b.Time)),
              [a.Path!, b.Path!],
            )
          }
        }
        continue
      }
      for (const [player, { slot }] of picked) {
        const track: Sample[] = []
        for (const f of frames) {
          const p = f.P[slot]
          if (!p?.HP) {
            if (track.length) break
            continue
          }
          track.push({ p: [p.X, p.Y], t: f.Time, place: name(p.Place) })
        }
        if (mode === 'Holds') {
          for (let a = 0; a < track.length;) {
            let b = a
            while (b + 1 < track.length && dist(track[a].p, track[b + 1].p) <= 180) b++
            if (track[b].t - track[a].t >= 4) {
              const mid = track[(a + b) >> 1]
              const label =
                mid.place || 'Sector ' + Math.floor(mid.p[0] / 360) + ',' + Math.floor(mid.p[1] / 360)
              record(label, player, track[a].t, track[b].t, [trace(track, a, b)])
              a = b + 1
            } else a++
          }
          continue
        }
        const stops = visits(track)
        if (mode === 'Routes') {
          for (let i = 2; i < stops.length; i++) {
            const [a, b, c] = stops.slice(i - 2, i + 1)
            if (a.place === b.place || b.place === c.place || a.place === c.place) continue
            if (track[c.start].t - track[a.end].t > 25) continue
            record([a.place, b.place, c.place].join(' → '), player, track[a.end].t, track[c.start].t, [
              trace(track, a.end, c.start),
            ])
          }
        } else {
          let previousSite = -1
          for (let i = 0; i < stops.length; i++) {
            const dest = stops[i]
            if (!/^[AB] Site$/.test(dest.place)) continue
            for (let j = i - 1; j >= Math.max(0, previousSite); j--) {
              const source = stops[j],
                a = track[source.end],
                b = track[dest.start]
              if (source.place === dest.place || b.t - a.t > 35) break
              if (
                seconds(source, track) < 3 ||
                /spawn/i.test(source.place) ||
                a.t < 5 ||
                dist(a.p, b.p) < 900
              )
                continue
              if (
                j !== previousSite &&
                !track
                  .slice(source.start, source.end + 1)
                  .some((s, k, arr) => k >= 1 && s.t - arr[0].t >= 3 && dist(s.p, arr[0].p) < 400)
              )
                continue
              record(source.place + ' → ' + dest.place, player, a.t, b.t, [
                trace(track, source.end, dest.start),
              ])
              break
            }
            previousSite = i
          }
        }
      }
    }
  }
  return [...groups.values()]
    .map((g) => {
      g.hits.sort((a, b) => a.index - b.index || a.time - b.time)
      const rounds = g.hits.filter((hit, i) => !i || g.hits[i - 1].index !== hit.index)
      const durations = g.hits.map((h) => h.until - h.time).sort((a, b) => a - b)
      const median =
        (durations[Math.floor(durations.length / 2)] + durations[Math.floor((durations.length - 1) / 2)]) / 2
      return {
        ...g,
        rounds,
        median,
        eligible: eligible[g.side],
        wins: rounds.filter((h) => h.won).length,
        known: rounds.filter((h) => h.won !== null).length,
      }
    })
    .sort(
      (a, b) =>
        b.rounds.length - a.rounds.length || b.hits.length - a.hits.length || a.key.localeCompare(b.key),
    )
}
