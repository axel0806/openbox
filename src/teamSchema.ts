import type { Round, Vec } from './model.ts'
export function ensure(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid or incompatible team replay')
}
function text(s: string) {
  ensure(typeof s === 'string' && s.length <= 256)
  return s
}
function num(v: number) {
  ensure(Number.isFinite(v) && Math.abs(v) < 1e9)
  return v
}
function vec(v: Vec): Vec {
  return [num(v[0]), num(v[1])]
}
// Apply the same explicit projection before upload and after download.
export function reviewRound(r: Round): Round {
  const count = r.Players.length
  ensure(
    count > 0 &&
      count <= 64 &&
      r.CT >= 0 &&
      r.CT <= count &&
      Number.isInteger(r.CT) &&
      r.Duration > 0 &&
      r.Duration < 3600 &&
      r.Frames.length &&
      r.Frames.length < 60000,
  )
  ensure(r.Teams.length === 2 && r.Score.length === 2 && r.Value.length === 2)
  return {
    Start: num(r.Start),
    Duration: num(r.Duration),
    Winner: num(r.Winner),
    CT: r.CT,
    Teams: r.Teams.map(text),
    Score: r.Score.map(num),
    Value: r.Value.map(num),
    Players: r.Players.map(text),
    Frames: r.Frames.map((f) => {
      ensure(f.P.length === count)
      return {
        Time: num(f.Time),
        Carrier: text(f.Carrier ?? ''),
        Bomb: f.Bomb ? vec(f.Bomb) : [0, 0],
        P: f.P.map((p) => ({
          X: num(p.X),
          Y: num(p.Y),
          Z: num(p.Z),
          HP: num(p.HP),
          Yaw: num(p.Yaw),
          Armor: num(p.Armor),
          Cash: num(p.Cash),
          Kills: num(p.Kills),
          Deaths: num(p.Deaths),
          Assists: num(p.Assists),
          Gun: text(p.Gun),
          Active: text(p.Active),
          Place: text(p.Place ?? ''),
          Items: p.Items?.map(text) ?? null,
          Kit: !!p.Kit,
          Helmet: !!p.Helmet,
        })),
      }
    }),
    Events: (r.Events || []).map((e) => ({
      Time: num(e.Time),
      Land: num(e.Land ?? 0),
      Kind: text(e.Kind),
      Player: text(e.Player),
      Victim: text(e.Victim),
      Weapon: text(e.Weapon),
      Site: text(e.Site ?? ''),
      Assister: text(e.Assister ?? ''),
      Headshot: !!e.Headshot,
      Wallbang: !!e.Wallbang,
      NoScope: !!e.NoScope,
      ThroughSmoke: !!e.ThroughSmoke,
      AttackerBlind: !!e.AttackerBlind,
      AssistedFlash: !!e.AssistedFlash,
      Path: e.Path?.map(vec) ?? null,
      Samples: e.Samples?.map(num),
    })),
  }
}
