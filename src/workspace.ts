import { localWeb, hosted } from './browser.ts'
export type Workspace = Record<string, Record<string, unknown>>
export type Revision = { rev: number; created: number; size: number }
export type CatalogItem = {
  favorite?: boolean
  folder?: string
  tags?: string[]
  map?: string
  teams?: string[]
  rounds?: number
  score?: number[]
  lastOpened?: number
}
export type Catalog = Record<string, CatalogItem>
const keys = ['pins', 'drawings', 'playlists', 'strats', 'catalog', 'prep']
let data: Workspace = {},
  rev = 0,
  dirty = false,
  problem = '',
  saving: Promise<void> | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((f) => f())
export function subscribe(f: () => void) {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}
export function status() {
  return problem || (dirty ? 'Saving…' : 'Saved locally')
}
export function snapshot() {
  return data
}
export function stored(k: string) {
  return keys.includes(k)
}
export function legacy() {
  const result: Workspace = {}
  for (const key of keys) {
    const raw = localStorage.getItem(key === 'strats' ? 'openbox.stratbook.v1' : 'ob:' + key)
    if (raw) result[key] = JSON.parse(raw)
  }
  return result
}
export async function inspect(
  revision?: number,
): Promise<{ data: Workspace; rev: number; history: Revision[] }> {
  if (localWeb || hosted)
    return { ...JSON.parse(localStorage.getItem('ob:web-workspace') || '{"rev":0,"data":{}}'), history: [] }
  const response = await fetch('/api/workspace' + (revision ? '?id=' + revision : ''), { cache: 'no-store' })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || 'Workspace unavailable')
  return result
}
export async function init() {
  const result = await inspect()
  data = result.data
  rev = result.rev
  window.addEventListener('beforeunload', (event) => {
    if (dirty) {
      event.preventDefault()
      event.returnValue = true
    }
  })
}
async function send(next: Workspace) {
  if (localWeb || hosted) {
    const current = JSON.parse(localStorage.getItem('ob:web-workspace') || '{"rev":0}')
    if (current.rev !== rev)
      throw Error('Workspace changed in another tab. Export your edits before reloading.')
    localStorage.setItem('ob:web-workspace', JSON.stringify({ rev: rev + 1, data: next }))
    rev++
    return
  }
  const res = await fetch('/api/workspace', {
    method: 'POST',
    headers: { 'X-Openbox': '1' },
    body: JSON.stringify({ rev, data: next }),
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'Workspace write failed.')
  rev = result.rev
}
export function flush() {
  if (saving) return saving
  problem = ''
  saving = (async () => {
    while (dirty) {
      const next = data
      await send(next)
      if (next === data) dirty = false
    }
  })()
    .catch((e) => {
      problem = e.message || 'Unable to save.'
    })
    .finally(() => {
      saving = undefined
      emit()
    })
  return saving
}
export function persist(key: string, value: unknown) {
  if (!stored(key)) throw Error('Unknown workspace record')
  data = { ...data, [key]: value as Record<string, unknown> }
  dirty = true
  void flush()
  emit()
}
export async function seed(initial: Workspace) {
  if (rev || !Object.keys(initial).length) return
  await send(initial)
  data = initial
}
export async function replace(next: Workspace) {
  await flush()
  if (dirty) throw Error(problem)
  await send(next)
  data = next
  location.reload()
}
export function exportWorkspace() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ openbox: 1, data })], { type: 'application/json' }))
  a.download = 'openbox-workspace-' + new Date().toISOString().slice(0, 10) + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
