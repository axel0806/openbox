import { useEffect, useMemo, useRef, useState } from 'react'
import { clock, ct, tt, type Match, type Round } from './model'
import { Mic, Play, Volume2 } from 'lucide-react'

type Speech = { p: number; start: number; end: number; buffer: AudioBuffer }
async function decode(round: Round, p: number, signal: AbortSignal) {
  const blocks: Speech[] = []
  let error = false
  const decoder = new AudioDecoder({
    error: () => {
      error = true
    },
    output: (frame) => {
      try {
        if (signal.aborted) return
        const timestamp = frame.timestamp / 1e6
        const last = blocks.at(-1)
        const start = last && timestamp < last.end + 0.04 ? last.end : timestamp
        if (start >= round.Duration) return
        const count = frame.numberOfFrames
        const buf = new AudioBuffer({ length: count, sampleRate: frame.sampleRate, numberOfChannels: 1 })
        frame.copyTo(buf.getChannelData(0), { format: 'f32-planar', planeIndex: 0 })
        blocks.push({ p, start, end: start + buf.duration, buffer: buf })
      } finally {
        frame.close()
      }
    },
  })
  try {
    decoder.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1 })
    for (const packet of round.Voice ?? []) {
      if (packet.P !== p) continue
      signal.throwIfAborted()
      const data = Uint8Array.from(atob(packet.Data), (c) => c.charCodeAt(0))
      decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(packet.T * 1e6), data }))
      if (decoder.decodeQueueSize > 100) await decoder.flush()
    }
    await decoder.flush()
    if (error) throw Error()
  } finally {
    if (decoder.state !== 'closed') decoder.close()
  }
  // Combine consecutive frames so seeking schedules one source per continuous utterance.
  const calls: Speech[] = []
  for (let i = 0; i < blocks.length;) {
    const first = blocks[i]
    let j = i + 1,
      length = first.buffer.length
    while (j < blocks.length && blocks[j].start === blocks[j - 1].end) {
      length += blocks[j++].buffer.length
    }
    const buffer = new AudioBuffer({ length, numberOfChannels: 1, sampleRate: first.buffer.sampleRate })
    let at = 0
    for (; i < j; i++) {
      const channel = blocks[i].buffer.getChannelData(0)
      buffer.copyToChannel(channel, 0, at)
      at += channel.length
    }
    calls.push({ p, start: first.start, end: first.start + buffer.duration, buffer })
  }
  return calls
}
export function Embedded({
  game,
  round,
  time,
  playing,
  speed,
  open,
  go,
  enabled,
  enable,
  review,
  available,
  onSpeaking,
}: {
  onSpeaking: (v: string) => void
  available: Round[]
  review: (calls: { round: Round; time: number; until: number; note: string }[]) => void
  game: Match
  round: Round
  time: number
  playing: boolean
  speed: number
  open: boolean
  go: (r: Round, s: number) => void
  enabled: boolean
  enable: (b: boolean) => void
}) {
  const ctx = useRef<AudioContext | null>(null)
  const [mix, setMix] = useState<{ round: Round; calls: Speech[]; failed: boolean }>()
  const [include, select] = useState<string[] | null>(null)
  const [volume, setVolume] = useState(0.85)
  const [problem, warn] = useState('')
  const source = useRef<{ nodes: AudioBufferSourceNode[]; demo: number; start: number } | null>(null)
  const rounds = useMemo(() => available.filter((r) => r.Voice?.length), [available])
  const queue = useMemo(
    () =>
      rounds.flatMap((r) => {
        const groups: { round: Round; time: number; until: number; names: Set<string> }[] = []
        for (const v of r.Voice ?? []) {
          if (include && !include.includes(r.IDs?.[v.P] ?? r.Players[v.P])) continue
          const last = groups.at(-1)
          if (last && v.T < last.until + 1.5) {
            last.names.add(r.Players[v.P])
            last.until = Math.min(r.Duration, v.T + 0.1)
          } else if (v.T < r.Duration)
            groups.push({
              round: r,
              time: v.T,
              until: Math.min(r.Duration, v.T + 0.1),
              names: new Set([r.Players[v.P]]),
            })
        }
        return groups.map(({ names, ...rest }) => ({
          ...rest,
          note: 'Comms · ' + [...names].join(', ').slice(0, 470),
        }))
      }),
    [rounds, include],
  )
  const speakers = useMemo(() => Array.from(new Set(round.Voice?.map((v) => v.P))), [round])
  const key = (i: number) => round.IDs?.[i] ?? round.Players[i]
  function stop() {
    source.current?.nodes.forEach((n) => n.stop())
    source.current = null
  }
  useEffect(
    () => () => {
      stop()
      void ctx.current?.close()
      ctx.current = null
    },
    [],
  )
  useEffect(() => {
    if (!enabled || !speakers.length) {
      setMix(undefined)
      return
    }
    const ctl = new AbortController()
    void Promise.allSettled(speakers.map((p) => decode(round, p, ctl.signal))).then((results) => {
      if (ctl.signal.aborted) return
      const calls = results
        .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
        .sort((a, b) => a.start - b.start)
      setMix({ round, calls, failed: results.some((r) => r.status === 'rejected') })
    })
    return () => ctl.abort()
  }, [round, enabled, speakers])
  useEffect(() => stop, [playing, enabled, speed, round, mix, include, volume])
  useEffect(() => {
    const context = ctx.current
    if (!context || !playing || !enabled || mix?.round !== round) return
    const now = context.currentTime
    const previous = source.current
    if (previous && Math.abs(previous.demo + (now - previous.start) * speed - time) < 0.09) return
    stop()
    const gain = context.createGain()
    gain.gain.value = volume
    gain.connect(context.destination)
    const nodes: AudioBufferSourceNode[] = []
    for (const call of mix.calls) {
      if (call.end <= time || (include && !include.includes(key(call.p)))) continue
      const node = context.createBufferSource()
      node.buffer = call.buffer
      node.playbackRate.value = speed
      node.connect(gain)
      node.start(now + Math.max(0, call.start - time) / speed, Math.max(0, time - call.start))
      nodes.push(node)
    }
    source.current = { nodes, start: now, demo: time }
  })
  const active =
    enabled && playing && volume && mix?.round === round
      ? mix.calls
          .filter((c) => c.start <= time && c.end + 0.08 >= time && (!include || include.includes(key(c.p))))
          .map((c) => c.p)
          .join(',')
      : ''
  useEffect(() => onSpeaking(active), [active, onSpeaking])
  if (!open) return null
  const first = rounds.find((r) => r.Start > round.Start) ?? rounds[0]
  const calls = mix?.round === round ? mix.calls.filter((c) => !include || include.includes(key(c.p))) : []
  const supported = typeof AudioDecoder !== 'undefined'
  return (
    <section className="embedded">
      <div className="ob-voice__row">
        <Mic size={16} />
        <strong>In-game voice</strong>
        {(!!rounds.length || enabled) && (
          <button
            className="ob-voice__accent"
            disabled={!supported}
            aria-pressed={enabled}
            onClick={async () => {
              if (enabled) {
                enable(false)
                return
              }
              try {
                ctx.current ??= new AudioContext()
                await ctx.current.resume()
                warn('')
                enable(true)
              } catch {
                warn('Allow audio in this browser and try again.')
              }
            }}
          >
            {enabled ? 'Turn off' : 'Enable voice'}
          </button>
        )}
      </div>
      {!rounds.length ? (
        <p>
          {game.Rounds.some((r) => r.Voice?.length)
            ? 'No voice in the filtered rounds. Clear filters to see other calls.'
            : game.VoiceSkipped
              ? 'Voice packets were found but could not be matched or unpacked.'
              : 'No in-game voice found in the playable rounds.'}{' '}
          You can attach a recording below.
        </p>
      ) : (
        <>
          <p>
            {rounds.length} of {available.length} available rounds contain voice.{' '}
            {speakers.length === 1
              ? 'One speaker this round.'
              : speakers.length
                ? speakers.length + ' speakers this round.'
                : 'No calls this round.'}
          </p>
          {!supported && <p role="alert">Use a current Chrome or Edge browser for Opus playback.</p>}
          {!!game.VoiceSkipped && <p>Some voice packets were skipped.</p>}
          {enabled && (
            <>
              <div className="ob-voice__row">
                <Volume2 size={16} />
                <input
                  aria-label="In-game voice volume"
                  type="range"
                  min="0"
                  max="1"
                  step=".01"
                  value={volume}
                  onChange={(e) => setVolume(+e.target.value)}
                />
                <small>{Math.round(volume * 100)}%</small>
              </div>
              {!!speakers.length && (
                <>
                  <div className="speaker-grid">
                    {[0, 1].map((side) => (
                      <div key={side}>
                        <button
                          disabled={!speakers.some((p) => Number(p >= round.CT) === side)}
                          style={{ color: side ? tt : ct }}
                          onClick={() =>
                            select(
                              round.Players.flatMap((_, i) =>
                                Number(i >= round.CT) === side ? [key(i)] : [],
                              ),
                            )
                          }
                        >
                          {round.Teams[side]} only
                        </button>
                        {speakers
                          .filter((i) => Number(i >= round.CT) === side)
                          .map((p) => (
                            <label key={p}>
                              <input
                                type="checkbox"
                                checked={!include || include.includes(key(p))}
                                onChange={(e) =>
                                  select(
                                    e.target.checked
                                      ? [...(include ?? []), key(p)]
                                      : (include ?? round.Players.map((_, i) => key(i))).filter(
                                          (k) => k !== key(p),
                                        ),
                                  )
                                }
                              />
                              {round.Players[p]}
                            </label>
                          ))}
                      </div>
                    ))}
                  </div>
                  {mix?.round !== round ? (
                    <p role="status">Preparing this round…</p>
                  ) : mix.failed ? (
                    <p role="alert">Some audio could not be decoded. Try Chrome or Edge.</p>
                  ) : !calls.length ? (
                    <p>No calls for this selection.</p>
                  ) : null}
                  {calls.length > 0 && (
                    <div className="calls">
                      {calls.map((call, i) => (
                        <button type="button" key={i} onClick={() => go(round, call.start)}>
                          <Play size={11} />
                          {clock(call.start)} · {round.Players[call.p]}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
              {include && <button onClick={() => select(null)}>All speakers</button>}
              <button disabled={!queue.length} onClick={() => review(queue)}>
                Review conversations · {queue.length}
              </button>
            </>
          )}
          {first !== round && (
            <button onClick={() => go(first, first.Voice![0].T)}>
              Next round with voice · R{game.Rounds.indexOf(first) + 1}
            </button>
          )}
          {problem && <p role="alert">{problem}</p>}
        </>
      )}
    </section>
  )
}
