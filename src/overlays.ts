import { frame, clamp, type Round, type Vec, type Moment } from './model.ts'
import { utilityType } from './statsEngine.ts'

export type Overlay = { round: Round; offset: number; index: number; number: number }
export type Visibility = { players: string[]; grenades: string[]; dots: boolean }
export const grenadeTypes = ['Smoke', 'Flash', 'HE', 'Fire', 'Decoy']
export const defaults: Visibility = { players: [], grenades: grenadeTypes, dots: true }

export function expiry(e: Moment) {
  const type = utilityType(e.Weapon)
  return Math.max(e.Land, e.Time + 0.5) + (type === 'Smoke' ? 18 : type === 'Fire' ? 7 : 1)
}

export function flight(e: Moment, time: number): Vec {
  const path = e.Path!
  const s = e.Samples
  if (time >= e.Land) return path.at(-1)!
  let loc = clamp((time - e.Time) / Math.max(0.1, e.Land - e.Time), 1) * (path.length - 1)
  if (s && s.length === path.length) {
    const k = s.findIndex((t) => t > time)
    loc = k < 0 ? path.length - 1 : k === 0 ? 0 : k - 1 + (time - s[k - 1]) / (s[k] - s[k - 1])
  }
  const a = path[Math.floor(loc)],
    b = path[Math.ceil(loc)]
  return [a[0] + (b[0] - a[0]) * (loc % 1), a[1] + (b[1] - a[1]) * (loc % 1)]
}

export function sampleOverlays(
  overlays: Overlay[],
  time: number,
  side: string,
  solo: string,
  view: Visibility,
  utility: boolean,
) {
  return overlays.flatMap(({ round: r, offset, index, number }) => {
    const t = time + offset
    if (t < 0 || t > r.Duration) return []
    const allowed = (i: number) =>
      i >= 0 &&
      (!side || side === (i < r.CT ? 'CT' : 'T')) &&
      (solo ? r.Players[i] === solo : !view.players.length || view.players.includes(r.Players[i]))
    const players = view.dots
      ? frame(r, t).P.flatMap((p, i) =>
          p.HP > 0 && allowed(i) ? [{ point: [p.X, p.Y] as Vec, ct: i < r.CT, name: r.Players[i] }] : [],
        )
      : []
    const throws =
      utility && view.grenades.length
        ? r.Events.flatMap((e) => {
            if (e.Kind !== 'Utility' || !e.Path?.length || t < e.Time || t >= expiry(e)) return []
            const i = r.Players.indexOf(e.Player)
            if (!allowed(i) || !view.grenades.includes(utilityType(e.Weapon))) return []
            return [{ point: flight(e, t), ct: i < r.CT, event: e }]
          })
        : []
    return [{ index, number, time: t, players, throws }]
  })
}

export function inBox(samples: ReturnType<typeof sampleOverlays>, a: Vec, b: Vec, project: (p: Vec) => Vec) {
  return samples
    .filter((s) =>
      [...s.players, ...s.throws].some((item) => {
        const [x, y] = project(item.point)
        return (
          x >= Math.min(a[0], b[0]) &&
          x <= Math.max(a[0], b[0]) &&
          y >= Math.min(a[1], b[1]) &&
          y <= Math.max(a[1], b[1])
        )
      }),
    )
    .map((s) => s.index)
}
