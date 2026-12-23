import { useState } from 'react'
import { read, save } from './model'

const groups = {
  Playback: {
    Space: 'Play / pause · hold for 2×',
    ArrowLeft: 'Back 5 seconds',
    ArrowRight: 'Forward 5 seconds',
    'Shift+ArrowLeft': 'Back 1 second',
    'Shift+ArrowRight': 'Forward 1 second',
    J: 'Previous round',
    K: 'Next round',
    'Shift+J': 'Previous demo',
    'Shift+K': 'Next demo',
    Z: 'Slower',
    X: 'Faster',
    L: 'Loop',
    F: 'Presentation mode',
  },
  Review: {
    I: 'Mark in',
    O: 'Mark out',
    '[': 'Clip start',
    ']': 'Clip end',
    '\\': 'Clear clip',
    ',': 'Previous event',
    '.': 'Next event',
    'Shift+,': 'Previous kill',
    'Shift+.': 'Next kill',
    Q: 'Search rounds',
    'Shift+Q': 'Round filters',
    'Ctrl+K': 'Quick jump',
    M: 'Pin comment',
    B: 'Toggle sidebar',
    'Shift+P': 'Playlists',
  },
  Radar: {
    V: 'Select and pan',
    P: 'Freehand',
    A: 'Arrow',
    'Shift+O': 'Circle',
    C: 'Comment tool',
    R: 'Reset view',
    'Ctrl+Z': 'Undo drawing',
    'Ctrl+Shift+Z': 'Redo drawing',
    'Ctrl+Y': 'Redo (alternate)',
    ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String((i + 1) % 10), 'Player ' + (i + 1)])),
  },
}
const labels: Record<string, string> = Object.assign({}, ...Object.values(groups))
export type Bindings = Record<string, string>
const defaults: Bindings = Object.fromEntries(Object.keys(labels).map((id) => [id, id]))
export function loadBindings(): Bindings {
  return { ...defaults, ...read<Bindings>('bindings', {}) }
}
export function chord(e: KeyboardEvent) {
  if (['Control', 'Alt', 'Meta', 'Shift', 'Dead', 'AltGraph'].includes(e.key)) return ''
  const key =
    e.code === 'Space'
      ? 'Space'
      : e.key === '<'
        ? ','
        : e.key === '>'
          ? '.'
          : e.key.length === 1
            ? e.key.toUpperCase()
            : e.key
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', key]
    .filter(Boolean)
    .join('+')
}
export function Shortcuts({ bindings, change }: { bindings: Bindings; change: (next: Bindings) => void }) {
  const [active, listen] = useState('')
  const [error, warn] = useState('')
  const [query, search] = useState('')
  function commit(next: Bindings) {
    save('bindings', next)
    change(next)
    listen('')
    warn('')
  }
  return (
    <div className="binding-editor">
      <div className="row">
        <input
          type="search"
          aria-label="Search shortcuts"
          placeholder="Find an action or key"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <button className="btn" onClick={() => commit(defaults)}>
          Reset defaults
        </button>
      </div>
      <p>Click a key, then press its replacement. Esc cancels. Backspace unbinds.</p>
      {error && <p role="alert">{error}</p>}
      {Object.entries(groups).map(([group, actions]) => {
        const rows = Object.entries(actions).filter(([id, label]) =>
          (label + ' ' + bindings[id]).toLowerCase().includes(query.toLowerCase()),
        )
        return (
          rows.length > 0 && (
            <section key={group}>
              <strong>{group}</strong>
              {rows.map(([id, label]) => (
                <div key={id}>
                  <span>{label}</span>
                  <button
                    className="btn"
                    aria-label={'Rebind ' + label}
                    aria-pressed={active === id}
                    onBlur={() => {
                      listen('')
                      warn('')
                    }}
                    onClick={() => listen(id)}
                    onKeyDown={(e) => {
                      if (active !== id) return
                      e.stopPropagation()
                      if (e.key === 'Tab') return
                      e.preventDefault()
                      if (e.key === 'Escape') {
                        listen('')
                        warn('')
                        return
                      }
                      const next = chord(e.nativeEvent)
                      if (!next || e.repeat) return
                      if (e.key === '?' || e.key === 'Enter')
                        return warn('That key is reserved for help or activation.')
                      const conflict = Object.keys(bindings).find(
                        (key) => key !== id && bindings[key] === next,
                      )
                      if (conflict)
                        return warn(next + ' is assigned to ' + labels[conflict] + '. Unbind it first.')
                      commit({ ...bindings, [id]: e.key === 'Backspace' ? '' : next })
                    }}
                  >
                    {active === id ? 'Press a key…' : bindings[id] || 'Unbound'}
                  </button>
                </div>
              ))}
            </section>
          )
        )
      })}
      <p>Right-click to pin a comment. Right-drag to draw a route. Press ? for help or Esc to close.</p>
    </div>
  )
}
