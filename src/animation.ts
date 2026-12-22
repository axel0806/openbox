import type { Vec } from './model.ts'

export const cueTypes = ['Move', 'Smoke', 'Flash', 'Molotov', 'HE'] as const
export type Cue = { slot: number; at: number; kind: (typeof cueTypes)[number]; point: Vec }
export type Plan = { starts: Vec[]; ct: number; cues: Cue[] }
export const effectLength = { Smoke: 18, Flash: 1, Molotov: 7, HE: 1 }
export function isPlan(data: unknown, count: number): data is Plan {
  if (!data || typeof data !== 'object') return false
  const p = data as Plan
  const point = (v: unknown) =>
    Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n) && n >= 0 && n <= 1024)
  return (
    Number.isInteger(p.ct) &&
    p.ct >= 0 &&
    p.ct <= count &&
    count > 0 &&
    count <= 64 &&
    Array.isArray(p.starts) &&
    p.starts.length === count &&
    p.starts.every(point) &&
    Array.isArray(p.cues) &&
    p.cues.length <= 300 &&
    p.cues.every(
      (c) =>
        c &&
        Number.isInteger(c.slot) &&
        c.slot >= 0 &&
        c.slot < count &&
        Number.isFinite(c.at) &&
        c.at >= 0 &&
        c.at <= 120 &&
        cueTypes.includes(c.kind) &&
        point(c.point),
    ) &&
    new Set(p.cues.map((c) => [c.slot, c.at, c.kind].join('/'))).size === p.cues.length
  )
}
export function track(plan: Plan, slot: number) {
  const moves = plan.cues.filter((c) => c.slot === slot && c.kind === 'Move').sort((a, b) => a.at - b.at)
  return moves[0]?.at === 0 ? moves : [{ at: 0, point: plan.starts[slot] }, ...moves]
}
export function position(plan: Plan, slot: number, t: number): Vec {
  t = Math.max(0, t)
  let prev = { at: 0, point: plan.starts[slot] }
  for (const next of track(plan, slot)) {
    if (t < next.at) {
      const u = (t - prev.at) / (next.at - prev.at)
      return [
        prev.point[0] + u * (next.point[0] - prev.point[0]),
        prev.point[1] + u * (next.point[1] - prev.point[1]),
      ]
    }
    prev = next
  }
  return prev.point
}
export function putCue(plan: Plan, cue: Cue): Plan {
  const cues = plan.cues.filter((c) => c.slot !== cue.slot || c.at !== cue.at || c.kind !== cue.kind)
  return { ...plan, cues: [...cues, cue].sort((a, b) => a.at - b.at) }
}
