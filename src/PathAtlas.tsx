import { useMemo, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { movement } from './Radar'
import { clock, ct, tt, mapName, type Match, type Vec, type Round } from './model'
import maps from './maps.json'
import './paths.css'

const keyFor = (r: Round, i: number) => (r.IDs?.[i] && r.IDs[i] !== '0' ? r.IDs[i] : r.Players[i])
const palettes = [
  ['#67b9ff', '#88e1ff', '#5f90ff', '#71e6d3', '#abaaff'],
  ['#ffb254', '#ff8766', '#ffe688', '#ffc994', '#ff9eae'],
]
type Props = { game: Match; current: number; onOpen: (n: number, slot: number, lower: boolean) => void }
export default function PathAtlas({ game, current, onOpen }: Props) {
  const [side, setSide] = useState('')
  const [selected, select] = useState<string[]>([])
  const [hover, highlight] = useState('')
  const [until, limit] = useState(0)
  const [lower, floor] = useState(false)
  const [large, enlarge] = useState(false)
  const players = useMemo(() => {
    const names = new Map<string, string>()
    for (const r of game.Rounds) r.Players.forEach((name, i) => names.set(keyFor(r, i), name))
    return [...names]
  }, [game])
  const rounds = useMemo(() => {
    const meta = maps[game.Map as keyof typeof maps]
    if (!meta) return []
    const project = ([x, y]: Vec): Vec => [(x - meta.pos_x) / meta.scale, (meta.pos_y - y) / meta.scale]
    return game.Rounds.map((r, n) => {
      const end = until || r.Duration
      const paths = r.Players.flatMap((name, i) => {
        const key = keyFor(r, i),
          team = i < r.CT ? 0 : 1
        const first = r.Frames.find((f) => f.Time <= end && f.P[i]?.HP)?.P[i]
        const last = r.Frames.findLast((f) => f.Time <= end && f.P[i]?.HP)?.P[i]
        if (!first || !last) return []
        const index = players.findIndex(([id]) => id === key)
        return [
          {
            key,
            slot: i,
            team,
            name,
            color: palettes[team][index % 5],
            d: movement(r, i, project, end),
            start: project([first.X, first.Y]),
            finish: project([last.X, last.Y]),
          },
        ]
      })
      return { r, n, paths }
    })
  }, [game, until, players])
  const shown = rounds
    .map(({ paths, ...rest }) => ({
      ...rest,
      paths: paths.filter(
        (p) => (!selected.length || selected.includes(p.key)) && (!side || side === (p.team ? 'T' : 'CT')),
      ),
    }))
    .filter((item) => item.paths.length)
  const focus = hover || (selected.length === 1 ? selected[0] : '')
  return (
    <div className="atlas">
      <div className="atlas-controls">
        <strong>
          {mapName(game.Map)} &middot; {shown.length}/{game.Rounds.length} rounds
        </strong>
        <select aria-label="Path side" value={side} onChange={(e) => setSide(e.target.value)}>
          <option value="">Both sides</option>
          <option>CT</option>
          <option>T</option>
        </select>
        <select aria-label="Path duration" value={until} onChange={(e) => limit(Number(e.target.value))}>
          <option value="0">Full round</option>
          {[15, 30, 60].map((t) => (
            <option value={t} key={t}>
              First {t}s
            </option>
          ))}
        </select>
        <button aria-pressed={large} onClick={() => enlarge(!large)}>
          Large maps
        </button>
        {/^(de_nuke|de_vertigo|de_train|ar_baggage)$/.test(game.Map) && (
          <button aria-pressed={lower} onClick={() => floor(!lower)}>
            Lower radar
          </button>
        )}
        <div className="atlas-players">
          <button
            aria-pressed={!selected.length}
            onClick={() => {
              select([])
              highlight('')
            }}
          >
            All players
          </button>
          {players.map(([key, name]) => (
            <button
              key={key}
              aria-pressed={selected.includes(key)}
              title={selected.includes(key) ? 'Remove ' + name : 'Show ' + name}
              onClick={() => {
                select((prev) => (prev.includes(key) ? prev.filter((id) => id !== key) : [...prev, key]))
                highlight('')
              }}
              onMouseEnter={() => {
                if (!selected.length || selected.includes(key)) highlight(key)
              }}
              onMouseLeave={() => highlight('')}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="atlas-key">
          <b style={{ color: ct }}>CT</b>
          <b style={{ color: tt }}>T</b>
          <span>&#9675; Start &nbsp; &#9679; Last alive position</span>
          <span>
            {focus
              ? players.find(([k]) => k === focus)?.[1]
              : selected.length
                ? selected.length + ' players selected'
                : 'Click names to isolate one or more players'}
          </span>
        </div>
      </div>
      {!shown.length && <p>No recorded paths for this selection. Try both sides or all players.</p>}
      <div className={'atlas-grid' + (large ? ' large' : '')}>
        {shown.map(({ r, n, paths }) => (
          <button
            className="atlas-round"
            aria-current={current === n ? 'true' : undefined}
            aria-label={'Replay round ' + (n + 1)}
            key={n}
            onClick={() => onOpen(n, selected.length === 1 ? paths[0].slot : -1, lower)}
          >
            <span>
              <strong>R{n + 1}</strong>
              <small>{clock(r.Duration)}</small>
              <small style={{ color: r.Winner === 0 ? ct : tt }}>
                {r.Winner < 0 ? '' : (r.Winner === 0 ? 'CT' : 'T') + ' win'}
              </small>
              <ArrowUpRight size={14} />
            </span>
            <svg viewBox="0 0 1024 1024" onMouseLeave={() => highlight('')}>
              <image
                href={'/radars/' + game.Map + (lower ? '_lower' : '') + '.png'}
                width="1024"
                height="1024"
                opacity=".66"
              />
              {paths.map((p) => (
                <g
                  key={p.slot}
                  stroke={p.color}
                  opacity={focus && focus !== p.key ? 0.095 : 1}
                  onMouseEnter={() => highlight(p.key)}
                  onMouseLeave={() => highlight('')}
                >
                  <title>
                    {p.name} - {p.team ? 'T' : 'CT'}
                  </title>
                  <path
                    d={p.d}
                    strokeWidth={focus === p.key ? 9 : 5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                  <circle cx={p.start[0]} cy={p.start[1]} r="11" strokeWidth="5" fill="#060606" />
                  <circle
                    cx={p.finish[0]}
                    cy={p.finish[1]}
                    r="12"
                    stroke="#000"
                    strokeWidth="3"
                    fill={p.color}
                  />
                </g>
              ))}
            </svg>
          </button>
        ))}
      </div>
    </div>
  )
}
