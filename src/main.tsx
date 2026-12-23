import { Shortcuts, chord, loadBindings } from './Shortcuts'
import { browserLibrary, importDemo } from './browserLibrary'
import { localWeb, hosted, unavailable } from './browser'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  Circle,
  FileVideo,
  Layers,
  LoaderCircle,
  MessageSquare,
  MessageSquarePlus,
  Minus,
  MousePointer2,
  MoveUpRight,
  PanelTop,
  PanelLeftClose,
  PanelLeftOpen,
  NotebookText,
  PenLine,
  Plus,
  Scan,
  Settings2,
  Trash2,
  Undo2,
  Redo2,
  Upload,
  X,
  Copy,
  Check,
  Users,
  ScanEye,
  Search as SearchIcon,
  ChartNoAxesColumn,
  Radar as PatternIcon,
  Route,
} from 'lucide-react'
import Search from './Search'
import Comments from './Comments'
import PathAtlas from './PathAtlas'
import Patterns from './Patterns'
import Stats from './Stats'
import {
  api,
  anchorTime,
  type SyncPoint,
  clamp,
  clean,
  clock,
  speeds,
  killDetails,
  ct,
  frame,
  mapName,
  matches,
  read,
  save,
  tt,
  type Entry,
  type Library,
  type Match,
  type Moment,
  type Pin,
  type Filters,
  type Vec,
} from './model'
import { Radar, type Layers as LayerFlags, type Tool } from './Radar'
import { Dialog, FilterPanel, LibraryPanel, Logo, MultiPanel, Roster } from './Panels'
import { Timeline } from './Timeline'
import { fetchMatch, matchLabel } from './Library'
import { Recovery, SaveWarning, migrate } from './Recovery'
import { init, seed } from './workspace'
import Voice from './Voice'
import { Embedded } from './Embedded'
import QuickJump from './QuickJump'
import Prep from './Prep'
import Personal from './Personal'
import Teams from './Teams'
import {
  useTeam,
  teamState,
  follow as followHost,
  broadcast,
  startSync,
  fingerprint,
  type Post,
  type Playback,
} from './teamClient'
import Stratbook, { isStroke, type Snapshot, type Stroke } from './Stratbook'
import { defaults } from './overlays'
import { utilityType } from './statsEngine'
import { cueTypes } from './animation'
import Playlists from './Playlists'
import { bounds, matchKey, resolvePlaylist, type Hit, type Playlist } from './playlist'
import maps from './maps.json'
import { callouts, placeName } from './callouts'
import { detailedPosition,type SpotName } from './pistols'
import { radarReference } from './landmarks'
import '@fontsource-variable/inter'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './app.css'
import './layout.css'
import './interaction.css'
import './review.css'
import './sidebar.css'
import { ToolWindow, useDesktop } from './Desktop'

const panelWidths: Record<string, number> = {
  'Match prep': 1100,
  Teams: 800,
  'Player report': 1000,
  'Quick jump': 560,
  'Backup & restore': 650,
  'Round filters': 680,
  Playlists: 860,
  'Search rounds': 820,
  'Pattern finder': 1020,
  'Player paths': 1120,
  Statistics: 960,
  Stratbook: 940,
}
const viewerTabs = [
  ['2D Viewer', PanelTop],
  ['Demo library', FileVideo],
  ['Stratbook', BookOpen],
  ['Match prep', Users],
  ['Teams', Users],
] as const
const analysisTools = [
  ['Scouting brief', NotebookText],
  ['Search rounds', SearchIcon],
  ['Pattern finder', PatternIcon],
  ['Player paths', Route],
  ['Statistics', ChartNoAxesColumn],
  ['Player report', Users],
] as const
const windowNames = [...viewerTabs.slice(1), ...analysisTools].map(([title]) => String(title))

const menus = ['Demo library', 'Import demo', 'Add match']
const tools = [
  ['pan', MousePointer2, 'Select & pan (V)'],
  ['pen', PenLine, 'Freehand (P)'],
  ['arrow', MoveUpRight, 'Arrow · Right-drag to mark a route for this round (A)'],
  ['circle', Circle, 'Circle (Shift+O)'],
  ['pin', MessageSquarePlus, 'Pin comment (C)'],
] as const
const initial = {
  names: true,
  trails: false,
  utility: true,
  damage: true,
  timers: true,
  feed: true,
  pins: true,
  lower: false,
  callouts: false,
}
const blank: Library = { demos: [], plugin: false, recordings: [], sync: { configured: false, status: '' } }

function App() {
  const [imports, setImports] = useState<Entry[]>([])
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [lib, setLib] = useState(blank),
    [games, setGames] = useState<Match[]>([])
  const [error, warn] = useState(''),
    [busy, wait] = useState(hosted ? '' : 'Opening viewer')
  const [notice, notify] = useState('')
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(''), 2600)
    return () => clearTimeout(timer)
  }, [notice])
  const [bindings, rebind] = useState(loadBindings)
  const [compact, collapse] = useState(() => read('sidebarCompact', true))
  const [spotNames,setSpotNames]=useState(()=>read<SpotName[]>('pistolSpots',[]))
  useEffect(()=>{
    const refresh=()=>setSpotNames(read<SpotName[]>('pistolSpots',[]))
    window.addEventListener('openbox:spots',refresh)
    return ()=>window.removeEventListener('openbox:spots',refresh)
  },[])
  const [modal, show] = useState(''),
    [index, setIndex] = useState(0),
    [filters, setFilters] = useState<Filters>(clean)
  const [time, tick] = useState(0),
    [playing, play] = useState(false),
    [loop, repeat] = useState(false),
    [baseSpeed, rate] = useState(1)
  const [boost, setBoost] = useState(false)
  const speed = boost ? 2 : baseSpeed
  const space = useRef<{ code: string; timer: number; held: boolean; paused: boolean } | null>(null)
  const [selected, pick] = useState(-1),
    [hovered, hoverPlayer] = useState(-1),
    [focus, highlight] = useState<Moment | null>(null)
  const [layers, layer] = useState<LayerFlags>(() => ({ ...initial, ...read('layers', initial) })),
    [zoom, setZoom] = useState(1),
    [reset, rescan] = useState(0)
  const [tool, setTool] = useState<Tool>('pan'),
    [color, ink] = useState('#fafafa'),
    [drawings, write] = useState<Record<string, Stroke[]>>(() => read('drawings', {}))
  const [notes, setNotes] = useState<Record<string, Pin[]>>(() => read('pins', {})),
    [pin, place] = useState<Vec | null>(null)
  const [overlay, compare] = useState<string[]>([]),
    [command, cmd] = useState(''),
    [copied, copy] = useState(false)
  const [mobile, roster] = useState(false)
  const [queue, setQueue] = useState<Hit[]>([])
  const [cursor, setCursor] = useState(0)
  const [solo, isolate] = useState('')
  const keyboard = useRef(false)
  const [blind, hideFuture] = useState(() => read('hideFuture', false))
  function toggleBlind() {
    save('hideFuture', !blind)
    hideFuture(!blind)
  }
  const clips = useMemo(
    () => games.flatMap((game) => game.Rounds.flatMap((r, n) => (matches(r, filters) ? [{ game, n }] : []))),
    [games, filters],
  )
  const clip = clips[index] || clips[0],
    m = clip?.game,
    n = clip?.n,
    r = m?.Rounds[n],
    key = m?.id + '/' + n
  const reviewClips = useMemo(() => (queue.length ? queue.map((h) => clips[h.index]) : clips), [clips, queue])
  const currentHit = queue[cursor]
  const available = useMemo(() => clips.filter((c) => c.game === m).map((c) => m.Rounds[c.n]), [clips, m])
  const [present, presentMode] = useState(false)
  const [embedded, enableVoice] = useState(false)
  const [speaking, setSpeaking] = useState('')
  const activePlayers = speaking ? speaking.split(',').map(Number) : []
  useEffect(() => enableVoice(false), [m?.id])
  const [pauseAfter, stopAfter] = useState(false)
  const [trim, setTrim] = useState<{ key: string; start: number; end?: number }>()
  const draft = trim?.key === key ? trim : undefined
  function mark(edge: 'start' | 'end' | 'clear') {
    pause()
    if (edge === 'clear') return setTrim(undefined)
    if (edge === 'start')
      setTrim({ key, start: time, end: draft?.end && draft.end > time ? draft.end : undefined })
    else if (draft && time > draft.start) setTrim({ ...draft, end: time })
    else warn('Set the start first and move forward to mark the end.')
  }
  const range = draft?.end !== undefined ? { time: draft.start, until: draft.end, exact: true } : undefined
  const locations = useMemo(
    () => (layers.callouts && m ? callouts(m.Map, m.Rounds) : []),
    [m, layers.callouts],
  )
  const team = useTeam()
  const [loadedProject, markProject] = useState('')
  useEffect(() => {
    if (hosted && loadedProject && (loadedProject !== team.project || !team.session)) {
      pause()
      setGames([])
      markProject('')
      showShared(undefined)
      desktop.minimize()
      show('')
    }
  }, [team.session, team.project, loadedProject])
  const [teamDraft, stage] = useState<Partial<Post>>()
  const [shared, showShared] = useState<{ key: string; body: Post; project: string }>()
  const teamItem = shared?.key === key && shared.project === team.project ? shared.body : undefined
  const digest = m ? fingerprint(m, lib.demos) : ''
  const position = useRef<Playback | null>(null)
  position.current = digest ? { digest, n, time, playing, speed } : null
  useEffect(() => startSync(() => position.current), [])
  useEffect(() => {
    function preview(event: Event) {
      const finding = (event as CustomEvent).detail
      const links = finding.links
        .filter((l: { index: number }) => clips[l.index]?.game === m)
        .map(({ index, ...link }: { index: number }) => link)
      if (!links.length) return warn('Open a demo with evidence for this finding first.')
      stage({ kind: 'finding', text: finding.text, digest, links })
      open('Teams')
    }
    window.addEventListener('openbox-finding', preview)
    return () => window.removeEventListener('openbox-finding', preview)
  }, [m, digest, clips, present])
  useEffect(() => {
    const live = team.data?.live
    if (!team.follow || !live) return
    if (live.digest !== digest || !m?.Rounds[live.n]) {
      followHost(false)
      return
    }
    const at = clips.findIndex((c) => c.game === m && c.n === live.n)
    if (at < 0) {
      setGames([m])
      setFilters(clean)
    }
    const target = clamp(
      live.time + (live.playing ? (Math.max(0, team.data!.now - live.at) * live.speed) / 1000 : 0),
      m.Rounds[live.n].Duration,
    )
    if (live.n !== n || queue.length) {
      setQueue([])
      setIndex(at < 0 ? live.n : at)
      pick(-1)
      highlight(null)
      tick(target)
    } else if (Math.abs(time - target) > (live.playing ? 0.4 : 0.01)) tick(target)
    rate(live.speed)
    play(live.playing)
  }, [team.follow, team.data?.live])
  const reviewIndex = currentHit ? cursor : index
  const [startOfHit, endOfHit] = bounds(currentHit, r?.Duration)
  const strokes = drawings[key] || [],
    allNotes = notes[m?.id] || [],
    pins = allNotes.filter((p) => p.round === n)
  const [syncPoint, align] = useState<SyncPoint>('Start')
  const [ghostSide, restrict] = useState('')
  const [visibility, setVisibility] = useState(defaults)
  const [lineup, setLineup] = useState<Moment>()
  useEffect(() => {
    const hide = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  const baseline = r ? anchorTime(r, syncPoint) : undefined
  const compared = useMemo(
    () =>
      clips
        .filter((c) => overlay.includes(c.game.id + '/' + c.n) && c !== clip)
        .flatMap((c) => {
          const round = c.game.Rounds[c.n]
          const target = anchorTime(round, syncPoint)
          return target === undefined || baseline === undefined
            ? []
            : [{ round, offset: target - baseline, index: clips.indexOf(c), number: c.n + 1 }]
        }),
    [clips, overlay, clip, syncPoint, baseline],
  )
  const ref = useRef(false)
  const desktop = useDesktop()
  function dismiss(title: string) {
    desktop.close(title)
    if (title === 'Teams') stage(undefined)
    if (title === 'Stratbook') setLineup(undefined)
  }
  function close() {
    if (!modal) desktop.minimize()
    if (present) setLineup(undefined)
    show('')
    place(null)
    warn('')
  }
  function pause() {
    if (space.current) {
      clearTimeout(space.current.timer)
      space.current = null
      setBoost(false)
    }
    play(false)
  }
  function open(s: string) {
    if (hosted && unavailable.has(s)) s = 'Teams'
    if (!present && windowNames.includes(s)) {
      desktop.activate(s)
      show('')
    } else {
      pause()
      show(s)
    }
    warn('')
    roster(false)
    if (menus.includes(s) || s === 'Voice comms' || s === 'Match prep' || s === 'Player report')
      refresh().catch((e) => warn(e.message))
  }
  function resetView() {
    setZoom(1)
    rescan((v) => v + 1)
  }
  function change(i: number, t = 0, keepQueue = false, advancing = false) {
    hoverPlayer(-1)
    if (teamState().follow) followHost(false)
    showShared(undefined)
    if (!keepQueue) setQueue([])
    if (!advancing) pause()
    setIndex(i)
    tick(t)
    pick(-1)
    highlight(null)
    setTool('pan')
    roster(false)
  }
  function jumpToHit(at: number, items = queue, advancing = false) {
    const hit = items[at]
    if (!hit) return
    change(hit.index, bounds(hit, Infinity)[0], true, advancing)
    if (hit.lower !== undefined) layer((l) => ({ ...l, lower: !!hit.lower, pins: true }))
    setCursor(at)
  }
  function nextClip(i: number, advancing = false) {
    if (i < 0 || i >= reviewClips.length) return
    if (queue.length) jumpToHit(i, queue, advancing)
    else change(i, 0, false, advancing)
  }
  async function copyLink(i: number) {
    const { game, n } = reviewClips[i]
    const url = new URL(location.href)
    url.search = ''
    url.hash = new URLSearchParams({
      ...(hosted ? { review: game.id.slice(5), project: team.project } : { demo: game.id }),
      round: String(n + 1),
      t: String(Math.round((i === reviewIndex ? time : (queue[i]?.time ?? 0)) * 1000) / 1000),
    }).toString()
    try {
      await navigator.clipboard.writeText(url.href)
      notify((hosted ? 'Team' : 'Local') + ' replay link copied · R' + (n + 1))
    } catch {
      window.prompt('Copy this replay link', url.href)
    }
  }
  async function reviewPlaylist(list: Playlist, signal: AbortSignal) {
    const sources = games.filter((game) => game.Map === list.map)
    const known = new Set(sources.map(matchKey))
    for (const row of list.items) {
      if (known.has(row.match) || !row.demo || !lib.demos.some((d) => d.id === row.demo)) continue
      const game = await fetchMatch(row.demo)
      if (signal.aborted) return
      if (game.Map !== list.map || matchKey(game) !== row.match)
        throw Error('The saved match has changed. Open the original demo and try again.')
      known.add(row.match)
      sources.push(game)
    }
    const all = sources.flatMap((game) => game.Rounds.map((_, n) => ({ game, n })))
    const hits = resolvePlaylist(list, all)
    if (signal.aborted || !hits.length) return
    const preserve =
      sources.length === games.length &&
      sources[0] === games[0] &&
      hits.every((hit) => {
        const { game, n } = all[hit.index]
        return matches(game.Rounds[n], filters)
      })
    if (!preserve) {
      setGames(sources)
      isolate('')
      setFilters(clean)
      resetView()
      layer((l) => ({ ...l, lower: false }))
    }
    analysis.onQueue(preserve ? resolvePlaylist(list, clips) : hits)
  }
  const analysis = {
    clips,
    current: index,
    onJump: (i: number, t: number, event?: Moment) => {
      change(i, clamp(t, clips[i].game.Rounds[clips[i].n].Duration))
      compare([])
      if (event?.Kind === 'Utility') {
        if (solo && solo !== event.Player) isolate('')
        highlight(event)
      }
      close()
    },
    onQueue: (items: Hit[]) => {
      if (!items.length) return
      compare([])
      setQueue(items)
      jumpToHit(0, items)
      repeat(false)
      close()
    },
    onOverlay: (indexes: number[]) => {
      if (!indexes.length) return
      setQueue([])
      compare([
        ...new Set(indexes.filter((i) => i !== index).map((i) => clips[i].game.id + '/' + clips[i].n)),
      ])
      close()
    },
  }
  function seek(t: number) {
    if (teamState().follow) followHost(false)
    pause()
    tick(clamp(t, r.Duration))
    highlight(null)
  }
  function toggle() {
    if (teamState().follow) followHost(false)
    if (time >= endOfHit || (currentHit?.exact && time < startOfHit)) tick(startOfHit)
    highlight(null)
    play(!playing)
  }
  function select(i: number) {
    if (i < 0 || i === selected) {
      pick(-1)
      highlight(null)
      return
    }
    pause()
    if (solo && r.Players[i] !== solo) isolate(r.Players[i])
    pick(i)
    highlight(null)
    roster(false)
  }
  function inspect(e: Moment) {
    pause()
    if (solo && solo !== e.Player) isolate('')
    tick(e.Time)
    pick(-1)
    highlight(e)
  }
  const [history, setHistory] = useState<{ key: string; past: Stroke[][]; future: Stroke[][] }>({
    key: '',
    past: [],
    future: [],
  })
  const past = history.key === key ? history.past : []
  const future = history.key === key ? history.future : []
  function undo(redo = false) {
    if ((redo && !future.length) || (!redo && !past.length && !strokes.length)) return
    const next = redo ? future.at(-1)! : (past.at(-1) ?? strokes.slice(0, -1))
    setHistory({
      key,
      past: redo ? [...past, strokes] : past.slice(0, -1),
      future: redo ? future.slice(0, -1) : [...future, strokes],
    })
    storeDrawing(next, key)
  }
  function update(st: Stroke[], k = key) {
    setHistory({
      key: k,
      past: [...(history.key === k ? history.past.slice(-49) : []), drawings[k] ?? []],
      future: [],
    })
    storeDrawing(st, k)
  }
  function storeDrawing(st: Stroke[], k: string) {
    const d = { ...drawings, [k]: st }
    write(d)
    save('drawings', d)
  }
  function notesFor(arr: Pin[]) {
    const d = { ...notes, [m.id]: arr }
    setNotes(d)
    save('pins', d)
  }
  function openPin(p: Pin) {
    seek(p.time)
    layer((l) => ({ ...l, lower: !!p.lower, pins: true }))
    open('Comments')
    place([p.x, p.y])
  }
  function reviewNotes(selected: Pin[]) {
    const indexes = new Map<number, number>()
    clips.forEach((clip, i) => {
      if (clip.game === m) indexes.set(clip.n, i)
    })
    const valid = selected.filter((p) => m.Rounds[p.round]?.Duration > 0)
    if (!valid.length) return warn('These comments refer to rounds unavailable in this demo.')
    const reset = valid.some((p) => !indexes.has(p.round))
    if (reset) {
      setGames([m])
      setFilters(clean)
    }
    resetView()
    analysis.onQueue(valid.map((p) => {
      const duration = m.Rounds[p.round].Duration
      const at = clamp(p.time, duration)
      return {
        index: reset ? p.round : indexes.get(p.round)!,
        time: Math.max(0, at - 5),
        until: Math.min(duration, at + 5),
        exact: true,
        lower: !!p.lower,
        note: p.text,
      }
    }))
  }
  function resume(game: Match) {
    const position = read<{ round: number; time: number } | null>('position:' + game.id, null)
    const j = clamp(
      Number.isInteger(position?.round) ? position!.round : game.id === 'example' ? 5 : 0,
      game.Rounds.length - 1,
    )
    load(
      game,
      j,
      clamp(
        Number.isFinite(position?.time) ? position!.time : game.id === 'example' ? 15 : 0,
        game.Rounds[j].Duration,
      ),
    )
  }
  function load(game: Match, j = 0, t = 0) {
    desktop.minimize()
    setLineup(undefined)
    align('Start')
    restrict('')
    setVisibility(defaults)
    isolate('')
    setGames([game])
    change(j, t)
    compare([])
    setFilters(clean)
    resetView()
    layer((l) => ({ ...l, lower: false }))
    if (!game.id.startsWith('team-')) save('last', game.id)
    close()
  }
  async function refresh() {
    if (hosted) return blank
    const l = localWeb ? await browserLibrary() : await api<Library>('library')
    setLib(l)
    return l
  }
  async function run(task: () => Promise<void>) {
    warn('')
    try {
      await task()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait('')
    }
  }
  async function openLocation() {
    const hash = location.hash
    const query = new URLSearchParams(hash.slice(1))
    const requested = query.get('demo')
    const round = Number(query.get('round')) - 1
    const at = Number(query.get('t'))
    await run(async () => {
      const l = await refresh()
      const linked = l.demos.find((d) => d.id === requested)
      const d =
        linked ||
        l.demos.find((d) => d.id === read('last', '')) ||
        l.demos.find((d) => d.cached && d.source !== 'Example') ||
        l.demos.at(-1)!
      try {
        const game = await fetchMatch(d.id)
        if (linked && Number.isInteger(round) && game.Rounds[round] && Number.isFinite(at) && at >= 0) {
          load(game, round, Math.min(at, game.Rounds[round].Duration))
        } else {
          resume(game)
          if (requested)
            warn(
              linked
                ? 'The linked round or time is invalid.'
                : 'This link needs a demo that is missing from this library.',
            )
        }
      } catch (err) {
        load(await fetchMatch('example'), 5, 15)
        warn((err as Error).message)
      }
    })
    if (requested && location.hash === hash)
      window.history.replaceState(null, '', location.pathname + location.search)
  }
  useEffect(() => {
    if (hosted) return
    function follow() {
      if (location.hash.startsWith('#demo=')) {
        play(false)
        wait('Opening linked round')
        void openLocation()
      }
    }
    window.addEventListener('hashchange', follow)
    if (!ref.current) {
      ref.current = true
      void openLocation()
    }
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  useEffect(() => {
    if (!r || playing) return
    save('position:' + m.id, { round: n, time })
    if (!m.id.startsWith('team-')) save('last', m.id)
  }, [m, n, time, playing])
  const libraryOpen = desktop.panes.some((p) => p.title === 'Demo library' && !p.hidden)
  useEffect(() => {
    if (!menus.includes(modal) && !libraryOpen) return
    const id = setInterval(() => refresh().catch(() => {}), 10000)
    return () => clearInterval(id)
  }, [modal, libraryOpen])
  useEffect(() => {
    if (!playing || !r) return
    let id = 0,
      last = performance.now(),
      t = time
    function step(now: number) {
      t += (Math.max(0, now - last) * speed) / 1000
      last = Math.max(last, now)
      if (t >= endOfHit) {
        if (loop) t = startOfHit
        else if (!(present && pauseAfter) && reviewIndex + 1 < reviewClips.length) {
          nextClip(reviewIndex + 1, true)
          return
        } else {
          tick(endOfHit)
          pause()
          return
        }
      }
      tick(t)
      id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [r, playing, speed, loop, index, cursor, queue, present, pauseAfter])
  useEffect(() => {
    function release(tap: boolean) {
      const key = space.current
      if (!key) return
      clearTimeout(key.timer)
      space.current = null
      if (key.held) {
        setBoost(false)
        if (key.paused) play(false)
      } else if (tap && !modal && !busy) toggle()
    }
    function keyup(e: KeyboardEvent) {
      if (space.current && e.code === space.current.code) {
        e.preventDefault()
        release(true)
      }
    }
    function cancel() {
      release(false)
    }
    function pointer() {
      keyboard.current = false
    }
    function handle(e: KeyboardEvent) {
      if (e.key === 'Tab') keyboard.current = true
      if (e.key === 'Escape') {
        if (modal) {
          close()
          return
        }
        if (!present && desktop.top) {
          dismiss(desktop.top)
          return
        }
        close()
        presentMode(false)
        pick(-1)
        highlight(null)
        setTool('pan')
        roster(false)
        return
      }
      if (modal || busy || !r || ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName))
        return
      if ((e.target as HTMLElement)?.isContentEditable || e.defaultPrevented) return
      if (e.key === '?') return open('Keyboard shortcuts')
      if (e.code === 'Space' && keyboard.current && (e.target as HTMLElement)?.closest('button')) return
      const combo = chord(e)
      const action = combo && Object.keys(bindings).find((key) => bindings[key] === combo)
      if (!action) return
      e.preventDefault()
      if (e.repeat && !action.includes('Arrow')) return
      if (action === 'Ctrl+K') return open('Quick jump')
      if (action === 'Space') {
        if (e.repeat || space.current) return
        const key = { code: e.code, held: false, paused: !playing, timer: 0 }
        space.current = key
        key.timer = window.setTimeout(() => {
          if (space.current !== key) return
          key.held = true
          if (teamState().follow) followHost(false)
          if (key.paused) toggle()
          setBoost(true)
        }, 300)
        return
      }
      const shift = action.startsWith('Shift+')
      const key = action.replace('Shift+', '')
      if (key === 'ArrowRight') seek(time + (shift ? 1 : 5))
      if (key === 'ArrowLeft') seek(time - (shift ? 1 : 5))
      if (action === 'F') presentMode(!present)
      if (action === '[' || action === 'I') mark('start')
      if (action === ']' || action === 'O') mark('end')
      if (action === '\\') mark('clear')
      if (action === 'L') {
        repeat(!loop)
        stopAfter(false)
      }
      if (key === '.' || key === ',') {
        const times = r.Events.filter((evt) => !shift || evt.Kind === 'Kill').map((evt) => evt.Time)
        const next = key === '.' ? times.find((s) => s > time + 0.001) : times.reverse().find((s) => s < time - 0.001)
        if (next !== undefined) seek(next)
      }
      if (action === 'R') resetView()
      if (action === 'Z' || action === 'X')
        rate(speeds[clamp(speeds.indexOf(baseSpeed) + (action === 'Z' ? -1 : 1), speeds.length - 1)])
      if (key === 'J' || key === 'K') {
        const direction = key === 'J' ? -1 : 1
        let i = reviewIndex + direction
        if (shift) {
          while (reviewClips[i]?.game === m) i += direction
          if (direction < 0) while (i > 0 && reviewClips[i - 1].game === reviewClips[i].game) i--
        }
        nextClip(i)
      }
      if (key === 'Q') open(shift ? 'Round filters' : 'Search rounds')
      if (action === 'Shift+P') open('Playlists')
      if (action === 'B') { collapse(!compact); save('sidebarCompact', !compact) }
      if (action === 'Ctrl+Z') undo(false)
      if (action === 'Ctrl+Y' || action === 'Ctrl+Shift+Z') undo(true)
      const tool = tools.find((t) => t[2].endsWith('(' + action + ')'))
      if (tool || action === 'M') {
        setTool(tool ? tool[0] : 'pin')
        if (tool?.[0] !== 'pan') pause()
      }
      if (/^\d$/.test(action) && (+action || 10) <= r.Players.length) select((+action || 10) - 1)
    }
    window.addEventListener('pointerdown', pointer)
    window.addEventListener('keydown', handle)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', cancel)
      window.removeEventListener('keydown', handle)
      window.removeEventListener('pointerdown', pointer)
    }
  })
  function choose(d: Entry, comment?: Pin) {
    run(async () => {
      wait('Reading ' + d.name)
      const game = games.find((g) => g.id === d.id) || (await fetchMatch(d.id))
      if (comment) {
        const round = game.Rounds[comment.round]
        if (!round) throw Error('This round is unavailable in this demo.')
        load(game, comment.round, clamp(comment.time, round.Duration))
        layer((l) => ({ ...l, lower: !!comment.lower, pins: true }))
      } else if (modal === 'Add match') {
        if (game.Map !== m.Map) throw Error('Choose a ' + mapName(m.Map) + ' match for this overlay.')
        if (games.includes(game)) throw Error('This match is already in Multi-view.')
        if (!game.Rounds.some((r) => matches(r, filters)))
          throw Error('No matching rounds. Reset filters before adding this demo.')
        setGames([...games, game])
        compare([...overlay, game.id + '/' + game.Rounds.findIndex((r) => matches(r, filters))])
        show('Multi-view')
      } else resume(game)
    })
  }
  const importing = useRef<AbortController | null>(null)
  function upload(files: File[]) {
    if (!files.length || importing.current) return
    const controller = new AbortController()
    if (localWeb) importing.current = controller
    run(async () => {
      const batch: Entry[] = []
      const failures: string[] = []
      for (const [i, file] of files.entries()) {
        const prefix = files.length > 1 ? i + 1 + ' / ' + files.length + ' · ' : ''
        wait(
          prefix +
            (/\.(rar|zst|zip|bz2)$/i.test(file.name) ? 'Extracting ' : 'Importing ') +
            file.name,
        )
        try {
          const result = localWeb
            ? await importDemo(file, (msg) => wait(prefix + msg + ' · ' + file.name), controller.signal)
            : await api<Entry & { entries: Entry[] }>('upload?name=' + encodeURIComponent(file.name), file)
          for (const item of result.entries || [result])
            if (!batch.some((d) => d.id === item.id)) batch.push(item)
        } catch (e) {
          if (controller.signal.aborted) break
          failures.push(file.name + ' · ' + (e as Error).message)
        }
      }
      await refresh()
      if (controller.signal.aborted) {
        notify('Import cancelled. Completed demos remain in the library.')
        return
      }
      if (batch.length === 1 && !failures.length) {
        wait('Parsing ' + batch[0].name)
        resume(await fetchMatch(batch[0].id))
      } else if (batch.length || failures.length > 1) {
        setImports(batch)
        setImportErrors(failures)
        show('Imported demos')
      } else if (failures.length) warn(failures[0])
    }).finally(() => {
      importing.current = null
    })
  }
  function restore(s: Snapshot) {
    run(async () => {
      wait('Opening strategy')
      let game = games.find((g) => g.id === s.demo)
      if (!game && lib.demos.some((d) => d.id === s.demo)) game = await fetchMatch(s.demo)
      if (!game || game.Map !== s.map) {
        const same = games.find((g) => g.Map === s.map)
        if (!same) throw Error('Open a ' + mapName(s.map) + ' demo to use this drawing.')
        game = same
      }
      const j = clamp(s.round - 1, game.Rounds.length - 1)
      load(game, j, clamp(s.time, game.Rounds[j].Duration))
      update(s.strokes, game.id + '/' + j)
      if (game.id !== s.demo) warn('Original demo unavailable. Drawing loaded on the current match.')
    })
  }
  function launch() {
    open('Open in CS2')
    cmd('')
    copy(false)
    run(async () => {
      wait('Preparing replay')
      const result = await api<{ command: string }>(
        'launch?id=' + m.id + '&tick=' + Math.round((r.Start + time) * 64),
        '',
      )
      cmd(result.command)
    })
  }
  const status = (
    <>
      {busy && (
        <div className="busy" role="status">
          <LoaderCircle />
          {busy}
          {localWeb && importing.current && (
            <button className="btn" onClick={() => importing.current?.abort()}>
              Cancel import
            </button>
          )}
        </div>
      )}
      {boost && <div role="status" className="toast">2× · Release {bindings.Space} to {space.current?.paused ? 'pause' : 'return to ' + baseSpeed + '×'}</div>}
      {!boost && notice && !error && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {error && (
        <button className="toast" onClick={() => warn('')}>
          {error}
          <X size={15} />
        </button>
      )}
    </>
  )
  const [pathRequest, requestPaths] = useState({ player: '', id: 0, game: '' })
  const pathAtlas = useMemo(
    () =>
      m && (
        <PathAtlas
          key={pathRequest.id}
          initialSlot={pathRequest.game === m.id ? (r?.Players.indexOf(pathRequest.player) ?? -1) : -1}
          game={m}
          current={n}
          onOpen={(round, slot, lower) => {
            const at = clips.findIndex((c) => c.game === m && c.n === round)
            if (at < 0) {
              setGames([m])
              setFilters(clean)
            }
            change(at < 0 ? round : at, 0)
            compare([])
            resetView()
            layer((l) => ({ ...l, trails: true, lower }))
            isolate(slot < 0 ? '' : m.Rounds[round].Players[slot])
            pick(slot)
            close()
          }}
        />
      ),
    [m, n, clips, modal, present, pathRequest],
  )

  const teamPanel = (
    <Teams
      key={team.project + JSON.stringify(teamDraft)}
      game={hosted && loadedProject !== team.project ? undefined : m}
      round={n}
      time={time}
      lib={lib}
      notes={allNotes}
      strokes={strokes}
      draft={teamDraft}
      fetchGame={fetchMatch}
      importDemo={() => open('Import demo')}
      review={(match, links, body) => {
        if (body.strokes && (!Array.isArray(body.strokes) || !body.strokes.every(isStroke)))
          throw Error('Invalid shared drawing')
        if (
          body.pin &&
          (!Number.isFinite(body.pin.x) || !Number.isFinite(body.pin.y) || typeof body.pin.text !== 'string')
        )
          throw Error('Invalid shared pin')
        const first = links[0]
        if (!first) return
        if (hosted) markProject(team.project)
        load(match, first.n, first.time)
        if (links.length > 1 || first.until !== undefined) {
          setQueue(
            links.map((l) => ({
              index: l.n,
              time: l.time,
              until: l.until,
              exact: l.until !== undefined,
              note: l.note,
            })),
          )
          setCursor(0)
        }
        showShared({ key: match.id + '/' + first.n, body, project: team.project })
        layer((l) => ({ ...l, lower: !!body.pin?.lower, pins: true }))
      }}
    />
  )
  if (hosted && (!r || !team.session || !team.data || loadedProject !== team.project))
    return (
      <main className="web-lobby">
        <section>
          <header>
            <img src="./mark.svg" alt="" width="24" />
            Openbox <span>Teams</span>
          </header>
          {teamPanel}
        </section>
      </main>
    )
  if (!r)
    return (
      <main className="loading">
        <img src="./mark.svg?v=2" alt="" />
        {status}
        {!busy && (
          <button className="btn" onClick={() => location.reload()}>
            Retry
          </button>
        )}
      </main>
    )
  const f = frame(r, time)
  const plant = r.Events.find((e) => e.Kind === 'Plant' && e.Time <= time)
  const left = Math.max(0, plant ? 40 + plant.Time - time : 115 - time)
  const snapshot: Snapshot = {
    plan: {
      ct: r.CT,
      starts: f.P.map((p) => {
        const meta = maps[m.Map as keyof typeof maps]
        return [clamp((p.X - meta.pos_x) / meta.scale, 1024), clamp((meta.pos_y - p.Y) / meta.scale, 1024)]
      }),
      cues: [],
    },
    demo: m.id,
    map: m.Map,
    round: n + 1,
    time,
    players: r.Players,
    teams: r.Teams,
    strokes,
  }
  function lineupDraft(e: Moment) {
    const slot = r.Players.indexOf(e.Player)
    const path = e.Path
    if (slot < 0 || !path?.length) return
    const meta = maps[m.Map as keyof typeof maps]
    const project = ([x, y]: Vec): Vec => [
      clamp((x - meta.pos_x) / meta.scale, 1024),
      clamp((meta.pos_y - y) / meta.scale, 1024),
    ]
    const start = project(path[0]),
      end = project(path.at(-1)!)
    const kind = cueTypes.find(
      (k) => k === (utilityType(e.Weapon) === 'Fire' ? 'Molotov' : utilityType(e.Weapon)),
    )
    const view = e.ThrowView
    const command =
      view?.length === 5 && view.every(Number.isFinite)
        ? 'setpos ' + view.slice(0, 3).join(' ') + ' ; setang ' + view.slice(3).join(' ') + ' 0'
        : ''
    const draft: Snapshot = {
      ...snapshot,
      time: e.Time,
      strokes: [...strokes, { kind: 'arrow', color: '#ffffff', points: [start, end] }],
      plan: {
        ct: r.CT,
        starts: frame(r, e.Time).P.map((p, i) => (i === slot ? start : project([p.X, p.Y]))),
        cues: kind ? [{ slot, kind, at: 0, point: end }] : [],
      },
    }
    return {
      snapshot: draft,
      title: (e.Weapon + ' · ' + e.Player + ' · R' + (n + 1)).slice(0, 80),
      side: slot < r.CT ? ('CT' as const) : ('T' as const),
      notes: ['Release ' + clock(e.Time) + ' · Landing ' + clock(e.Land), command].filter(Boolean).join('\n'),
    }
  }

  const showOverlays = overlay.filter((k) => clips.some((c) => k === c.game.id + '/' + c.n))
  const chosen = selected >= 0 ? f.P[selected] : null
  const practice =
    chosen && chosen.HP > 0 ? [chosen.X, chosen.Y, chosen.Z, chosen.Pitch, chosen.Yaw] : focus?.ThrowView
  return (
    <main
      style={{ '--split': desktop.divider + '%' } as React.CSSProperties}
      className={'app' + (present ? ' presenting' : '') + (compact ? ' compact-sidebar' : '')}
    >
      <nav className="sidebar" aria-label="Workspace">
        <header>
          <img src="./mark.svg?v=2" alt="" />
          <strong>Openbox</strong>
          <button
            title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => {
              collapse(!compact)
              save('sidebarCompact', !compact)
            }}
          >
            {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </header>
        {(
          [
            ['Workspace', viewerTabs],
            ['Analysis', analysisTools],
          ] as const
        ).map(([section, items]) => (
          <div className="side-group" key={section}>
            <small>{section}</small>
            {items
              .filter(([name]) => !hosted || !unavailable.has(name))
              .map(([name, Icon]) => {
                const active = name === (desktop.top ?? '2D Viewer')
                return (
                  <button
                    key={name}
                    title={name}
                    aria-label={name}
                    data-open={desktop.panes.some((p) => p.title === name) || undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (name === '2D Viewer') {
                        if (desktop.top) desktop.minimize()
                        else {
                          setTool('pan')
                          pick(-1)
                          highlight(null)
                          resetView()
                        }
                      } else if (name === desktop.top) desktop.minimize(name)
                      else {
                        open(name)
                      }
                    }}
                  >
                    <Icon />
                    <span>{name}</span>
                  </button>
                )
              })}
          </div>
        ))}
        <div className="side-group side-bottom">
          {!hosted && (
            <button
              aria-label="Import demo"
              title="Import demo"
              onClick={() => {
                open('Import demo')
              }}
            >
              <Upload />
              <span>Import demo</span>
            </button>
          )}
          <button
            aria-label="Viewer settings"
            title="Viewer settings"
            onClick={() => {
              open('Viewer settings')
            }}
          >
            <Settings2 />
            <span>Settings</span>
          </button>
        </div>
      </nav>
      <section
        data-split={present ? undefined : desktop.split}
        className={'workspace ' + (mobile ? 'mobileTeams' : '')}
      >
        {(team.follow || team.present || teamItem) && (
          <div className="team-indicator">
            {team.follow && (
              <button onClick={() => followHost(false)}>
                Following {team.data?.live?.name} &middot; Stop
              </button>
            )}
            {team.present && <button onClick={() => broadcast(false)}>Presenting &middot; End</button>}
            {teamItem && (
              <button title={teamItem.text} onClick={() => showShared(undefined)}>
                Team &middot; {teamItem.text} &times;
              </button>
            )}
          </div>
        )}
        <Radar
          {...{
            r,
            f,
            time,
            zoom,
            setZoom,
            tool,
            layers,
            selected,
            select,
            hovered,
            hoverPlayer,
            focus,
            inspect,
            compared,
            ghostSide,
            visibility,
            strokes: teamItem?.strokes ? [...strokes, ...teamItem.strokes] : strokes,
            color,
            pins: [
              ...pins.filter((p) => p.id !== teamItem?.pin?.id),
              ...(teamItem?.pin ? [teamItem.pin] : []),
            ].filter((p) => !!p.lower === layers.lower),
            openPin: (p: Pin) => (p === teamItem?.pin ? open('Teams') : openPin(p)),
            pause,
            reset,
          }}
          map={m.Map}
          reviewArea={analysis.onQueue}
          solo={solo}
          locations={locations}
          draw={(s) => {
            update([...strokes, s])
            if (s.kind === 'arrow') notify('Route marked for round ' + (n + 1) + ' · Drawing only' +
              (bindings['Ctrl+Z'] ? ' · ' + bindings['Ctrl+Z'] + ' to undo' : ''))
          }}
          comment={(p) => {
            place(p)
            open('Add comment')
          }}
        />
        <button className="mapSwitch" onClick={() => open('Demo library')}>
          <img
            src={'./thumb/' + m.Map + '.png'}
            onError={(e) => (e.currentTarget.src = './radars/' + m.Map + '.png')}
          />
          <div>
            <b>{mapName(m.Map)}</b>
            <small>
              {m.id === 'example' ? 'Example · ' : ''}
              {r.Teams.join(' vs ')}
            </small>
          </div>
          <ChevronDown size={16} />
        </button>
        <div className="score">
          <Logo team={r.Teams[0]} />
          <b style={{ color: ct }}>{r.Score[0]}</b>
          <div>
            <small>ROUND {n + 1}</small>
            <strong className={plant ? 'planted' : ''}>{clock(Math.ceil(left))}</strong>
          </div>
          <b style={{ color: tt }}>{r.Score[1]}</b>
          <Logo team={r.Teams[1]} />
        </div>
        {present && (
          <>
            <aside className="present-notes">
              <small>
                {mapName(m.Map)} · {currentHit ? 'Clip ' : 'Round '}
                {reviewIndex + 1} / {reviewClips.length}
              </small>
              {r.Teams.map((team, i) => (
                <div key={i} style={{ color: i ? tt : ct }}>
                  <strong>{team}</strong>
                  <b>{f.P.filter((p, j) => p.HP > 0 && Number(j >= r.CT) === i).length} alive</b>
                </div>
              ))}
              {(currentHit?.owner || currentHit?.note) && (
                <article>
                  <b>{currentHit.owner || 'Coach'}</b>
                  <p>{currentHit.note}</p>
                </article>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={pauseAfter}
                  onChange={(e) => {
                    stopAfter(e.target.checked)
                    if (e.target.checked) repeat(false)
                  }}
                />{' '}
                Pause after each {currentHit ? 'clip' : 'round'}
              </label>
            </aside>
            <aside className="present-feed">
              {activePlayers.length > 0 && (
                <div className="live-call">{activePlayers.map((i) => r.Players[i]).join(' · ')}</div>
              )}
              <small>Recent events</small>
              {r.Events.filter(
                (e) => e.Kind !== 'Utility' && e.Time <= time && (!currentHit?.exact || e.Time >= startOfHit),
              )
                .slice(-6)
                .reverse()
                .map((e, i) => (
                  <button
                    key={e.Time + '-' + i}
                    title="Rewind to three seconds before this event"
                    onClick={() => seek(Math.max(currentHit?.exact ? startOfHit : 0, e.Time - 3))}
                  >
                    <time>{clock(e.Time)}</time>
                    <div>
                      <strong style={{ color: r.Players.indexOf(e.Player) < r.CT ? ct : tt }}>
                        {e.Player}
                      </strong>
                      <div>
                        {e.Weapon || e.Kind} {e.Victim || e.Site} {killDetails(e).join(' · ')}
                      </div>
                    </div>
                  </button>
                ))}
              {!r.Events.some(
                (e) => e.Kind !== 'Utility' && e.Time <= time && (!currentHit?.exact || e.Time >= startOfHit),
              ) && <p>Kills and bomb events will appear here.</p>}
            </aside>
          </>
        )}
        {!present && layers.feed && (
          <div className="kill-feed" aria-label="Recent kills">
            {r.Events.filter(
              (e) =>
                e.Kind === 'Kill' &&
                e.Time <= time &&
                time - e.Time < 6 &&
                (!currentHit?.exact || e.Time >= startOfHit),
            )
              .slice(-3)
              .map((e, i) => {
                const details = killDetails(e)
                const color = (name: string) =>
                  r.Players.indexOf(name) < 0 ? 'inherit' : r.Players.indexOf(name) < r.CT ? ct : tt
                return (
                  <button
                    key={i}
                    title={[
                      clock(e.Time),
                      e.Player,
                      e.Assister && '+ ' + e.Assister,
                      e.Weapon,
                      ...details,
                      e.Victim,
                      'Replay from 3s before',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onClick={() => seek(Math.max(currentHit?.exact ? startOfHit : 0, e.Time - 3))}
                  >
                    <span style={{ color: color(e.Player) }}>
                      {e.Player || 'World'}
                      {e.Assister ? ' + ' + e.Assister : ''}
                    </span>
                    <small>
                      {e.Weapon || 'Kill'} {details.map((v) => (v === 'Headshot' ? 'HS' : v)).join(' · ')}
                    </small>
                    <span style={{ color: color(e.Victim) }}>{e.Victim}</span>
                  </button>
                )
              })}
          </div>
        )}
        <div className="topActions">
          <button className="btn" title="Comments" onClick={() => open('Comments')}>
            <MessageSquare size={16} />
            <span>Comments{allNotes.length ? ' · ' + allNotes.length : ''}</span>
          </button>
          {!hosted && !localWeb && (
            <button
              className="btn"
              title="Open in CS2"
              onClick={launch}
              disabled={m.id === 'example' || m.id.startsWith('team-')}
            >
              <span>Open in CS2</span>
              <ArrowUpRight size={16} />
            </button>
          )}
          <button className="icon teamToggle" title="Players" onClick={() => roster(!mobile)}>
            <Users />
          </button>
        </div>
        {[0, 1].map((side) => (
          <Roster {...{ side, r, f, selected, select, activePlayers, hovered, hoverPlayer }} key={side}
            isolate={(i) => { pause(); pick(i); highlight(null); isolate(solo === r.Players[i] ? '' : r.Players[i]) }} />
        ))}
        <div className="drawing toolbar">
          {tools.map(([name, Icon, label]) => (
            <button
              key={name}
              title={label.replace(/\(([^()]+)\)$/, (_, key) => bindings[key] ? '(' + bindings[key] + ')' : '')}
              className={'icon ' + (tool === name ? 'active' : '')}
              onClick={() => {
                setTool(name)
                if (name !== 'pan') pause()
              }}
            >
              <Icon />
            </button>
          ))}
          <em />
          {tool !== 'pan' && tool !== 'pin' && (
            <label className="color" style={{ background: color }} title="Drawing color">
              <input type="color" value={color} onChange={(e) => ink(e.target.value)} />
            </label>
          )}
          <button
            title="Undo drawing"
            disabled={!past.length && !strokes.length}
            className="icon"
            onClick={() => undo()}
          >
            <Undo2 />
          </button>
          <button title="Redo drawing" disabled={!future.length} className="icon" onClick={() => undo(true)}>
            <Redo2 />
          </button>
          <button
            title="Clear drawings"
            disabled={!strokes.length}
            className="icon"
            onClick={() => update([])}
          >
            <Trash2 />
          </button>
        </div>
        <div className="viewtools toolbar">
          <button className="icon" title="Map layers" onClick={() => open('Map layers')}>
            <Layers />
          </button>
          <em />
          <button title="Zoom out" className="icon" onClick={() => setZoom(clamp(zoom - 0.2, 3, 0.65))}>
            <Minus />
          </button>
          <button title="Reset view" onClick={resetView}>
            {Math.round(zoom * 100)}%
          </button>
          <button title="Zoom in" className="icon" onClick={() => setZoom(clamp(zoom + 0.2, 3, 0.65))}>
            <Plus />
          </button>
          <em />
          <button className="icon" title="Fit map" onClick={resetView}>
            <Scan />
          </button>
        </div>
        {!present && !chosen && !focus && (currentHit?.note || currentHit?.owner) && (
          <div className="info pl-caption" title={currentHit.note}>
            <b>{currentHit.owner || 'Coach'}</b>
            <span>{currentHit.note}</span>
          </div>
        )}
        {(chosen || focus) && (
          <div className="info">
            <div>
              <b>{chosen ? r.Players[selected] : focus?.Player + ' · ' + focus?.Weapon}</b>
              <p>
                {chosen
                  ? [
                      chosen.Active || chosen.Gun || 'Eliminated',
                      [...new Set([
                        detailedPosition(m.Map,placeName(chosen.Place,m.Map),chosen,spotNames),
                        radarReference(m.Map,chosen),
                      ])].filter(Boolean).join(' · ') || 'Location unknown',
                      chosen.HP + ' HP',
                      chosen.Armor + ' armor',
                      [chosen.Kills, chosen.Assists, chosen.Deaths].join('/') + ' K/A/D',
                    ].join(' · ')
                  : 'Throw ' + clock(focus!.Time) + ' · Landing ' + clock(focus!.Land)}
              </p>
            </div>
            {focus && (
              <button
                className="icon"
                title="Save lineup to Stratbook"
                disabled={!focus.Path?.length || !r.Players.includes(focus.Player)}
                onClick={() => {
                  setLineup(focus)
                  open('Stratbook')
                }}
              >
                <BookOpen />
              </button>
            )}
            {focus && (
              <button className="btn" onClick={() => tick(Math.min(r.Duration, focus.Land))}>
                See landing
              </button>
            )}
            {practice && (
              <button
                className="icon"
                title="Practice position"
                onClick={() => {
                  const [x, y, z, pitch, yaw] = practice
                  if (![x, y, z, yaw, pitch ?? 0].every(Number.isFinite)) return warn('Position unavailable.')
                  cmd(
                    'setpos ' +
                      [x, y, z].map((v) => v!.toFixed(3)).join(' ') +
                      (pitch !== undefined
                        ? ' ; setang ' + pitch.toFixed(3) + ' ' + yaw!.toFixed(3) + ' 0'
                        : ''),
                  )
                  copy(false)
                  open('Practice position')
                }}
              >
                <Copy />
              </button>
            )}
            {chosen && (
              <button
                className="icon"
                title="Overlay this player across all rounds"
                onClick={() => {
                  requestPaths((p) => ({ player: r.Players[selected], id: p.id + 1, game: m.id }))
                  open('Player paths')
                }}
              >
                <Route size={16} />
              </button>
            )}
            {chosen && (
              <button
                className={'icon ' + (solo ? 'accent' : '')}
                title={solo ? 'Show all players' : 'Isolate player'}
                aria-pressed={!!solo}
                onClick={() => isolate(solo ? '' : r.Players[selected])}
              >
                <ScanEye />
              </button>
            )}
            <button
              className="icon"
              title={focus ? 'Find similar throws' : 'Player statistics'}
              onClick={() => open(focus ? 'Pattern finder' : 'Statistics')}
            >
              {focus ? <PatternIcon /> : <ChartNoAxesColumn />}
            </button>
            <button
              className="icon"
              title="Dismiss"
              onClick={() => {
                pick(-1)
                highlight(null)
              }}
            >
              <X />
            </button>
          </div>
        )}
      </section>
      <Timeline
        playKey={bindings.Space}
        copyLink={copyLink}
        blind={blind}
        toggleBlind={toggleBlind}
        embedded={embedded}
        {...{ time, playing, speed, loop, seek, toggle, rate, pins, openPin, inspect }}
        clips={reviewClips}
        index={reviewIndex}
        change={nextClip}
        present={present}
        presentMode={() => presentMode(!present)}
        draft={draft}
        mark={mark}
        preview={() => {
          if (range) {
            analysis.onQueue([{ index, ...range }])
            play(true)
          }
        }}
        hit={currentHit?.time}
        otherHits={queue.flatMap((h, i) =>
          h.index === index && i !== cursor && h.time !== currentHit?.time
            ? [{ index: i, time: h.time }]
            : [],
        )}
        until={currentHit?.until}
        solo={solo}
        showEveryone={() => isolate('')}
        exitReview={() => {
          pause()
          setQueue([])
        }}
        repeat={() => {
          repeat(!loop)
          stopAfter(false)
        }}
        show={open}
        filtered={Object.values(filters).some(Boolean)}
        multi={compared.length}
      />
      <div hidden={modal !== 'Voice comms'}>
        <Dialog title={modal === 'Voice comms' ? 'Voice comms' : ''} close={close} width={525}>
          <Embedded
            key={m.id}
            game={m}
            round={r}
            time={time}
            playing={playing}
            speed={speed}
            enabled={embedded}
            enable={enableVoice}
            onSpeaking={setSpeaking}
            open={modal === 'Voice comms'}
            available={available}
            review={(items) =>
              analysis.onQueue(
                items.map(({ round, ...hit }) => ({
                  ...hit,
                  index: clips.findIndex((c) => c.game === m && m.Rounds[c.n] === round),
                })),
              )
            }
            go={(target, s) => {
              const i = clips.findIndex((c) => c.game === m && m.Rounds[c.n] === target)
              if (i < 0) {
                close()
                warn('This round is outside your filters. Clear filters to review it.')
                return
              }
              change(i, Math.max(0, s - 0.3))
              close()
              play(true)
            }}
          />
          {embedded && (
            <p className="voice-priority">
              In-game voice is on. Turn it off to hear an attached recording during replay.
            </p>
          )}
          {!localWeb && (
            <Voice
              id={m.id}
              demoTime={r.Start + time}
              open={modal === 'Voice comms'}
              recordings={lib.recordings}
              plugin={lib.plugin}
              playing={playing && !embedded}
              {...{ speed, close, pause }}
            />
          )}
        </Dialog>
      </div>
      {!present && (
        <div className="desktop">
          {desktop.panes
            .slice()
            .sort((a, b) => windowNames.indexOf(a.title) - windowNames.indexOf(b.title))
            .map((pane) => (
              <ToolWindow
                key={pane.title + '/' + m.id + (pane.title === 'Stratbook' && lineup ? lineup.Time : '')}
                pane={pane}
                desktop={desktop}
                width={panelWidths[pane.title] ?? 930}
                onClose={() => dismiss(pane.title)}
              >
                {content(pane.title)}
              </ToolWindow>
            ))}
        </div>
      )}
      {modal && modal !== 'Voice comms' && (
        <Dialog title={modal} close={close} width={panelWidths[modal] ?? (menus.includes(modal) ? 880 : 460)}>
          {content(modal)}
        </Dialog>
      )}
      {status}
      {modal !== 'Backup & restore' && <SaveWarning open={() => open('Backup & restore')} />}
    </main>
  )
  function content(modal: string) {
    return (
      <>
        {modal === 'Quick jump' && (
          <QuickJump
            game={m}
            round={n}
            notes={allNotes}
            open={open}
            hidden={blind}
            hide={() => {
              toggleBlind()
              close()
            }}
            present={() => {
              presentMode(!present)
              close()
            }}
            player={(i) => {
              close()
              if (i !== selected) select(i)
            }}
            jump={(j, t) => {
              const target = clips.findIndex((c) => c.game === m && c.n === j)
              if (target < 0) {
                close()
                warn('That round is hidden by the current filters. Use Shift + Q to change them.')
                return
              }
              change(target, clamp(t, m.Rounds[j].Duration))
              close()
            }}
          />
        )}
        {modal === 'Teams' && teamPanel}
        {modal === 'Match prep' && (
          <Prep lib={lib} game={m} fetchGame={(id) => fetchMatch(id, false)} review={reviewPlaylist} />
        )}
        {modal === 'Keyboard shortcuts' && (
          <Shortcuts bindings={bindings} change={rebind} />
        )}
        {modal === 'Backup & restore' && <Recovery />}
        {modal === 'Playlists' && (
          <Playlists
            range={range}
            clips={clips}
            current={index}
            time={time}
            queue={queue}
            onReview={reviewPlaylist}
          />
        )}
        {menus.includes(modal) && (
          <LibraryPanel
            recovery={() => open('Backup & restore')}
            lib={lib}
            current={m.id}
            open={choose}
            upload={upload}
            compare={modal === 'Add match'}
          />
        )}
        {modal === 'Imported demos' && (
          <div className="stack">
            <div className="row">
              <p>
                {imports.length} {imports.length === 1 ? 'match' : 'matches'} in library · {importErrors.length} failed
              </p>
              <button className="btn" onClick={() => open('Demo library')}>Demo library</button>
            </div>
            {importErrors.length > 0 && (
              <div className="import-errors" role="alert">
                {importErrors.map((message, i) => <p key={i}>{message}</p>)}
              </div>
            )}
            <div className="list">
              {imports.map((d) => (
                <button key={d.id} onClick={() => choose(d)}>
                  <FileVideo size={18} />
                  <span>
                    {d.details ? matchLabel(d.details, blind) : d.name}
                    <small>
                      {d.details && mapName(d.details.map) + ' · ' + d.details.rounds + ' rounds · ' + d.name + ' · '}
                      {Math.ceil(d.size / 1e6)} MB
                    </small>
                  </span>
                  <ArrowUpRight size={16} />
                </button>
              ))}
            </div>
          </div>
        )}
        {modal === 'Stratbook' && (
          <Stratbook
            draft={snapshot}
            lineup={lineup && lineupDraft(lineup)}
            onLoad={restore}
            onClose={() => {
              if (present) close()
              else dismiss('Stratbook')
            }}
          />
        )}
        {modal === 'Player paths' && pathAtlas}
        {modal === 'Search rounds' && <Search {...analysis} time={time} />}
        {(modal === 'Pattern finder' || modal === 'Scouting brief') && (
          <Patterns key={modal} brief={modal === 'Scouting brief'} {...analysis} time={time} focus={focus} />
        )}
        {modal === 'Player report' && (
          <Personal
            game={m}
            round={n}
            slot={selected}
            lib={lib}
            fetchGame={(id) => fetchMatch(id, false)}
            review={reviewPlaylist}
          />
        )}
        {modal === 'Statistics' && (
          <Stats
            {...analysis}
            player={r.Players[selected]}
            report={(name) => {
              pick(r.Players.indexOf(name))
              open('Player report')
            }}
          />
        )}
        {modal === 'Round filters' && (
          <FilterPanel
            games={games}
            initial={filters}
            apply={(form) => {
              setFilters(form)
              change(0)
              close()
            }}
          />
        )}
        {modal === 'Multi-view' && (
          <MultiPanel
            syncPoint={syncPoint}
            align={align}
            side={ghostSide}
            visibility={visibility}
            setVisibility={setVisibility}
            utility={layers.utility}
            clearSolo={() => isolate('')}
            restrict={restrict}
            current={key}
            available={compared.length}
            selectAll={compare}
            jump={() => {
              if (baseline !== undefined) {
                seek(Math.max(0, baseline - 3))
                close()
              }
            }}
            games={games}
            filters={filters}
            active={showOverlays.filter((k) => k !== key)}
            toggle={(k) => compare(overlay.includes(k) ? overlay.filter((x) => x !== k) : [...overlay, k])}
            done={close}
            add={() => open('Add match')}
            remove={(id) => {
              setGames(games.filter((g) => g.id !== id))
              compare(overlay.filter((k) => !k.startsWith(id + '/')))
              change(0)
            }}
          />
        )}
        {(modal === 'Open in CS2' || modal === 'Practice position') && command && (
          <div className="stack">
            {modal === 'Practice position' ? (
              <p>
                {mapName(m.Map)} · {chosen ? r.Players[selected] : focus?.Player} · R{n + 1}. Paste into the
                console on a practice server with position commands enabled.{' '}
                {chosen
                  ? 'Uses the sampled player position.'
                  : 'Uses the thrower’s position and aim at grenade release.'}{' '}
                Movement, crouch and jump timing need to be recreated manually.
              </p>
            ) : (
              <p>
                Round {n + 1} · {clock(time)} elapsed. Launch via Steam, or paste this command into the CS2
                console if the game is already running.
              </p>
            )}
            <code>{command}</code>
            <div className="actions">
              <button
                className="btn"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(command)
                    copy(true)
                  } catch {
                    warn('Select the displayed command and copy it manually.')
                  }
                }}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Copied' : 'Copy command'}
              </button>
              {modal === 'Open in CS2' && (
                <a
                  className="btn primary"
                  href={'steam://run/730//' + encodeURIComponent('+' + command) + '/'}
                >
                  Launch CS2 <ArrowUpRight size={16} />
                </a>
              )}
            </div>
          </div>
        )}
        {modal === 'Comments' && (
          <Comments
            key={m.id}
            notes={allNotes}
            round={n}
            focus={pin}
            update={notesFor}
            start={() => {
              close()
              setTool('pin')
            }}
            jump={(p) => {
              if (!m.Rounds[p.round]) return warn('This round is unavailable in this demo.')
              const i = clips.findIndex((c) => c.game === m && c.n === p.round)
              if (i < 0) {
                setGames([m])
                setFilters(clean)
                compare([])
              }
              change(i < 0 ? p.round : i, clamp(p.time, m.Rounds[p.round].Duration))
              layer({ ...layers, pins: true, lower: !!p.lower })
              resetView()
              close()
            }}
            share={(p) => {
              stage({ kind: 'pin', pin: p, digest })
              open('Teams')
            }}
            review={reviewNotes}
          />
        )}
        {modal === 'Add comment' && pin && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const text = String(new FormData(e.currentTarget).get('note')).trim()
              if (!text) return
              notesFor([
                ...allNotes,
                { round: n, time, text, lower: layers.lower, id: crypto.randomUUID(), x: pin[0], y: pin[1] },
              ])
              layer({ ...layers, pins: true })
              setTool('pan')
              close()
            }}
          >
            <p>
              Round {n + 1} · {clock(time)}.{Math.floor(time * 10) % 10} elapsed
              {layers.lower && ' / Lower floor'}
            </p>
            <textarea
              required
              autoFocus
              name="note"
              maxLength={1500}
              placeholder="What should the team review?"
            />
            <button className="btn primary">Save comment</button>
          </form>
        )}
        {['Viewer settings', 'Map layers'].includes(modal) && (
          <div className="stack">
            {modal === 'Viewer settings' && (
              <label className="setting">
                Hide timeline spoilers
                <input type="checkbox" checked={blind} onChange={toggleBlind} />
              </label>
            )}
            {modal === 'Viewer settings' && (
              <button className="btn" onClick={() => open('Backup & restore')}>
                Backup & restore
              </button>
            )}
            {(Object.keys(layers) as (keyof LayerFlags)[])
              .filter((k) => k !== 'lower' || /de_nuke|de_vertigo|de_train|ar_baggage/.test(m.Map))
              .map((k) => (
                <label key={k} className="setting">
                  {
                    {
                      names: 'Player names',
                      callouts: 'Map callouts',
                      utility: 'Utility and trajectories',
                      timers: 'Estimated smoke and fire timers',
                      feed: 'Recent kill feed',
                      damage: 'Recent HP loss',
                      pins: 'Comment pins',
                      trails: 'Full round paths',
                      lower: 'Lower floor',
                    }[k]
                  }
                  <input
                    type="checkbox"
                    checked={layers[k]}
                    onChange={() => {
                      const l = { ...layers, [k]: !layers[k] }
                      layer(l)
                      save('layers', { ...l, lower: false })
                    }}
                  />
                </label>
              ))}
            <p>
              Right-click the radar to comment or drag with the right button to draw a round arrow.
              Right-click a round to copy its replay link.
            </p>
            <button className="btn" onClick={() => open('Keyboard shortcuts')}>Edit keyboard shortcuts (?)</button>
          </div>
        )}
      </>
    )
  }
}
if (localWeb && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {})
const root = createRoot(document.getElementById('root')!)
async function start() {
  try {
    await init()
    try {
      const old = await migrate()
      if (old) await seed(old)
    } catch (e) {
      root.render(
        <main className="loading">
          <h2>Browser import paused</h2>
          <p>{(e as Error).message}</p>
          <button className="btn" onClick={() => root.render(<App />)}>
            Continue without importing
          </button>
        </main>,
      )
      return
    }
    root.render(<App />)
  } catch (e) {
    root.render(
      <main className="loading">
        <h2>Could not open your workspace</h2>
        <p>{(e as Error).message}</p>
        <button className="btn" onClick={() => location.reload()}>
          Retry
        </button>
      </main>,
    )
  }
}
void start()
