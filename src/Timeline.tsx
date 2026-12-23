import { hosted } from './browser'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  Command,
  EyeOff,
  Presentation,
  Scissors,
  Keyboard,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Maximize2,
  MessageSquare,
  Pause,
  Play,
  Repeat,
  Rewind,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Skull,
  Bomb,
  ShieldCheck,
  Layers3,
  Link2,
  ListVideo,
  X,
} from 'lucide-react'
import {
  read,
  save,
  clock,
  clamp,
  ct,
  tt,
  killDetails,
  speeds,
  type Pin,
  type Match,
  type Moment,
} from './model'
import { utilityIcon } from './Radar'
export type Clip = { game: Match; n: number }
export function Timeline({
  copyLink,
  blind,
  toggleBlind,
  embedded,
  clips,
  index,
  time,
  playing,
  playKey,
  speed,
  loop,
  change,
  seek,
  toggle,
  rate,
  repeat,
  show,
  pins,
  openPin,
  inspect,
  filtered,
  multi,
  hit,
  otherHits,
  until,
  solo,
  showEveryone,
  exitReview,
  present,
  presentMode,
  draft,
  mark,
  preview,
}: {
  copyLink: (index: number) => void
  embedded: boolean
  blind: boolean
  toggleBlind: () => void
  draft?: { start: number; end?: number }
  present: boolean
  presentMode: () => void
  mark: (edge: 'start' | 'end' | 'clear') => void
  preview: () => void
  hit?: number
  otherHits: { index: number; time: number }[]
  until?: number
  solo: string
  showEveryone: () => void
  exitReview?: () => void
  clips: Clip[]
  index: number
  time: number
  playing: boolean
  playKey: string
  speed: number
  loop: boolean
  change: (i: number) => void
  seek: (s: number) => void
  toggle: () => void
  rate: (n: number) => void
  repeat: () => void
  show: (s: string) => void
  pins: Pin[]
  openPin: (p: Pin) => void
  inspect: (e: Moment) => void
  filtered: boolean
  multi: number
}) {
  const { game, n } = clips[index],
    r = game.Rounds[n],
    total = r.Duration,
    pos = (s: number) => clamp(s / total, 1) * 100 + '%'
  const [hover, hoverAt] = useState<number>()
  const strip = useRef<HTMLDivElement>(null)
  const speech = useMemo(() => {
    const calls: { start: number; end: number }[] = []
    for (const v of r.Voice ?? []) {
      const last = calls.at(-1)
      if (last && v.T - last.end < 0.2) last.end = v.T + 0.04
      else calls.push({ start: v.T, end: v.T + 0.04 })
    }
    return calls
  }, [r])
  const [width, resize] = useState(innerWidth - 54)
  const [group, expand] = useState<Moment[]>([])
  const pop = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = strip.current!
    function position() {
      const now = el.querySelector<HTMLElement>('.now')
      if (!now) return
      if (now.offsetLeft < el.scrollLeft || now.offsetLeft + now.offsetWidth > el.scrollLeft + el.clientWidth)
        el.scrollLeft = now.offsetLeft - el.clientWidth / 2 + now.offsetWidth / 2
      resize(el.closest('footer')!.querySelector('.track')!.clientWidth)
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(el)
    expand([])
    hoverAt(undefined)
    return () => observer.disconnect()
  }, [r, index, clips])
  useEffect(() => {
    if (!group.length) return
    const dismiss = (e: PointerEvent) => {
      if (!pop.current?.contains(e.target as Node)) expand([])
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand([])
    }
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', esc)
    }
  }, [group])
  const groups = useMemo(() => {
    const arr: Moment[][] = []
    for (const event of r.Events) {
      const prev = arr.at(-1)
      if (prev && ((event.Time - prev[0].Time) * width) / total < 24) prev.push(event)
      else arr.push([event])
    }
    return arr
  }, [r, width])
  const eventLabel = (e: Moment) =>
    [
      clock(e.Time),
      e.Player,
      e.Weapon || e.Kind,
      e.Victim,
      ...killDetails(e),
      e.Assister && 'Assisted by ' + e.Assister,
    ]
      .filter(Boolean)
      .join(' · ')
  const jump = (e: Moment) => {
    expand([])
    if (e.Kind === 'Utility') inspect(e)
    else seek(e.Time + 0.14)
  }
  const [height, setHeight] = useState(() => read<number>('timelineHeight', 0))
  const drag = useRef(0)
  const [naturalHeight, measure] = useState(156)
  const footer = useRef<HTMLElement>(null)
  useEffect(() => {
    if (height || !footer.current) return
    const node = footer.current
    const observer = new ResizeObserver(() => measure(node.offsetHeight))
    observer.observe(node)
    return () => observer.disconnect()
  }, [height])
  function resizeTimeline(next: number) {
    const value = next === 0 ? 0 : Math.round(clamp(next, 240, 112))
    setHeight(value)
    save('timelineHeight', value)
  }
  const step = total > 110 ? 15 : total > 55 ? 10 : 5
  return (
    <footer
      ref={footer}
      className={'timeline' + (height ? ' sized' : '')}
      style={height ? { height } : undefined}
    >
      <div
        role="separator"
        aria-label="Timeline height"
        aria-orientation="horizontal"
        tabIndex={0}
        aria-valuemin={112}
        aria-valuemax={240}
        aria-valuenow={height || naturalHeight}
        className="timeline-grip"
        title="Drag to resize timeline · Double-click to reset"
        onDoubleClick={() => resizeTimeline(0)}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          const el = e.currentTarget
          drag.current = el.parentElement!.offsetHeight + e.clientY
          el.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            resizeTimeline(Math.max(1, drag.current - e.clientY))
        }}
        onKeyDown={(e) => {
          if (!['ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter'].includes(e.key)) return
          e.preventDefault()
          e.stopPropagation()
          resizeTimeline(
            e.key === 'Home'
              ? 112
              : e.key === 'End'
                ? 240
                : e.key === 'Enter'
                  ? 0
                  : e.currentTarget.parentElement!.offsetHeight + (e.key === 'ArrowUp' ? 8 : -8),
          )
        }}
      />
      <div className="rounds">
        {solo && (
          <button
            className="textBtn accent soloReset"
            title={'Show all players · ' + solo}
            onClick={showEveryone}
          >
            <span>{solo}</span>
            <X size={14} />
          </button>
        )}
        {otherHits.map(
          (h) =>
            (!blind || h.time <= time) && (
              <button
                key={h.index}
                className="other-hit"
                title={'Review matching moment · ' + clock(h.time)}
                style={{ left: pos(h.time) }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => change(h.index)}
              />
            ),
        )}
        {hit !== undefined && (
          <button
            className="textBtn accent"
            title="Exit review and show all filtered rounds"
            onClick={exitReview}
          >
            Review {index + 1}/{clips.length}
            <X size={14} />
          </button>
        )}
        <button className={'textBtn ' + (filtered ? 'accent' : '')} onClick={() => show('Round filters')}>
          <SlidersHorizontal size={16} />
          Filters
        </button>
        <button className="arr" title="Previous round" disabled={!index} onClick={() => change(index - 1)}>
          <ChevronLeft size={17} />
        </button>
        <div
          ref={strip}
          className="strip"
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
          }}
        >
          {clips.map(({ game: g, n: j }, k) => {
            const round = g.Rounds[j]
            return (
              <button
                key={g.id + '/' + j + '/' + k}
                aria-current={index === k ? 'step' : undefined}
                className={
                  (index === k ? 'now ' : '') +
                  (j === 12 || (j >= 24 && j % 3 === 0) || (k && clips[k - 1].game !== g) ? 'half' : '')
                }
                onClick={() => change(k)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  copyLink(k)
                }}
                style={{ '--winner': blind ? 'transparent' : round.Winner ? tt : ct } as React.CSSProperties}
                title={
                  round.Teams.join(' vs ') +
                  ' · R' +
                  (j + 1) +
                  (j === 12 ? ' · Second half' : j >= 24 ? ' · OT ' + (1 + Math.floor((j - 24) / 6)) : '') +
                  (blind || round.Winner < 0 ? '' : ' · ' + round.Teams[round.Winner] + ' won') +
                  ' · Right-click to copy replay link'
                }
              >
                {j + 1}
              </button>
            )
          })}
        </div>
        <button
          className="arr"
          title="Next round"
          disabled={index >= clips.length - 1}
          onClick={() => change(index + 1)}
        >
          <ChevronRight size={17} />
        </button>
        <button className="textBtn" onClick={() => show('Playlists')} title="Save moments and review queues">
          <ListVideo size={16} /> Playlists
        </button>
        {!hosted && (
          <button className={'textBtn ' + (multi ? 'accent' : '')} onClick={() => show('Multi-view')}>
            <Layers3 size={16} />
            {multi ? 'Multi · ' + multi : 'Multi-view'}
          </button>
        )}
      </div>
      <div
        className="track"
        tabIndex={0}
        role="slider"
        aria-label="Round timeline"
        aria-valuenow={Math.floor(time)}
        aria-valuemin={0}
        aria-valuemax={Math.ceil(total)}
        aria-valuetext={clock(time)}
        onKeyDown={(e) => {
          if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault()
            seek(e.key === 'Home' ? 0 : total)
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          const b = e.currentTarget.getBoundingClientRect()
          seek(((e.clientX - b.x) / b.width) * total)
        }}
        onPointerLeave={() => hoverAt(undefined)}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect()
          const target = clamp(((e.clientX - b.x) / b.width) * total, total)
          hoverAt(target)
          if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(target)
        }}
      >
        {hover !== undefined && !group.length && (
          <div className="hover-clock" style={{ left: 'clamp(36px,' + pos(hover) + ',100% - 36px)' }}>
            {clock(hover)}.{Math.floor(hover * 10) % 10}
          </div>
        )}
        <div className="ticks" />
        {embedded &&
          !blind &&
          speech.map((v, i) => (
            <div
              key={i}
              className="speech-band"
              style={{ left: pos(v.start), width: pos(Math.min(total, v.end) - v.start) }}
            />
          ))}
        {Array.from({ length: Math.ceil(total / step) }, (_, i) => i * step)
          .filter((t) => t < total - step * 0.58)
          .map((t) => (
            <small key={t} style={{ left: pos(t) }}>
              {clock(t)}
            </small>
          ))}
        <small className="end">{clock(total)}</small>
        <div className="progress">
          <div style={{ width: pos(time) }} />
        </div>
        {hit !== undefined && until !== undefined && until > hit && (
          <span className="reviewRange" style={{ left: pos(hit), width: pos(until - hit) }} />
        )}
        {hit !== undefined && (
          <button
            className="reviewHit"
            style={{ left: pos(hit) }}
            title={'Jump to result · ' + clock(hit)}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => seek(hit)}
          />
        )}
        {draft && (
          <div
            className="trim-band"
            style={{ left: pos(draft.start), width: pos(Math.max(0, (draft.end ?? time) - draft.start)) }}
          />
        )}
        {groups.map((groupEvents, i) => {
          const events = blind ? groupEvents.filter((evt) => evt.Time <= time) : groupEvents
          if (!events.length) return null
          const e = events.find((e) => e.Kind !== 'Utility') || events[0]
          const util = e.Kind === 'Utility',
            Icon = util
              ? utilityIcon(e.Weapon)
              : e.Kind === 'Kill'
                ? Skull
                : e.Kind === 'Plant'
                  ? Bomb
                  : ShieldCheck
          return (
            <button
              className={'event ' + (util ? 'minor' : 'major')}
              style={{
                left: pos(events[0].Time),
                color: util
                  ? ''
                  : e.Kind === 'Kill'
                    ? r.Players.indexOf(e.Player) < r.CT
                      ? ct
                      : tt
                    : '#f3786f',
              }}
              title={events.map(eventLabel).join('\n')}
              aria-label={
                events.length > 1 ? events.length + ' events at ' + clock(events[0].Time) : eventLabel(e)
              }
              key={i}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => (events.length > 1 ? (playing && toggle(), expand(events)) : jump(e))}
            >
              <Icon size={util ? 13 : 15} />
              {events.length > 1 && <sup>{events.length}</sup>}
            </button>
          )
        })}
        {pins
          .filter((p) => !blind || p.time <= time)
          .map((p) => (
            <button
              key={p.id}
              style={{ left: pos(p.time) }}
              title={p.text}
              className="event note"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => openPin(p)}
            >
              <MessageSquare size={14} />
            </button>
          ))}
        <div className="playhead" style={{ left: pos(time) }} />
      </div>
      {group.length > 0 && (
        <div
          className="momentList"
          ref={pop}
          style={{ left: clamp((group[0].Time / total) * width - 120, width - 266, 12) }}
        >
          {group.map((e, i) => (
            <button key={i} onClick={() => jump(e)}>
              <small>{clock(e.Time)}</small>
              <b style={{ color: r.Players.indexOf(e.Player) < r.CT ? ct : tt }}>{e.Player}</b>
              {e.Weapon || e.Kind} {e.Victim}
            </button>
          ))}
        </div>
      )}
      <div className="transport">
        <div className="elapsed">
          <b>{clock(time)}</b> / {clock(total)}
          <span />
          <button
            title={hit === undefined ? 'Loop round' : 'Loop clip'}
            aria-pressed={loop}
            onClick={repeat}
            className={'icon ' + (loop ? 'accent' : '')}
          >
            <Repeat size={17} />
          </button>
          <div className="clip-tools">
            <button title="Mark clip start ([)" onClick={() => mark('start')}>
              <Scissors size={14} />
              {draft ? clock(draft.start) : 'Clip'}
            </button>
            {draft && (
              <>
                <button title="Mark clip end (])" disabled={time <= draft.start} onClick={() => mark('end')}>
                  {draft.end === undefined ? 'Set end' : clock(draft.end)}
                </button>
                {draft.end !== undefined && (
                  <>
                    <button title="Preview selection" onClick={preview}>
                      <Play size={13} />
                    </button>
                    <button title="Save selection to playlist" onClick={() => show('Playlists')}>
                      <ListVideo size={15} /> Save
                    </button>
                  </>
                )}
                <button title="Clear selection" onClick={() => mark('clear')}>
                  <X size={14} />
                </button>
              </>
            )}
          </div>
        </div>
        <div className="buttons">
          <button className="icon" title="Previous round" disabled={!index} onClick={() => change(index - 1)}>
            <SkipBack fill="currentColor" />
          </button>
          <button className="icon" title="Back 5s (←)" onClick={() => seek(time - 5)}>
            <Rewind fill="currentColor" />
          </button>
          <button className="play" title={(playing ? 'Pause' : 'Play') + (playKey ? ' (' + playKey + ')' : '')} onClick={toggle}>
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
          <button className="icon" title="Forward 5s (→)" onClick={() => seek(time + 5)}>
            <FastForward fill="currentColor" />
          </button>
          <button
            className="icon"
            title="Next round"
            disabled={index >= clips.length - 1}
            onClick={() => change(index + 1)}
          >
            <SkipForward fill="currentColor" />
          </button>
          <label className="rate">
            {speed}× <ChevronDown size={13} />
            <select aria-label="Playback speed" value={speed} onChange={(e) => rate(+e.target.value)}>
              {speeds.map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="extras">
          <button
            className="icon"
            title={hosted ? 'Copy team link to this moment' : 'Copy local link to this moment'}
            onClick={() => copyLink(index)}
          >
            <Link2 size={17} />
          </button>
          {blind && (
            <button className="icon accent" title="Reveal timeline spoilers" onClick={toggleBlind}>
              <EyeOff size={17} />
            </button>
          )}
          <button className="icon" title="Quick jump (Ctrl + K)" onClick={() => show('Quick jump')}>
            <Command size={17} />
          </button>
          <button
            className={'icon ' + (present ? 'accent' : '')}
            title={present ? 'Exit presentation (F)' : 'Presentation mode (F)'}
            aria-pressed={present}
            onClick={presentMode}
          >
            <Presentation size={18} />
          </button>
          <button className="icon" title="Keyboard shortcuts (?)" onClick={() => show('Keyboard shortcuts')}>
            <Keyboard size={18} />
          </button>
          {!hosted && (
            <button
              className={'textBtn ' + (embedded ? 'accent' : '')}
              title={
                embedded ? 'In-game voice enabled' : speech.length ? 'In-game voice available' : 'Voice comms'
              }
              onClick={() => show('Voice comms')}
            >
              <AudioLines size={17} />
              Voice comms
              {!!speech.length && <i className="voice-dot" aria-hidden="true" />}
            </button>
          )}
          <button
            className="icon"
            title="Fullscreen"
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            }
          >
            <Maximize2 size={17} />
          </button>
        </div>
      </div>
    </footer>
  )
}
