export const localWeb = import.meta.env?.MODE === 'offline'
export const hosted = import.meta.env?.MODE === 'web'
export const unavailable = new Set([
  'Demo library',
  'Import demo',
  'Add match',
  'Voice comms',
  'Match prep',
  'Multi-view',
  'Open in CS2',
])
export function takeInvite() {
  if (!hosted) return ''
  const code = new URLSearchParams(location.hash.slice(1)).get('invite')
  if (!code) return ''
  history.replaceState(null, '', location.pathname)
  return /^[a-zA-Z0-9_-]{43}$/.test(code) ? code : ''
}
export async function browserCache<T>(key: string, value?: object | null): Promise<T> {
  const store = await caches.open('openbox-team-state')
  const path = '/state/' + encodeURIComponent(key)
  if (value === null) await store.delete(path)
  else if (value) await store.put(path, Response.json(value))
  else return (await (await store.match(path))?.json()) ?? {}
  return {} as T
}
