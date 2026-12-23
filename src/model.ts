import { stored, snapshot, persist } from './workspace.ts'
export type Vec = [number, number]
export type Player = {
  Boosted?: boolean
  Pitch?: number
  Place?: string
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
  ThrowView?: number[]
  Site?: string
  Headshot?: boolean
  Wallbang?: boolean
  ThroughSmoke?: boolean
  NoScope?: boolean
  AttackerBlind?: boolean
  AssistedFlash?: boolean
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
export const killFlags = {
  Headshot: 'Headshot',
  Wallbang: 'Wallbang',
  ThroughSmoke: 'Through smoke',
  NoScope: 'No-scope',
  AttackerBlind: 'Blinded attacker',
  AssistedFlash: 'Flash assist',
}
export function killDetails(e: Moment) {
  return (Object.keys(killFlags) as (keyof typeof killFlags)[])
    .filter((key) => e[key])
    .map((key) => killFlags[key])
}
export const speeds = [0.25, 0.5, 0.75, 1, 1.5, 2, 4, 5, 8]
export type Impact = { Rounds: number; Rating: number; Swing: number; KAST: number; MinKAST: number; MaxKAST: number }
export type Round = {
  Ratings?: Record<'All' | 'CT' | 'T', Impact>[]
  Impact?: Impact[]
  Voice?: { T: number; P: number; Data: string }[]
  IDs?: string[]
  Damage?: number[]
  Contacts?: { Time: number; Player: string; Victim: string }[]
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
export type SyncPoint = 'Start' | 'Kill' | 'Plant' | 'Utility'
export function anchorTime(round: Round, mode: SyncPoint) {
  if (mode === 'Start') return 0
  return round.Events.find((e) => {
    if (e.Kind !== mode) return false
    if (mode !== 'Kill') return true
    const a = round.Players.indexOf(e.Player),
      b = round.Players.indexOf(e.Victim)
    return a >= 0 && b >= 0 && a < round.CT !== b < round.CT
  })?.Time
}
export type Match = { Map: string; Rounds: Round[]; id: string; VoiceSkipped?: number }
export type ResultRound = Pick<Round, 'Teams' | 'Score' | 'Winner'>
export function matchDetails(map: string, rounds: number, last: ResultRound) {
  // Scores are captured at round start. Keep the last round's team order across side swaps.
  return {
    map,
    rounds,
    teams: last.Teams,
    score: last.Score.map((points, side) => points + Number(last.Winner === side)),
  }
}
export type Entry = {
  details?: ReturnType<typeof matchDetails>
  digest?: string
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
export type Pin = {
  lower?: boolean
  id: string
  x: number
  y: number
  time: number
  round: number
  text: string
}
export const clock = (sec: number) =>
  Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0')
export function matchingComments(pins: Pin[], terms: string[]) {
  return pins
    .filter((p) => {
      const text = p.text.toLowerCase()
      return terms.every((term) =>
        /^r\d+$/.test(term)
          ? p.round + 1 === Number(term.slice(1))
          : clock(p.time) === term || text.includes(term),
      )
    })
    .sort((a, b) => a.round - b.round || a.time - b.time)
}
export const money = (n: number) => '$' + n.toLocaleString('en-US')
export const mapName = (s: string) =>
  s
    .replace(/^(de|cs|ar)_/, '')
    .replace(/_/g, ' ')
    .replace('dust2', 'Dust II')
    .replace(/^./, (m) => m.toUpperCase())
export const clamp = (n: number, max: number, min = 0) => Math.max(min, Math.min(n, max))
export const ct = '#73c5ff',
  tt = '#ffb254'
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
export const clean = {
  team: '',
  side: '',
  own: '',
  enemy: '',
  player: '',
  gun: '',
  result: '',
  awps: '',
  enemyAwps: '',
  site: '',
  opening: '',
  alive: '',
  against: '',
  advantage: '',
  checkpoint: '',
}
export type Filters = typeof clean
export function awpCount(r: Round, i: number) {
  return r.Frames[0].P.filter((p, j) => Number(j >= r.CT) === i && p.Gun.toUpperCase() === 'AWP').length
}
function matchesAwps(count: number, target: string) {
  return target === '2+' ? count >= 2 : count === Number(target)
}
export function firstDuel(r: Round) {
  return r.Events.find((e) => {
    if (e.Kind !== 'Kill') return false
    const a = r.Players.indexOf(e.Player),
      b = r.Players.indexOf(e.Victim)
    return a >= 0 && b >= 0 && Number(a >= r.CT) !== Number(b >= r.CT)
  })
}
export function matches(r: Round, f: Filters) {
  const plant = r.Events.find((e) => e.Kind === 'Plant')
  if (f.site && (f.site === 'No plant' ? !!plant : plant?.Site !== f.site)) return false
  const duel = f.opening || f.checkpoint === 'First duel' ? firstDuel(r) : undefined
  const target =
    f.checkpoint === 'Plant'
      ? plant?.Time
      : f.checkpoint === 'First duel'
        ? duel?.Time
        : parseInt(f.checkpoint)
  const snapshot = f.checkpoint && f.checkpoint !== 'Any time'
  if (snapshot && (target === undefined || target > r.Duration)) return false
  return r.Teams.some((team, i) => {
    if (
      (f.team && team !== f.team) ||
      (f.side && f.side !== ['CT', 'T'][i]) ||
      (f.own && buy(r, i) !== f.own) ||
      (f.enemy && buy(r, 1 - i) !== f.enemy) ||
      (f.awps && !matchesAwps(awpCount(r, i), f.awps)) ||
      (f.enemyAwps && !matchesAwps(awpCount(r, 1 - i), f.enemyAwps)) ||
      (f.opening &&
        (!duel || (Number(r.Players.indexOf(duel.Player) >= r.CT) === i ? 'Won' : 'Lost') !== f.opening)) ||
      (f.result && (r.Winner < 0 || (r.Winner === i ? 'Win' : 'Loss') !== f.result))
    )
      return false
    if (f.alive || f.against || f.advantage || snapshot) {
      const state = (frame: Frame) => {
        let own = 0,
          enemy = 0
        frame.P.forEach((p, j) => {
          if (p.HP > 0) {
            if (Number(j >= r.CT) === i) own++
            else enemy++
          }
        })
        return (
          (!f.alive || own === Number(f.alive)) &&
          (!f.against || enemy === Number(f.against)) &&
          (!f.advantage || (own === enemy ? 'Even' : own > enemy ? 'Ahead' : 'Behind') === f.advantage)
        )
      }
      if (snapshot) {
        const at = r.Frames.find((frame) => frame.Time >= target!) ?? r.Frames.at(-1)!
        if (!state(at)) return false
      } else if (!r.Frames.some(state)) return false
    }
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
  if (stored(key)) return (snapshot()[key] as T) ?? fallback
  try {
    return JSON.parse(localStorage.getItem('ob:' + key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
export const save = (key: string, value: unknown) =>
  stored(key) ? persist(key, value) : localStorage.setItem('ob:' + key, JSON.stringify(value))
