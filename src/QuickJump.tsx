import {hosted,unavailable} from './browser'
import { useEffect, useRef, useState } from 'react'
import { CornerDownLeft, Search, ArrowRight } from 'lucide-react'
import { clock, type Match, type Pin } from './model'
import './jump.css'

type Choice = { label: string; detail: string; terms?: string; run: () => void }
const sections = [
  ['Player report','Analysis','my stats personal profile weapons role stats duels clutches highlights leaderboard'],
  ['Teams', 'Workspace', 'collaboration remote sync tasks invites'],
  ['Match prep', 'Analysis', 'scouting report leaderboard map pool comparison'],
  ['Search rounds', 'Q', 'utility kills sequence economy'],
  ['Round filters', 'Shift Q', 'buy weapon enemy bomb'],
  ['Scouting brief','Analysis','summary coaching AI analyst findings'],
  ['Player paths', 'Analysis', 'routes movement all rounds trails positions'],
  ['Pattern finder', 'Analysis', 'heatmaps grenades utility pairs rotations routes pathing holds positioning'],
  ['Statistics', 'Analysis', 'opponent tendencies scouting'],
  ['Demo library', 'Library', 'matches folders favorites'],
  ['Import demo', 'Library', 'upload archive rar zip'],
  ['Voice comms', 'Playback', 'audio in-game teamspeak microphone'],
  ['Playlists', 'Review', 'clips assignments coaching'],
  ['Comments', 'Review', 'feedback pins'],
  ['Stratbook', 'Practice', 'strats routes builder playbook'],
  ['Multi-view', 'Review', 'overlay compare multiple games'],
  ['Map layers', 'Radar', 'callouts floor trails paths'],
  ['Viewer settings', 'Preferences', 'display'],
  ['Backup & restore', 'Workspace', 'recovery export'],
  ['Keyboard shortcuts', '?', 'help controls'],
]
export default function QuickJump({
  game,
  round,
  notes,
  open,
  jump,
  player,
  present,
  hidden,
  hide,
}: {
  game: Match
  round: number
  notes: Pin[]
  open: (name: string) => void
  jump: (n: number, time: number) => void
  player: (n: number) => void
  present: () => void
  hidden: boolean
  hide: () => void
}) {
  const [query, search] = useState('')
  const [index, focus] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const options: Choice[] = [
    ...sections.filter(([label])=>!hosted||!unavailable.has(label)).map(([label, detail, terms]) => ({ label, detail, terms, run: () => open(label) })),
    { label: 'Toggle presentation', detail: 'F', run: present },
    {
      label: hidden ? 'Reveal timeline spoilers' : 'Hide timeline spoilers',
      detail: 'Playback',
      terms: 'results winners events',
      run: hide,
    },
    ...game.Rounds[round].Players.map((label, i) => ({
      label,
      detail: 'Player · ' + ((i + 1) % 10),
      run: () => player(i),
    })),
    ...notes.map((p) => ({
      label: p.text,
      detail: 'Comment · R' + (p.round + 1) + ' · ' + clock(p.time),
      run: () => jump(p.round, p.time),
    })),
    ...game.Rounds.map((_, n) => ({
      label: 'Round ' + (n + 1),
      terms: 'r' + (n + 1),
      detail: 'Jump to start',
      run: () => jump(n, 0),
    })),
  ]
  const q = query.toLowerCase().trim()
  const results = options.filter(({ label, detail, terms }) =>
    q.split(/\s+/).every((word) => [label, detail, terms].join(' ').toLowerCase().includes(word)),
  )
  const target = q.match(/^(?:r(?:ound)?\s*)?(\d+)(?:\s+(\d+):(\d{2}))?$/)
  if (target) {
    const n = Number(target[1]) - 1
    const time = Number(target[2] ?? 0) * 60 + Number(target[3] ?? 0)
    if (game.Rounds[n] && time <= game.Rounds[n].Duration && Number(target[3] ?? 0) < 60) {
      const label = 'Round ' + (n + 1)
      const prev = results.findIndex((item) => item.label === label)
      if (prev >= 0) results.splice(prev, 1)
      results.unshift({ label, detail: 'Jump to ' + clock(time), run: () => jump(n, time) })
    }
  }
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index, query])
  return (
    <div className="quick">
      <div>
        <Search size={17} />
        <input
          autoFocus
          aria-label="Find a tool, player or round"
          placeholder="Find a tool, player, comment or round…"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            focus(0)
          }}
          onKeyDown={(e) => {
            if (!results.length) return
            if (e.key === 'Enter') {
              e.preventDefault()
              results[index]?.run()
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              focus((index + results.length + (e.key === 'ArrowDown' ? 1 : -1)) % results.length)
            }
          }}
        />
        <CornerDownLeft size={15} />
      </div>
      <div ref={list}>
        {results.map(({ label, detail, run }, i) => (
          <button key={i} aria-current={index === i} onClick={run}>
            <ArrowRight size={14} />
            <span>{label}</span>
            <small>{detail}</small>
          </button>
        ))}
        {!results.length && <p>No matches. Try “voice”, “heatmaps” or a round number.</p>}
      </div>
      <small>↑ ↓ Navigate · Enter to open · Type R2 0:15 to jump within a round</small>
    </div>
  )
}
