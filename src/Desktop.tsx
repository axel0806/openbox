import { Activity, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { PanelLeft, PanelRight, Minus, Maximize2, Minimize2, X } from 'lucide-react'

type Mode = 'left' | 'right' | 'float' | 'full'
type Pane = { title: string; mode: Mode; hidden: boolean }
export function useDesktop() {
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
  return { panes, top, activate, minimize, close, layout, split }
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
  const start = useRef<{ x: number; y: number; rect: Box; resize: boolean } | null>(null)
  const before = useRef<Mode>('float')
  function modeTo(m: Mode) {
    if (m === 'full') before.current = mode
    desktop.layout(title, m)
  }
  function maximize() {
    modeTo(mode === 'full' ? before.current : 'full')
  }
  function begin(e: PointerEvent<HTMLElement>, resize = false) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    const el = e.currentTarget.closest('.tool-window')!,
      r = el.getBoundingClientRect(),
      parent = el.parentElement!.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = {
      x: e.clientX,
      y: e.clientY,
      resize,
      rect: { x: r.left - parent.left, y: r.top - parent.top, w: r.width, h: r.height },
    }
  }
  function drag(e: PointerEvent<HTMLElement>) {
    if (!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const { x, y, rect: r, resize } = start.current,
      dx = e.clientX - x,
      dy = e.clientY - y
    if (!dx && !dy) return
    const parent = e.currentTarget.closest('.tool-window')!.parentElement!
    const W = parent.clientWidth,
      H = parent.clientHeight
    const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
    const w = resize ? clamp(r.w + dx, 420, W - r.x) : Math.min(r.w, W * 0.94)
    const h = resize ? clamp(r.h + dy, 240, H - r.y) : Math.min(r.h, H * 0.94)
    move({ x: resize ? r.x : clamp(r.x + dx, 0, W - w), y: resize ? r.y : clamp(r.y + dy, 0, H - h), w, h })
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
            top: 'min(' + box.y + 'px, max(0px, 100% - ' + box.h + 'px))',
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
        {mode !== 'full' && (
          <div
            className="size-grip"
            title="Drag to resize"
            onPointerDown={(e) => begin(e, true)}
            {...gesture}
          />
        )}
      </section>
    </Activity>
  )
}
