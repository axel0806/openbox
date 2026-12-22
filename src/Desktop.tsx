import { Activity, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { PanelLeft, PanelRight, Minus, Maximize2, Minimize2, X } from 'lucide-react'

type Mode = 'left' | 'right' | 'float' | 'full'
type Pane = { title: string; mode: Mode; hidden: boolean }
export function useDesktop() {
  const [divider, setDivider] = useState(50)
  const [panes, set] = useState<Pane[]>([])
  const visible = panes.filter((p) => !p.hidden)
  const top = visible.at(-1)?.title
  function activate(title: string) {
    set((all) => {
      const existing = all.find((p) => p.title === title)
      if (existing === all.at(-1) && existing && !existing.hidden) return all
      const front = all.filter((p) => !p.hidden).at(-1)
      const mode =
        existing?.mode ??
        (front?.mode === 'right'
          ? 'left'
          : front?.mode === 'left'
            ? 'right'
            : title === 'Scouting brief'
              ? 'right'
              : 'float')
      return [...all.filter((p) => p.title !== title), { title, mode, hidden: false }]
    })
  }
  function minimize(title?: string) {
    set((all) => all.map((p) => (!title || p.title === title ? { ...p, hidden: true } : p)))
  }
  function close(title: string) {
    set((all) => all.filter((p) => p.title !== title))
  }
  function layout(title: string, mode: Mode) {
    set((all) => all.map((p) => (p.title === title ? { ...p, mode } : p)))
  }
  const split = visible.find((p) => p.mode === 'left' || p.mode === 'right')?.mode
  return { divider, setDivider, panes, top, activate, minimize, close, layout, split }
}
type Box = { x: number; y: number; w: number; h: number }
export function ToolWindow({
  pane,
  desktop,
  children,
  width,
  onClose,
}: {
  pane: Pane
  desktop: ReturnType<typeof useDesktop>
  children: ReactNode
  width: number
  onClose: () => void
}) {
  const { title, mode, hidden } = pane
  const [box, move] = useState<Box>()
  const start = useRef<{ x: number; y: number; rect: Box; edge: string; origin: Mode } | null>(null)
  const before = useRef<Mode>('float')
  function modeTo(m: Mode) {
    if (m === 'full') before.current = mode
    desktop.layout(title, m)
  }
  function maximize() {
    modeTo(mode === 'full' ? before.current : 'full')
  }
  function begin(e: PointerEvent<HTMLElement>, edge = '') {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    const el = e.currentTarget.closest('.tool-window')!,
      r = el.getBoundingClientRect(),
      parent = el.parentElement!.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = {
      x: e.clientX,
      y: e.clientY,
      edge,
      origin: mode,
      rect: { x: r.left - parent.left, y: r.top - parent.top, w: r.width, h: r.height },
    }
  }
  function drag(e: PointerEvent<HTMLElement>) {
    if (!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const { x, y, rect: r, edge, origin } = start.current
    const dx = e.clientX - x,
      dy = e.clientY - y
    if (!dx && !dy) return
    const parent = e.currentTarget.closest('.tool-window')!.parentElement!
    const W = parent.clientWidth,
      H = parent.parentElement!.clientHeight
    const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
    const minW = Math.min(360, W / 2),
      minH = Math.min(215, H)
    if ((origin === 'left' && edge === 'e') || (origin === 'right' && edge === 'w')) {
      const divider = origin === 'left' ? r.w : r.x
      desktop.setDivider((clamp(divider + dx, minW, W - minW) * 100) / W)
      return
    }
    if (edge) {
      const right = edge.includes('e') ? clamp(r.x + r.w + dx, r.x + minW, W) : r.x + r.w
      const bottom = edge.includes('s') ? clamp(r.y + r.h + dy, r.y + minH, H) : r.y + r.h
      const left = edge.includes('w') ? clamp(r.x + dx, 0, right - minW) : r.x
      const top = edge.includes('n') ? clamp(r.y + dy, 0, bottom - minH) : r.y
      move({ x: left, y: top, w: right - left, h: bottom - top })
    } else {
      const w = Math.min(r.w, W * 0.94),
        h = Math.min(r.h, H * 0.94)
      const anchor = (x - parent.getBoundingClientRect().left - r.x) / r.w
      move({ x: clamp(r.x + dx + (r.w - w) * anchor, 0, W - w), y: clamp(r.y + dy, 0, H - h), w, h })
    }
    if (mode !== 'float') modeTo('float')
  }
  const gesture = {
    onPointerMove: drag,
    onLostPointerCapture: () => {
      start.current = null
    },
  }
  const front = desktop.top === title
  const style =
    mode !== 'float'
      ? undefined
      : box
        ? {
            width: box.w,
            height: box.h,
            left: 'min(' + box.x + 'px, max(0px, 100% - ' + box.w + 'px))',
            top: 'min(' + box.y + 'px, max(0px, 100dvh - ' + box.h + 'px))',
          }
        : {
            width: 'min(' + width + 'px, 94%)',
            height: '94%',
            left: 'max(3%, calc(50% - ' + width / 2 + 'px))',
            top: '3%',
          }
  return (
    <Activity mode={hidden ? 'hidden' : 'visible'}>
      <section
        role="dialog"
        aria-modal="false"
        aria-label={title}
        className={'tool-window ' + mode + (front ? ' front' : '')}
        style={{ ...style, zIndex: desktop.panes.indexOf(pane) + 1 }}
        onPointerDownCapture={() => desktop.activate(title)}
        onFocusCapture={() => desktop.activate(title)}
      >
        <header
          onPointerDown={(e) => begin(e)}
          {...gesture}
          onDoubleClick={(e) => {
            if (!(e.target as HTMLElement).closest('button')) maximize()
          }}
        >
          <h2>{title}</h2>
          <button title="Snap left" aria-pressed={mode === 'left'} onClick={() => modeTo('left')}>
            <PanelLeft />
          </button>
          <button title="Snap right" aria-pressed={mode === 'right'} onClick={() => modeTo('right')}>
            <PanelRight />
          </button>
          <button title="Minimize" onClick={() => desktop.minimize(title)}>
            <Minus />
          </button>
          <button title={mode === 'full' ? 'Restore' : 'Maximize'} onClick={maximize}>
            {mode === 'full' ? <Minimize2 /> : <Maximize2 />}
          </button>
          <button title="Close" onClick={onClose}>
            <X />
          </button>
        </header>
        <div className="dialog">{children}</div>
        {['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((edge) => {
          const divider = (mode === 'left' && edge === 'e') || (mode === 'right' && edge === 'w')
          return (
            <div
              key={edge}
              className={
                'resize-edge ' + edge + (edge === 'se' ? ' size-grip' : '') + (divider ? ' divider' : '')
              }
              title={divider ? 'Resize split · Double-click to center' : 'Drag to resize'}
              onDoubleClick={() => {
                if (divider) desktop.setDivider(50)
              }}
              onPointerDown={(e) => begin(e, edge)}
              {...gesture}
            />
          )
        })}
      </section>
    </Activity>
  )
}
