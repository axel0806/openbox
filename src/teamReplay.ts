import type { Match, Round } from './model'
import maps from './maps.json'
import { call, teamState, type Post } from './teamClient'

import { ensure, reviewRound } from './teamSchema'
async function encode(r: Round) {
  const stream = new Blob([JSON.stringify(reviewRound(r))])
    .stream()
    .pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16000) binary += String.fromCharCode(...bytes.subarray(i, i + 16000))
  return btoa(binary)
}
async function decode(data: string) {
  const buf = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  const reader = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  let total = 0
  const chunks: Uint8Array<ArrayBuffer>[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > 24 * 1024 * 1024) {
      await reader.cancel()
      throw Error('Round is too large')
    }
    chunks.push(new Uint8Array(value))
  }
  return reviewRound(JSON.parse(await new Blob(chunks).text()))
}
export async function uploadReplay(game: Match, digest: string, progress: (msg: string) => void) {
  const { session, project } = teamState()
  const parts = await call<number[]>('parts', { digest })
  for (const [n, r] of game.Rounds.entries()) {
    if (parts.includes(n)) continue
    progress('Sharing round ' + (n + 1) + ' / ' + game.Rounds.length)
    const data = await encode(r)
    ensure(teamState().session === session && teamState().project === project)
    await call('upload', { digest, n, data }, session, project)
  }
}
export async function downloadReplay(body: Post, progress: (s: string) => void): Promise<Match> {
  const { digest, starts, map, schema } = body
  ensure(
    schema === 1 &&
      digest &&
      /^[a-f0-9]{64}$/.test(digest) &&
      map &&
      Object.hasOwn(maps, map) &&
      starts?.length &&
      starts.length <= 500,
  )
  const { session, project } = teamState()
  const cache = await caches.open('openbox-rounds-' + session!.id + '-' + project)
  const Rounds: Round[] = []
  const parts = await call<number[]>('parts', { digest })
  for (const [n, tick] of starts.entries()) {
    ensure(teamState().session === session && teamState().project === project && parts.includes(n))
    progress('Loading round ' + (n + 1) + ' / ' + starts.length)
    const key = '/team-cache/v1/' + digest + '/' + n
    const cached = await cache.match(key)
    const data = cached
      ? await cached.text()
      : (await call<{ data: string }>('download', { digest, n }, session, project)).data
    const r = await decode(data)
    ensure(Math.round(r.Start * 64) === tick)
    Rounds.push(r)
    if (!cached) await cache.put(key, new Response(data)).catch(() => {})
  }
  return { id: 'team-' + digest, Map: map, Rounds }
}
