import { useEffect, useRef, useState } from 'react'
import { MessageSquarePlus, Pencil, Play, Trash2, Users } from 'lucide-react'
import { clock, matchingComments, type Pin, type Vec } from './model'

type Props = {
  notes: Pin[]
  round: number
  focus: Vec | null
  update: (notes: Pin[]) => void
  start: () => void
  jump: (p: Pin) => void
  share: (p: Pin) => void
  review: (notes: Pin[]) => void
}

export default function Comments({ notes, round, focus, update, start, jump, share, review }: Props) {
  const [query, search] = useState('')
  const [current, limit] = useState(false)
  const [editing, edit] = useState('')
  const [removed, undo] = useState<Pin[]>([])
  const active = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus) {
      search('')
      limit(false)
    }
  }, [focus])
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [focus, current, query])
  const terms = query.toLowerCase().trim().split(/\s+/)
  const visible = matchingComments(notes, terms).filter((p) => !current || p.round === round)
  return (
    <div className="stack">
      <button className="btn primary" onClick={start}>
        <MessageSquarePlus size={16} /> Pin a comment on the map
      </button>
      {notes.length > 0 && (
        <>
          <label className="search">
            <input
              type="search"
              disabled={!!editing}
              aria-label="Search comments"
              placeholder="Search comments, R6 or 0:15"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="row">
            <label>
              <input
                type="checkbox"
                disabled={!!editing}
                checked={current}
                onChange={(e) => limit(e.target.checked)}
              />{' '}
              Round {round + 1} only
            </label>
            <button className="btn" disabled={!visible.length || !!editing} onClick={() => review(visible)}>
              <Play size={14} /> Review {visible.length} {visible.length === 1 ? 'comment' : 'comments'}
            </button>
          </div>
        </>
      )}
      {removed.length > 0 && (
        <div className="row">
          <small>Comment removed</small>
          <button
            className="btn"
            onClick={() => {
              update([...notes, removed[removed.length - 1]])
              undo(removed.slice(0, -1))
            }}
          >
            Undo delete
          </button>
        </div>
      )}
      {!notes.length && (
        <p>No comments on this demo yet. Right-click the radar to leave a note at the current time.</p>
      )}
      {!!notes.length && !visible.length && <p>No matching comments.</p>}
      {visible.map((p) => {
        const selected = focus && p.round === round && focus[0] === p.x && focus[1] === p.y
        if (editing === p.id)
          return (
            <form
              className="stack"
              key={p.id}
              onSubmit={(event) => {
                event.preventDefault()
                const text = String(new FormData(event.currentTarget).get('note')).trim()
                if (!text) return
                update(notes.map((item) => (item.id === p.id ? { ...item, text } : item)))
                edit('')
                search('')
              }}
            >
              <textarea
                autoFocus
                aria-label="Edit comment text"
                name="note"
                maxLength={1500}
                defaultValue={p.text}
                required
              />
              <div className="row">
                <button className="btn" type="button" onClick={() => edit('')}>
                  Cancel
                </button>
                <button className="btn primary">Save changes</button>
              </div>
            </form>
          )
        return (
          <div
            key={p.id}
            ref={selected ? active : undefined}
            className={selected ? 'noteRow pinned' : 'noteRow'}
          >
            <button onClick={() => jump(p)}>
              <small>
                Round {p.round + 1} · {clock(p.time)}
                {p.lower && ' · Lower'}
              </small>
              {p.text}
            </button>
            <button title="Edit comment" disabled={!!editing} className="icon" onClick={() => edit(p.id)}>
              <Pencil size={15} />
            </button>
            <button title="Share comment with team" className="icon" onClick={() => share(p)}>
              <Users size={15} />
            </button>
            <button
              title="Delete comment"
              className="icon"
              onClick={() => {
                undo([...removed, p])
                update(notes.filter((item) => item.id !== p.id))
              }}
            >
              <Trash2 />
            </button>
          </div>
        )
      })}
    </div>
  )
}
