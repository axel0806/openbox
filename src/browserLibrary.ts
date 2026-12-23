import { matchDetails, type Entry, type Match, type Library, type ResultRound } from './model'
import maps from './maps.json'

const sample: Entry = {
  id: 'example',
  name: 'Mirage · Example',
  source: 'Example',
  cached: true,
  size: 0,
  mtimeMs: 0,
}
const dbName = 'openbox-demos-v1'
async function transact<T>(
  write: boolean,
  action: (index: IDBObjectStore, files: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(dbName, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('index')
      req.result.createObjectStore('files')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['index', 'files'], write ? 'readwrite' : 'readonly')
      const req = action(tx.objectStore('index'), tx.objectStore('files'))
      tx.oncomplete = () => resolve(req.result)
      tx.onabort = () =>
        reject(
          tx.error?.name === 'QuotaExceededError'
            ? Error('Browser storage is full. Remove an old demo and retry.')
            : tx.error,
        )
    })
  } finally {
    db.close()
  }
}
export async function browserLibrary(): Promise<Library> {
  const demos: Entry[] = await transact(false, (index) => index.getAll())
  return {
    demos: [...demos.sort((a, b) => b.mtimeMs - a.mtimeMs), sample],
    plugin: false,
    recordings: [],
    sync: { configured: false, status: '' },
  }
}
export async function removeDemo(id: string) {
  await transact(true, (index, files) => {
    files.delete(id)
    return index.delete(id)
  })
}
export async function browserMatch(id: string): Promise<Match> {
  const blob: Blob =
    id === 'example'
      ? await (await fetch('./parser/example.bin')).blob()
      : await transact(false, (_, files) => files.get(id))
  if (!blob) throw Error('Demo unavailable. Import the original file again.')
  const game = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json()
  return { ...game, id }
}
type Result = {
  digest: string
  map: string
  skipped: number
  rounds: Uint8Array<ArrayBuffer>[]
  last: ResultRound
}
export async function importDemo(file: File, progress: (value: string) => void, signal: AbortSignal) {
  const suffix = /\.(dem|bz2|gz|zst)$/i.exec(file.name)?.[1].toLowerCase()
  if (!suffix) throw Error('Choose a DEM, BZ2, GZ or ZST recording. Use desktop for ZIP and RAR.')
  if (file.size > 2 ** 31) throw Error('Demo exceeds 2 GiB.')
  const header = String.fromCharCode(...new Uint8Array(await file.slice(0, 8).arrayBuffer()))
  const magic: Record<string, string> = {
    dem: 'PBDEMS2\0',
    bz2: 'BZh',
    gz: '\x1f\x8b',
    zst: '\x28\xb5\x2f\xfd',
  }
  if (!header.startsWith(magic[suffix])) throw Error('Invalid CS2 demo header.')
  if (suffix === 'dem' && file.size === 8)
    throw Error('Incomplete CS2 demo. Download the full recording and retry.')
  signal.throwIfAborted()
  progress('Starting parser')
  const worker = new Worker('./parser/read.js')
  let result: Result
  try {
    result = await new Promise<Result>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      worker.onerror = () => reject(Error('Parser unavailable. Reload the page and retry.'))
      worker.onmessage = ({ data }) => {
        if (data.error) reject(Error(data.error))
        else if (data.progress != null) progress('Parsing · ' + data.progress + '%')
        else resolve(data)
      }
      worker.postMessage(file)
    })
  } finally {
    worker.terminate()
  }
  const { digest, map, skipped, rounds } = result
  if (!Object.hasOwn(maps, map) || map === 'rush_001') throw Error('Radar unavailable for ' + map)
  const id = digest.slice(0, 20)
  const entry: Entry = {
    details: matchDetails(map, rounds.length, result.last),
    id,
    digest,
    name: file.name,
    source: 'This browser',
    mtimeMs: file.lastModified,
    size: file.size,
    cached: true,
  }
  progress('Saving ' + rounds.length + ' rounds locally')
  const raw = new Blob([
    '{"Map":',
    JSON.stringify(map),
    ',"VoiceSkipped":',
    String(skipped),
    ',"Rounds":[',
    ...rounds.flatMap((r, i) => (i ? [',', r] : [r])),
    ']}',
  ])
  const compressed = await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob()
  signal.throwIfAborted()
  await transact(true, (index, files) => {
    files.put(compressed, id)
    return index.put(entry, id)
  })
  return { entries: [entry] }
}
