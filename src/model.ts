export type Vec = [number, number]
export type Player = {
  X: number
  Y: number
  Z: number
  Yaw: number
  HP: number
  Armor: number
  Cash: number
  Kills: number
  Deaths: number
  Assists: number
  Gun: string
  Active: string
  Items: string[] | null
  Kit: boolean
  Helmet: boolean
}
export type Frame = { Time: number; P: Player[]; Bomb: Vec; Carrier: string }
export type Moment = {
  Site?: string
  Headshot?: boolean
  Assister?: string
  Time: number
  Land: number
  Kind: string
  Player: string
  Victim: string
  Weapon: string
  Path: Vec[] | null
  Samples?: number[]
}
export type Round = {
  Damage?: number[]
  Start: number
  Duration: number
  Teams: string[]
  Score: number[]
  Value: number[]
  Players: string[]
  Frames: Frame[]
  Events: Moment[]
  Winner: number
  CT: number
}
export type Match = { Map: string; Rounds: Round[]; id: string }
export type Entry = {
  name: string
  id: string
  mtimeMs: number
  size: number
  source: string
  cached: boolean
}
export type Library = {
  demos: Entry[]
  recordings: string[]
  plugin: boolean
  sync: { configured: boolean; status: string }
}
export type Pin = { id: string; x: number; y: number; time: number; round: number; text: string }
export const clock = (sec: number) =>
  Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0')
export const money = (n: number) => '$' + n.toLocaleString('en-US')
export const mapName = (s: string) =>
  s
    .replace(/^(de|cs|ar)_/, '')
    .replace(/_/g, ' ')
    .replace('dust2', 'Dust II')
    .replace(/^./, (m) => m.toUpperCase())
export const clamp = (n: number, max: number, min = 0) => Math.max(min, Math.min(n, max))
export const ct = '#65bdff',
  tt = '#ffb351'
export function item(gun: string) {
  const key = gun.toLowerCase().replace(/[^a-z0-9]/g, '')
  return (
    (
      {
        deserteagle: 'deagle',
        dualberettas: 'dual-elite',
        glock18: 'glock',
        m4a1s: 'm4a1',
        hegrenade: 'he-grenade',
        smokegrenade: 'smoke-grenade',
        incendiarygrenade: 'incendiary-grenade',
        decoygrenade: 'decoy',
        fiveseven: 'five-seven',
        c4: 'bomb',
        r8revolver: 'revolver',
        ppbizon: 'bizon',
        sawedoff: 'sawed-off',
        galil: 'galilar',
        cz75auto: 'cz75a',
        ssg08: 'ssg08',
        sg556: 'sg553',
      } as Record<string, string>
    )[key] || key
  )
}
export function frame(r: Round, t: number) {
  const a = r.Frames
  let lo = 0,
    hi = a.length
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (a[mid].Time <= t) lo = mid
    else hi = mid
  }
  const f = a[lo],
    g = a[lo + 1]
  if (!g || t <= f.Time) return f
  const u = (t - f.Time) / (g.Time - f.Time)
  return {
    ...f,
    P: f.P.map((p, i) => {
      const q = g.P[i]
      return {
        ...p,
        X: p.X + (q.X - p.X) * u,
        Y: p.Y + (q.Y - p.Y) * u,
        Yaw: p.Yaw + (((q.Yaw - p.Yaw + 540) % 360) - 180) * u,
      }
    }),
  }
}
export const buy = (r: Round, i: number) =>
  [0, 12].includes(r.Score[0] + r.Score[1])
    ? 'Pistol'
    : r.Value[i] < 6000
      ? 'Eco'
      : r.Value[i] < 13000
        ? 'Force buy'
        : r.Value[i] < 20000
          ? 'Half buy'
          : 'Full buy'
export const clean = { team: '', side: '', own: '', enemy: '', player: '', gun: '', result: '' }
export type Filters = typeof clean
export function matches(r: Round, f: Filters) {
  return r.Teams.some((team, i) => {
    if (
      (f.team && team !== f.team) ||
      (f.side && f.side !== ['CT', 'T'][i]) ||
      (f.own && buy(r, i) !== f.own) ||
      (f.enemy && buy(r, 1 - i) !== f.enemy) ||
      (f.result && (r.Winner === i ? 'Win' : 'Loss') !== f.result)
    )
      return false
    return r.Frames[0].P.some(
      (p, j) =>
        Number(j >= r.CT) === i && (!f.gun || f.gun === p.Gun) && (!f.player || r.Players[j] === f.player),
    )
  })
}
export async function api<T>(url: string, body?: BodyInit): Promise<T> {
  const res = await fetch(
    '/api/' + url,
    body === undefined ? {} : { method: 'POST', headers: { 'X-Openbox': '1' }, body },
  )
  const data = await res.json()
  if (!res.ok) throw Error(data.error || 'Request failed')
  return data
}
export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('ob:' + key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
export const save = (key: string, value: unknown) => localStorage.setItem('ob:' + key, JSON.stringify(value))
