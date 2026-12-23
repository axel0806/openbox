import type { Match } from './model.ts'
import type { Clip } from './searchEngine.ts'

type Coaching = { exact?: boolean; owner?: string; done?: boolean; lower?: boolean }
export type Hit = Coaching & { index: number; time: number; until?: number; note?: string }
export function bounds(hit: Hit | undefined, duration: number) {
  if (!hit) return [0, duration]
  if (hit.exact && hit.until !== undefined) return [hit.time, hit.until]
  return [
    Math.max(0, hit.time - 3),
    hit.time || hit.until !== undefined ? Math.min(duration, (hit.until ?? hit.time) + 5) : duration,
  ]
}
export type Segment = Coaching & {
  match: string
  demo?: string
  teams: string
  round: number
  time: number
  until?: number
  note: string
}
export type Playlist = { title: string; map: string; items: Segment[] }
export const maxSegments = 1000

export type ClipMode = 'moment' | 'context' | 'round'
export function clipWindow(time: number, duration: number, mode: ClipMode) {
  const at = Math.max(0, Math.min(time, duration))
  if (mode === 'round' || duration <= 0) return { time: 0 }
  if (mode === 'moment') return { time: at }
  return { time: Math.max(0, at - 10), until: Math.min(duration, at + 10), exact: true }
}

export function mergeClips(list: Playlist, incoming: Playlist) {
  if (list.map !== incoming.map) throw Error('Choose a playlist on the same map.')
  const key = (s: Segment) => JSON.stringify([s.match, s.round, s.time, s.until, !!s.exact, s.note, s.lower])
  const seen = new Set(list.items.map(key))
  const items = [...list.items]
  for (const clip of incoming.items) {
    const id = key(clip)
    if (seen.has(id)) continue
    seen.add(id)
    items.push(clip)
  }
  if (items.length > maxSegments) throw Error('A playlist can hold up to ' + maxSegments + ' clips.')
  return { ...list, items }
}

// Library IDs include local paths. Match the same recording across computers
// using the round starts and teams already present in the parsed replay.
export function matchKey(game: Match) {
  return JSON.stringify([game.Map, game.Rounds[0].Teams, game.Rounds.map((r) => r.Start)])
}
export function segment(
  { game, n }: Clip,
  { time, until, note = '', exact, owner, done, lower }: Omit<Hit, 'index'>,
): Segment {
  return {
    match: matchKey(game),
    demo: game.id,
    teams: game.Rounds[n].Teams.join(' vs '),
    round: n,
    time,
    until,
    note,
    exact,
    owner,
    done,
    lower,
  }
}
export function encodePlaylist(list: Playlist) {
  return JSON.stringify(
    { version: 1, title: list.title, map: list.map, items: list.items.map(({ demo, ...rest }) => rest) },
    null,
    2,
  )
}
export function decodePlaylist(raw: string): Playlist {
  const data = JSON.parse(raw)
  const string = (s: unknown, n: number) => typeof s === 'string' && s.length <= n
  const seconds = (n: number) => Number.isFinite(n) && n >= 0 && n <= 86400
  if (
    data?.version !== 1 ||
    !string(data.title, 80) ||
    !data.title.trim() ||
    !string(data.map, 80) ||
    !data.map ||
    !Array.isArray(data.items) ||
    data.items.length > maxSegments
  )
    throw Error('Choose a valid Openbox playlist.')
  const items = data.items.map((row: Segment) => {
    if (
      !row ||
      !string(row.match, 4096) ||
      !row.match ||
      !string(row.teams, 256) ||
      !Number.isInteger(row.round) ||
      row.round < 0 ||
      !seconds(row.time) ||
      (row.until !== undefined && (!seconds(row.until) || row.until < row.time)) ||
      (row.exact !== undefined && typeof row.exact !== 'boolean') ||
      (row.exact && (row.until === undefined || row.until <= row.time)) ||
      (row.owner !== undefined && !string(row.owner, 80)) ||
      (row.done !== undefined && typeof row.done !== 'boolean') ||
      (row.lower !== undefined && typeof row.lower !== 'boolean') ||
      !string(row.note, 1500)
    )
      throw Error('A clip contains invalid match, timing or note data.')
    const { match, teams, round, time, until, note } = row
    return { match, teams, round, time, until, note, ...coaching(row) }
  })
  return { title: data.title.trim(), map: data.map, items }
}

function coaching({ owner, done, exact, lower }: Coaching) {
  return {
    ...(lower !== undefined && { lower }),
    ...(owner !== undefined && { owner }),
    ...(done !== undefined && { done }),
    ...(exact !== undefined && { exact }),
  }
}
export function resolvePlaylist(list: Playlist, clips: Clip[]): Hit[] {
  const keys = new Map<Match, string>()
  const byMatch = new Map<string, Map<number, number>>()
  clips.forEach(({ game, n }, index) => {
    if (game.Map !== list.map) return
    if (!keys.has(game)) keys.set(game, matchKey(game))
    const key = keys.get(game)!
    if (!byMatch.has(key)) byMatch.set(key, new Map())
    byMatch.get(key)!.set(n, index)
  })
  return list.items.map(({ match, round, time, until, note, teams, ...meta }) => {
    const index = byMatch.get(match)?.get(round)
    if (index === undefined)
      throw Error('Open ' + teams + ' in the viewer or add it in Multi-view, then try again.')
    if ((until ?? time) > clips[index].game.Rounds[round].Duration)
      throw Error('Clip exceeds the length of round ' + (round + 1) + '.')
    return { index, time, until, note, ...coaching(meta) }
  })
}
