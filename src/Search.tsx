import { useId, useMemo, useRef, useState } from 'react'
import { ArrowRight, Layers, ListVideo, Route, Search as SearchIcon, X } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { clock, mapName } from './model'
import {
  findRounds,
  parseSearch,
  searchNames,
  similarRounds,
  parseSequence,
  findSequences,
  type Sequence,
} from './searchEngine'
import SequenceBuilder from './Sequence'
import { callouts, lookupPlace } from './callouts'
import type { Clip } from './searchEngine'
import './search.css'

type Props = {
  clips: Clip[]
  current: number
  time: number
  onJump: (index: number, time: number) => void
  onQueue: (items: { index: number; time: number; until?: number }[]) => void
  onOverlay: (indexes: number[]) => void
}

const examples = [
  'CT full buy vs eco',
  'T smoke and plant B before 0:45',
  'Entry kill with AWP before 20s',
  '1v2 clutch',
  'Flash then death',
  '2 kills 5s apart',
]
const pageSize = 50

export default function Search({ clips, current, time, onJump, onQueue, onOverlay }: Props) {
  const [mode, setMode] = useState<'search' | 'similar' | 'sequence'>('search')
  const [sequence, setSequence] = useState<Sequence>({ steps: [] })
  const [text, setText] = useState('')
  const [length, setLength] = useState(20)
  const [anchor, setAnchor] = useState<number | null>(null)
  const [limit, setLimit] = useState(pageSize)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const id = useId()
  const source = clips[current]
  const reference = source?.game.Rounds[source.n]
  const start = anchor ?? 0
  const end = Math.min(start + length, reference?.Duration ?? start)
  const names = useMemo(() => searchNames(clips), [clips])
  const locations = useMemo(
    () =>
      callouts(
        source.game.Map,
        clips.map((c) => c.game.Rounds[c.n]),
      ),
    [clips, source.game.Map],
  )
  const places = useMemo(() => locations.map((l) => l.name), [locations])
  const query = useMemo(
    () =>
      /\s+then\b|->|→/i.test(text) || lookupPlace(text, places)
        ? parseSequence(text, names, places)
        : parseSearch(text, names),
    [text, names, places],
  )
  const found = useMemo(
    () =>
      query.issue
        ? []
        : 'sequence' in query
          ? findSequences(clips, query.sequence)
          : findRounds(clips, query),
    [clips, query],
  )
  const ordered = useMemo(
    () => (mode === 'sequence' ? findSequences(clips, sequence) : []),
    [mode, clips, sequence],
  )
  const similar = useMemo(
    () => (mode === 'similar' ? similarRounds(clips, current, start, length) : []),
    [clips, current, start, length, mode],
  )
  const results = mode === 'similar' ? similar : mode === 'sequence' ? ordered : found
  const moments = results.flatMap(({ index, time, moments }) =>
    (moments?.length ? moments : [time]).map((t) => ({ index, time: t })),
  )
  const active =
    mode === 'search' ? !query.issue && !!text.trim() : mode === 'sequence' ? sequence.steps.length > 0 : true
  const overlay = results.flatMap(({ index }) =>
    index !== current && clips[index].game.Map === source?.game.Map ? [index] : [],
  )
  const dynamicExample = names.players.find((name) => !name.includes('"'))
  const queries = dynamicExample ? [...examples, `player:"${dynamicExample}" 2 kills`] : [...examples]
  for (const [key, label] of [
    ['ThroughSmoke', 'Kills through smoke'],
    ['Wallbang', 'Wallbangs'],
    ['NoScope', 'No-scopes'],
    ['AssistedFlash', 'Flash assists'],
    ['AttackerBlind', 'Blind kills'],
  ] as const) {
    if (clips.some((c) => c.game.Rounds[c.n].Events.some((e) => e[key]))) queries.push(label)
  }
  if (places.includes('Mid') && places.includes('Connector')) queries.push('Mid then Connector')
  const selectMode = (next: typeof mode) => {
    setMode(next)
    setLimit(pageSize)
  }
  const changeText = (next: string) => {
    setText(next)
    setLimit(pageSize)
  }
  const handleResultKeys = (event: KeyboardEvent<HTMLOListElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
    const selected = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (selected < 0) return
    event.preventDefault()
    if (event.key === 'Home') buttons[0]?.focus()
    else if (event.key === 'End') buttons.at(-1)?.focus()
    else if (event.key === 'ArrowUp' && selected === 0 && mode === 'search') input.current?.focus()
    else buttons[selected + (event.key === 'ArrowDown' ? 1 : -1)]?.focus()
  }

  return (
    <div className="round-search">
      <div className="round-search-controls">
        <div className="round-search-modes" role="group" aria-label="Round search mode">
          <button type="button" aria-pressed={mode === 'search'} onClick={() => selectMode('search')}>
            <SearchIcon size={15} aria-hidden="true" /> Plain language
          </button>
          <button type="button" aria-pressed={mode === 'similar'} onClick={() => selectMode('similar')}>
            <Layers size={15} aria-hidden="true" /> Similar rounds
          </button>
          <button type="button" aria-pressed={mode === 'sequence'} onClick={() => selectMode('sequence')}>
            <Route size={15} /> Sequence
          </button>
        </div>
        <small>
          {clips.length} filtered {clips.length === 1 ? 'round' : 'rounds'}
        </small>
      </div>

      {mode === 'search' ? (
        <>
          <form
            className="round-search-input"
            onSubmit={(event) => {
              event.preventDefault()
              if (found[0]) onJump(found[0].index, found[0].time)
            }}
          >
            <SearchIcon size={17} aria-hidden="true" />
            <input
              ref={input}
              autoFocus
              aria-label="Search filtered rounds"
              aria-describedby={`${id}-examples`}
              aria-invalid={Boolean(query.issue)}
              type="text"
              maxLength={400}
              value={text}
              placeholder="Search by player, buy, event, or time"
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => changeText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && found.length) {
                  event.preventDefault()
                  list.current?.querySelector('button')?.focus()
                }
              }}
            />
            {text && (
              <button
                type="button"
                title="Clear search"
                aria-label="Clear search"
                onClick={() => {
                  changeText('')
                  input.current?.focus()
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </form>
          <div className="round-search-examples" id={`${id}-examples`}>
            <small>Try</small>
            {queries.map((example) => (
              <button
                type="button"
                key={example}
                onClick={() => {
                  changeText(example)
                  input.current?.focus()
                }}
              >
                {example}
              </button>
            ))}
          </div>
          {query.criteria.length > 0 && (
            <div className="round-search-criteria" aria-label="Parsed criteria">
              <small>{'sequence' in query ? 'Same player, in order' : 'Match all'}</small>
              {query.criteria.map((criterion, index) => (
                <span key={index}>{criterion}</span>
              ))}
            </div>
          )}
          {query.issue && (
            <p className="round-search-issue" role="status">
              {query.issue}
            </p>
          )}
        </>
      ) : mode === 'sequence' ? (
        <SequenceBuilder
          locations={locations}
          map={source.game.Map}
          players={names.players}
          value={sequence}
          onChange={(s) => {
            setSequence(s)
            setLimit(pageSize)
          }}
        />
      ) : (
        <>
          <div className="round-search-window">
            <label>
              Start
              <select
                value={anchor === null ? 'opening' : 'playhead'}
                onChange={(event) => {
                  setAnchor(event.target.value === 'opening' ? null : time)
                  setLimit(pageSize)
                }}
              >
                <option value="opening">Round start</option>
                <option value="playhead">Playhead</option>
              </select>
            </label>
            <label>
              Window
              <select
                value={length}
                onChange={(event) => {
                  setLength(Number(event.target.value))
                  setLimit(pageSize)
                }}
              >
                {[10, 20, 30, 45, 60].map((seconds) => (
                  <option key={seconds} value={seconds}>
                    {seconds} seconds
                  </option>
                ))}
              </select>
            </label>
            {source && end > start && (
              <small>
                {mapName(source.game.Map)} · Round {source.n + 1} · {clock(start)}–{clock(end)}
              </small>
            )}
          </div>
          <p>
            Compares buys and starting weapons, player paths, and utility over the same elapsed window on this
            map.
          </p>
        </>
      )}

      {active && (
        <div className="round-search-resultbar">
          <b role="status">
            {results.length} {results.length === 1 ? 'result' : 'results'}
          </b>
          <div className="round-search-actions">
            {moments.length > results.length && (
              <button
                type="button"
                onClick={() => onQueue(moments)}
                title="Review each matching timestamp, including multiple hits in one round"
              >
                Review {moments.length} moments
              </button>
            )}
            <button
              type="button"
              disabled={!results.length}
              onClick={() => onQueue(results.map(({ index, time, until }) => ({ index, time, until })))}
            >
              <ListVideo size={15} aria-hidden="true" /> Review all
            </button>
            <button
              type="button"
              disabled={!overlay.length}
              title="Overlay results on the current map"
              onClick={() => onOverlay(overlay)}
            >
              <Layers size={15} aria-hidden="true" /> Overlay {overlay.length ? overlay.length : 'results'}
            </button>
          </div>
        </div>
      )}
      {results.length > 0 ? (
        <ol
          className="round-search-results"
          ref={list}
          onKeyDown={handleResultKeys}
          aria-label="Round results"
        >
          {results.slice(0, limit).map(({ index, time, reason, score }) => {
            const { game, n } = clips[index]
            const round = game.Rounds[n]
            return (
              <li key={index}>
                <button type="button" onClick={() => onJump(index, time)}>
                  <span className="round-search-result">
                    <span className="round-search-result-title">
                      <strong>
                        {mapName(game.Map)} · Round {n + 1}
                      </strong>
                      <span className="round-search-match" title={game.id}>
                        {round.Teams.join(' vs ')} · {game.id === 'example' ? 'Example' : game.id.slice(0, 9)}
                      </span>
                    </span>
                    <small>{reason}</small>
                  </span>
                  {score !== undefined && (
                    <span className="round-search-score">{Math.round(score * 100)}%</span>
                  )}
                  <span className="round-search-time">{clock(time)}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </li>
            )
          })}
          {results.length > limit && (
            <li className="round-search-more">
              <button type="button" onClick={() => setLimit(limit + pageSize)}>
                Show {Math.min(pageSize, results.length - limit)} more
              </button>
            </li>
          )}
        </ol>
      ) : mode === 'similar' ? (
        <p className="round-search-empty">
          {!reference || end <= start
            ? 'Choose a round and a window before it ends.'
            : 'No other filtered rounds on this map cover the window.'}
        </p>
      ) : active ? (
        <p className="round-search-empty">No filtered rounds match all criteria.</p>
      ) : null}
    </div>
  )
}
