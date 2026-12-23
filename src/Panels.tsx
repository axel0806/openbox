import { localWeb } from './browser'
import { Collection } from './Library'
import { defaults, grenadeTypes, type Visibility } from './overlays'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CloudDownload, Skull, Upload, X, Plus, Users, Filter, SlidersHorizontal, Minus } from 'lucide-react'
import {
  type Round,
  read,
  save,
  clamp,
  anchorTime,
  type SyncPoint,
  type Entry,
  type Pin,
  type Library,
  type Match,
  type Frame,
  type Filters,
  clean,
  ct,
  tt,
  buy,
  money,
  item,
  matches,
  mapName,
} from './model'

export function Logo({ team }: { team: string }) {
  const slug = team.toLowerCase().match(/furia|spirit|vitality|g2/)?.[0]
  return slug ? (
    <img className={'logo ' + slug} alt={team} src={'./teams/' + slug + '.svg'} />
  ) : (
    <span className="team-code" title={team}>
      {team.slice(0, 3).toUpperCase()}
    </span>
  )
}
export function Gear({ name }: { name: string }) {
  return (
    <img
      alt={name}
      title={name}
      src={'./icons/' + item(name) + '.svg'}
      onError={(e) => {
        e.currentTarget.style.visibility = 'hidden'
      }}
      key={name}
    />
  )
}
export function Roster({
  isolate,
  activePlayers,
  r,
  f,
  side,
  selected,
  select,
  hovered,
  hoverPlayer,
}: {
  isolate: (i: number) => void
  r: Round
  activePlayers: number[]
  f: Frame
  side: number
  selected: number
  select: (i: number) => void
  hovered: number
  hoverPlayer: (i: number) => void
}) {
  const alive = f.P.filter((p, i) => Number(i >= r.CT) === side && p.HP > 0).length
  const key = 'rosterLayout' + side
  const defaults = { x: -1, y: -1, width: 0, mode: 'Gear', folded: false }
  const [layout, set] = useState(() => read(key, defaults))
  const [options, settings] = useState(false)
  const drag = useRef<{ x: number; y: number } | null>(null)
  function update(patch: Partial<typeof layout>) {
    const next = { ...layout, ...patch }
    set(next)
    save(key, next)
  }
  const label = side ? 'T' : 'CT'
  const placed = layout.x >= 0
  return (
    <section
      className={'roster ' + (side ? 'right' : 'left') + ' roster-' + layout.mode}
      style={
        {
          '--team': side ? tt : ct,
          width: layout.width || undefined,
          ...(placed && {
            left: layout.x * 100 + '%',
            right: 'auto',
            top: layout.y * 100 + '%',
            transform: 'translate(' + -layout.x * 100 + '%, ' + -layout.y * 100 + '%)',
          }),
        } as React.CSSProperties
      }
    >
      <header
        title="Drag to move · Double-click to reset"
        onDoubleClick={(e) => {
          if (!(e.target as Element).closest('button')) update(defaults)
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as Element).closest('button')) return
          const rect = e.currentTarget.parentElement!.getBoundingClientRect()
          drag.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!drag.current) return
          const panel = e.currentTarget.parentElement!
          const box = panel.parentElement!.getBoundingClientRect()
          set({
            ...layout,
            x: clamp((e.clientX - box.left - drag.current.x) / Math.max(1, box.width - panel.offsetWidth), 1),
            y: clamp(
              (e.clientY - box.top - drag.current.y) / Math.max(1, box.height - panel.offsetHeight),
              1,
            ),
          })
        }}
        onLostPointerCapture={() => {
          drag.current = null
          save(key, layout)
        }}
      >
        <span>{side ? 'T' : 'CT'}</span>
        <b>{r.Teams[side]}</b>
        <small>
          <Users size={14} />
          {alive}
        </small>
        <button title={label + ' panel settings'} aria-expanded={options} onClick={() => settings(!options)}>
          <SlidersHorizontal size={13} />
        </button>
        <button
          title={(layout.folded ? 'Expand ' : 'Collapse ') + label + ' roster'}
          onClick={() => {
            settings(false)
            update({ folded: !layout.folded })
          }}
        >
          {layout.folded ? <Plus size={14} /> : <Minus size={14} />}
        </button>
      </header>
      {options && (
        <div className="roster-options">
          <select
            aria-label={label + ' roster view'}
            value={layout.mode}
            onChange={(e) => update({ mode: e.target.value, folded: false })}
          >
            <option>Gear</option>
            <option>Compact</option>
            <option>Scoreboard</option>
          </select>
          <label>
            Width{' '}
            <input
              type="range"
              min="200"
              max="360"
              aria-label={label + ' roster width'}
              value={layout.width || 240}
              onChange={(e) => update({ width: +e.target.value })}
            />
          </label>
          <small>Double-click a player to isolate. Drag the header to move.</small>
          <button
            className="btn"
            onClick={() => {
              update(defaults)
              settings(false)
            }}
          >
            Reset panel
          </button>
        </div>
      )}
      {!layout.folded && (
        <>
          {f.P.map(
            (p, i) =>
              Number(i >= r.CT) === side && (
                <button
                  key={i}
                  className={
                    'player ' +
                    (hovered === i ? 'preview ' : '') +
                    (selected === i ? 'picked ' : '') +
                    (p.HP ? '' : 'out') +
                    (activePlayers.includes(i) ? ' live-speaker' : '')
                  }
                  onClick={() => select(i)}
                  onDoubleClick={() => isolate(i)}
                  title="Click to inspect · Double-click to isolate or restore"
                  aria-pressed={selected === i}
                  onPointerEnter={() => hoverPlayer(i)}
                  onPointerLeave={() => hoverPlayer(-1)}
                >
                  <div className="row">
                    <i>{(i + 1) % 10}</i>
                    <strong>{r.Players[i]}</strong>
                    {f.Carrier === r.Players[i] && <Gear name="C4" />}
                    <small>
                      {layout.mode === 'Scoreboard'
                        ? [p.Kills, p.Assists, p.Deaths].join(' / ')
                        : layout.mode === 'Compact'
                          ? p.HP + ' HP'
                          : money(p.Cash)}
                    </small>
                  </div>
                  <div className="gear">
                    {p.HP ? (
                      <>
                        <div className="gun">{p.Gun && <Gear name={p.Gun} />}</div>
                        <div className="items">
                          {p.Items?.map((s, k) => (
                            <Gear name={s} key={k} />
                          ))}
                        </div>
                        {p.Armor > 0 && <Gear name={p.Helmet ? 'helmet' : 'kevlar'} />}
                        <b>{p.HP}</b>
                      </>
                    ) : (
                      <>
                        <Skull size={15} />
                        <span>Eliminated</span>
                      </>
                    )}
                  </div>
                  <div className="health">
                    <div style={{ width: p.HP + '%' }} />
                  </div>
                </button>
              ),
          )}
          <footer>
            <span>{layout.mode === 'Scoreboard' ? 'K / A / D' : buy(r, side)}</span>
            <b>{money(r.Value[side])}</b>
          </footer>
        </>
      )}
    </section>
  )
}

export function Dialog({
  title,
  children,
  close,
  width = 460,
}: {
  title: string
  children: ReactNode
  close: () => void
  width?: number
}) {
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const node = panel.current!
    if (!node.getClientRects().length) return
    const prev = document.activeElement as HTMLElement
    if (!node.contains(prev)) node.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const items = Array.from(
        node.querySelectorAll<HTMLElement>(
          'button:not(:disabled),[href],input:not(:disabled),select,textarea,summary,[tabindex="0"]',
        ),
      ).filter((el) => el.getClientRects().length)
      if (!items.length) return
      const edge = e.shiftKey ? items[0] : items.at(-1),
        target = e.shiftKey ? items.at(-1) : items[0]
      if (edge === document.activeElement || !node.contains(document.activeElement)) {
        e.preventDefault()
        target?.focus()
      }
    }
    document.addEventListener('keydown', trap)
    return () => {
      document.removeEventListener('keydown', trap)
      prev?.focus({ preventScroll: true })
    }
  }, [title])
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={panel}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width }}
      >
        <header>
          <h2>{title}</h2>
          <button className="icon" title="Close" onClick={close}>
            <X size={19} />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}
export function LibraryPanel({
  recovery,
  lib,
  current,
  open,
  upload,
  compare,
}: {
  recovery: () => void
  lib: Library
  current: string
  open: (d: Entry, pin?: Pin) => void
  upload: (f: File[]) => void
  compare: boolean
}) {
  return (
    <div className="stack">
      {!compare && (
        <label
          className="drop"
          tabIndex={0}
          role="button"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              e.currentTarget.querySelector('input')?.click()
            }
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            upload([...e.dataTransfer.files])
          }}
        >
          <Upload />
          <b>Drop demos here or browse</b>
          <span>
            {localWeb
              ? 'DEM, BZ2, GZ or ZST · Saved in this browser only'
              : 'DEM, GZ, RAR, ZIP, BZ2 or ZST · 2 GB per demo'}
          </span>
          <input
            type="file"
            accept={localWeb ? '.dem,.bz2,.gz,.zst' : '.dem,.gz,.rar,.zst,.zip,.bz2'}
            multiple
            hidden
            onChange={(e) => {
              upload([...(e.target.files || [])])
              e.target.value = ''
            }}
          />
        </label>
      )}
      {compare && (
        <p>Add a match on the same map to compare rounds. Playback aligns at the end of freeze time.</p>
      )}
      <Collection {...{ lib, current, open, compare, recovery }} />
      {!localWeb && !compare && (
        <details>
          <summary>
            <CloudDownload size={17} />
            Automatic imports · FACEIT & ESEA
          </summary>
          <p>
            CS2 and its replays folder refresh automatically. Save downloaded demos there or point DEMO_DIR at
            a folder of extracted demos.
          </p>
          <p>
            {lib.sync.configured
              ? lib.sync.status
              : 'For account sync, configure FACEIT_API_KEY, FACEIT_DOWNLOAD_TOKEN and FACEIT_PLAYER_ID on the local server. A Downloads API grant is required.'}
          </p>
        </details>
      )}
    </div>
  )
}
export function FilterPanel({
  games,
  initial,
  apply,
}: {
  games: Match[]
  initial: Filters
  apply: (f: Filters) => void
}) {
  const [history, update] = useState({ forms: [initial], index: 0 })
  const form = history.forms[history.index]
  function set(next: Filters) {
    const forms = [...history.forms.slice(0, history.index + 1), next].slice(-60)
    update({ forms, index: forms.length - 1 })
  }
  function step(delta: number) {
    update((h) => ({ ...h, index: Math.max(0, Math.min(h.index + delta, h.forms.length - 1)) }))
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || !['z', 'y'].includes(e.key.toLowerCase())) return
      e.preventDefault()
      step(e.shiftKey || e.key.toLowerCase() === 'y' ? 1 : -1)
    }
    document.addEventListener('keydown', handle)
    return () => document.removeEventListener('keydown', handle)
  }, [])
  const all = games.flatMap((m) => m.Rounds)
  const options = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort()
  const buys = ['Pistol', 'Eco', 'Force buy', 'Half buy', 'Full buy']
  const fields: [keyof Filters, string, string[]][] = [
    ['team', 'Team', options(all.flatMap((r) => r.Teams))],
    ['side', 'Side', ['CT', 'T']],
    ['own', 'Team economy', buys],
    ['enemy', 'Enemy economy', buys],
    ['player', 'Player', options(all.flatMap((r) => r.Players))],
    ['gun', 'Weapon', options(all.flatMap((r) => r.Frames[0].P.map((p) => p.Gun)))],
    ['result', 'Round result', ['Win', 'Loss']],
    ['opening', 'Opening duel', ['Won', 'Lost']],
    ['awps', 'Team AWPs', ['0', '1', '2+', '2', '3', '4', '5']],
    ['enemyAwps', 'Enemy AWPs', ['0', '1', '2+', '2', '3', '4', '5']],
    ['site', 'Bomb plant', ['A', 'B', 'No plant']],
    ['checkpoint', 'Count players at', ['First duel', 'Plant', '15s', '30s', '45s', '60s', '90s']],
    ['alive', 'Team alive', ['1', '2', '3', '4', '5']],
    ['against', 'Enemy alive', ['1', '2', '3', '4', '5']],
    ['advantage', 'Player advantage', ['Ahead', 'Even', 'Behind']],
  ]
  const count = all.filter((r) => matches(r, form)).length
  const [preview, previewField] = useState<keyof Filters>()
  function countFor(id: keyof Filters, value: string) {
    const next = { ...form, [id]: value }
    return all.filter((r) => matches(r, next)).length
  }
  return (
    <div className="stack">
      <div className="fields advancedFilters">
        {fields.map(([id, label, values]) => (
          <label key={id}>
            {label}
            <select
              aria-label={label}
              onFocus={() => previewField(id)}
              onBlur={() => previewField(undefined)}
              value={form[id]}
              onChange={(e) => set({ ...form, [id]: e.target.value })}
            >
              <option value="">Any</option>
              {values.map((v) => {
                const total = preview === id ? countFor(id, v) : undefined
                return (
                  <option key={v} value={v}>
                    {v}
                    {total === undefined ? '' : total === 0 ? ' · No rounds' : ' · ' + total}
                  </option>
                )
              })}
            </select>
          </label>
        ))}
      </div>
      <p>Equipment at freeze end · Eco under $6k, force under $13k, half under $20k, full from $20k.</p>
      <div className="actions">
        <button
          className="btn"
          disabled={!history.index}
          title="Undo filter (Ctrl+Z)"
          onClick={() => step(-1)}
        >
          Undo
        </button>
        <button
          className="btn"
          disabled={history.index === history.forms.length - 1}
          title="Redo filter (Ctrl+Shift+Z)"
          onClick={() => step(1)}
        >
          Redo
        </button>
        <button className="btn" onClick={() => set(clean)}>
          Reset
        </button>
        <button className="btn primary" disabled={!count} onClick={() => apply(form)}>
          <Filter size={15} />
          Show {count} rounds
        </button>
      </div>
    </div>
  )
}
export function MultiPanel({
  visibility,
  setVisibility,
  utility,
  clearSolo,
  current,
  syncPoint,
  align,
  side,
  restrict,
  available,
  selectAll,
  jump,
  games,
  filters,
  toggle,
  active,
  add,
  done,
  remove,
}: {
  visibility: Visibility
  setVisibility: (v: Visibility) => void
  utility: boolean
  clearSolo: () => void
  games: Match[]
  filters: Filters
  toggle: (key: string) => void
  current: string
  syncPoint: SyncPoint
  align: (mode: SyncPoint) => void
  side: string
  restrict: (side: string) => void
  available: number
  selectAll: (keys: string[]) => void
  jump: () => void
  active: string[]
  add: () => void
  done: () => void
  remove: (id: string) => void
}) {
  const candidates = games.flatMap((m) => m.Rounds.map((r, j) => ({ r, key: m.id + '/' + j })))
  const reference = candidates.find((c) => c.key === current)!.r
  const names = [
    ...new Set(candidates.filter((c) => active.includes(c.key)).flatMap((c) => c.r.Players)),
  ].sort()
  function toggleChoice(key: 'players' | 'grenades', value: string) {
    if (key === 'players') clearSolo()
    const list = visibility[key]
    setVisibility({
      ...visibility,
      [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
    })
  }
  return (
    <div className="stack">
      <p>
        Compare {mapName(games[0].Map)} rounds against the current round. Overlays disappear outside their
        recorded time. Ctrl-drag on the radar to select visible overlay players or grenades. Hold Shift as
        well to add rounds.
      </p>
      <label className="setting">
        Synchronize at
        <select value={syncPoint} onChange={(e) => align(e.target.value as SyncPoint)}>
          {Object.entries({
            Start: 'Round start',
            Kill: 'First enemy kill',
            Plant: 'Bomb plant',
            Utility: 'First throw',
          }).map(([v, label]) => (
            <option key={v} value={v} disabled={anchorTime(reference, v as SyncPoint) === undefined}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="setting">
        Overlay players
        <select value={side} onChange={(e) => restrict(e.target.value)}>
          <option value="">Both sides</option>
          <option value="CT">CT only</option>
          <option value="T">T only</option>
        </select>
      </label>
      <details className="multi-choices">
        <summary>
          Overlay details ·{' '}
          {visibility.dots
            ? visibility.players.length
              ? visibility.players.length + ' players'
              : 'All players'
            : 'Players hidden'}{' '}
          · {utility ? visibility.grenades.length + ' grenade types' : 'Utility hidden'}
        </summary>
        <div>
          <label>
            <input
              type="checkbox"
              checked={visibility.dots}
              onChange={() => setVisibility({ ...visibility, dots: !visibility.dots })}
            />
            Player dots
          </label>
          {grenadeTypes.map((v) => (
            <label key={v}>
              <input
                type="checkbox"
                disabled={!utility}
                checked={utility && visibility.grenades.includes(v)}
                onChange={() => toggleChoice('grenades', v)}
              />
              {v}
            </label>
          ))}
        </div>
        {!utility && <p>Enable utility in Map layers to compare throws.</p>}
        <p>Limit dots and throws to specific players. Leave everyone unchecked to include all.</p>
        <div>
          {[...new Set([...names, ...visibility.players])].map((v) => (
            <label key={v}>
              <input
                type="checkbox"
                checked={visibility.players.includes(v)}
                onChange={() => toggleChoice('players', v)}
              />
              {v}
            </label>
          ))}
        </div>
        <button
          className="btn"
          onClick={() => {
            setVisibility(defaults)
            clearSolo()
          }}
        >
          Reset overlay details
        </button>
      </details>
      <div className="actions">
        <button
          className="btn"
          onClick={() =>
            selectAll(
              candidates
                .filter(
                  (c) =>
                    c.key !== current && matches(c.r, filters) && anchorTime(c.r, syncPoint) !== undefined,
                )
                .map((c) => c.key),
            )
          }
        >
          All eligible
        </button>
        <button className="btn" onClick={() => selectAll([])}>
          Clear
        </button>
        {syncPoint !== 'Start' && (
          <button className="btn" disabled={!available} onClick={jump}>
            Jump to −3s
          </button>
        )}
      </div>
      {anchorTime(reference, syncPoint) === undefined ? (
        <p>Current round lacks this event. Choose another sync point.</p>
      ) : (
        available < active.length && <p>{active.length - available} selected rounds lack this event.</p>
      )}
      {games.map((m, i) => (
        <div key={m.id}>
          <div className="row">
            <b>{m.Rounds[0].Teams.join(' vs ')}</b>
            {i > 0 && (
              <button title="Remove match" className="icon" onClick={() => remove(m.id)}>
                <X size={16} />
              </button>
            )}
          </div>
          <div className="gridrounds">
            {m.Rounds.map((r, j) => (
              <button
                key={j}
                className={active.includes(m.id + '/' + j) ? 'on' : ''}
                title={current === m.id + '/' + j ? 'Current round' : 'Round ' + (j + 1)}
                disabled={
                  !matches(r, filters) ||
                  current === m.id + '/' + j ||
                  (!active.includes(m.id + '/' + j) && anchorTime(r, syncPoint) === undefined)
                }
                onClick={() => toggle(m.id + '/' + j)}
              >
                {j + 1}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="actions">
        <button className="btn" onClick={add}>
          <Plus size={16} />
          Add match
        </button>
        <button className="btn primary" onClick={done}>
          View {available} overlays
        </button>
      </div>
    </div>
  )
}
