import type { TeamRound } from './statsEngine.ts'
import { placeName } from './callouts.ts'
import { awpCount } from './model.ts'

type Evidence = {
  index: number
  time: number
  until?: number
  round: number
  game: string
  won: boolean
  detail: string
}
type Sample = { label: string; hit: Evidence }
type Topic = 'Openings' | 'Site choices' | 'After first death' | 'Utility'
export function tendencies(entries: TeamRound[]) {
  const groups = new Map<string, { topic: Topic; samples: Sample[] }>()
  for (const { sample, team, players } of entries) {
    const { round: r, index, clip, teams, opening, moments } = sample
    const side = teams[team].side,
      own = teams[team].buy,
      enemy = teams[1 - team].buy
    const selected = new Set(players.map((p) => p.slot))
    const record = (
      topic: Topic,
      condition: string,
      label: string,
      time: number,
      detail: string,
      until?: number,
    ) => {
      const key = side + ' · ' + condition
      if (!groups.has(key)) groups.set(key, { topic, samples: [] })
      groups.get(key)!.samples.push({
        label,
        hit: { index, time, until, detail, round: clip.n + 1, game: clip.game.id, won: r.Winner === team },
      })
    }
    const at = r.Frames.find((f) => f.Time >= 12)
    if (at)
      for (const { slot, name } of players) {
        const p = at.P[slot]
        if (!p?.HP || !p.Place) continue
        const where = placeName(p.Place, clip.game.Map)
        record('Openings', name + ' at 12s', where, at.Time, name + ' · ' + where)
        if (r.Frames[0].P[slot]?.Gun.toUpperCase() === 'AWP')
          record('Openings', name + ' with an AWP at 12s', where, at.Time, name + ' · ' + where)
      }
    const plant = moments.find((m) => m.site)
    if (team === 1) {
      const site = plant ? (plant.site === 'Unknown' ? 'Unknown site' : plant.site + ' site') : 'No plant'
      const detail = own + ' vs ' + enemy + ' · ' + site
      const time = plant?.event.Time ?? Math.max(0, r.Duration - 5)
      const mid = r.Frames.find(
        (f) =>
          f.Time <= 30 &&
          f.Time < (plant?.event.Time ?? r.Duration) &&
          players.some(({ slot }) => {
            const p = f.P[slot]
            return p?.HP > 0 && placeName(p.Place, clip.game.Map) === 'Mid'
          }),
      )
      record('Site choices', 'All attacks', site, time, detail)
      record('Site choices', 'Facing ' + enemy.toLowerCase(), site, time, detail)
      if (plant && plant.site !== 'Unknown') {
        const execute = moments.filter(
          (m) =>
            m.utility &&
            m.actor !== undefined &&
            selected.has(m.actor) &&
            m.event.Time >= time - 15 &&
            m.event.Time <= time,
        )
        const utility = [...new Set(execute.map((m) => m.utility))].sort().join(' + ') || 'No utility'
        record(
          'Utility',
          plant.site + ' · 15s before plant vs ' + enemy.toLowerCase(),
          utility,
          Math.max(0, time - 15),
          detail + ' · ' + execute.length + ' throws',
          time,
        )
      }
      record('Site choices', own + ' rounds', site, time, detail)
      if (mid)
        record(
          'Site choices',
          'Mid visited in first 30s',
          site,
          mid.Time,
          detail + ' · Mid at ' + Math.floor(mid.Time) + 's',
          plant?.event.Time ?? r.Duration,
        )
      const awps = awpCount(r, team)
      if (awps) record('Site choices', awps + ' starting AWP' + (awps > 1 ? 's' : ''), site, time, detail)
    }
    if (opening && opening.victim !== undefined && Number(opening.victim >= r.CT) === team) {
      const reply = moments.find((m) => m.enemyKill && m.event.Time > opening.event.Time)
      const recovered =
        reply?.actor !== undefined &&
        Number(reply.actor >= r.CT) === team &&
        reply.event.Time - opening.event.Time <= 10
      const detail = opening.event.Victim + ' died first · ' + (r.Winner === team ? 'Won' : 'Lost')
      record(
        'After first death',
        'First response within 10s',
        recovered ? 'Got the next kill' : 'No quick reply',
        opening.event.Time,
        detail,
        Math.min(r.Duration, opening.event.Time + 10),
      )
      if (r.Winner >= 0)
        record(
          'After first death',
          'Round outcome after losing opener',
          r.Winner === team ? 'Won' : 'Lost',
          opening.event.Time,
          detail,
          r.Duration,
        )
    }
    const first = moments.find(
      (m) => m.utility && m.actor !== undefined && selected.has(m.actor) && m.event.Time <= 20,
    )
    record(
      'Utility',
      'First throw within 20s',
      first?.utility || 'No throw',
      first?.event.Time ?? 0,
      first ? first.event.Player + ' · ' + first.utility : 'No early utility',
    )
    if (first) {
      const snap = r.Frames.find((f) => f.Time >= first.event.Time)
      const origin = placeName(snap?.P[first.actor!]?.Place, clip.game.Map)
      if (origin)
        record(
          'Utility',
          'First throw vs ' + enemy.toLowerCase(),
          first.utility + ' from ' + origin,
          first.event.Time,
          first.event.Player + ' · ' + origin,
        )
    }
  }
  return [...groups]
    .flatMap(([condition, { topic, samples }]) => {
      const outcomes = new Map<string, Evidence[]>()
      for (const { label, hit } of samples) {
        if (!outcomes.has(label)) outcomes.set(label, [])
        outcomes.get(label)!.push(hit)
      }
      return [...outcomes].map(([label, hits]) => ({
        condition,
        topic,
        label,
        hits,
        total: samples.length,
        rate: hits.length / samples.length,
      }))
    })
    .sort((a, b) => b.hits.length - a.hits.length || b.rate - a.rate)
}
