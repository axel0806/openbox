import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'

export function openWorkspace(filename) {
  const db = new DatabaseSync(filename)
  db.exec(`PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS media (signature TEXT PRIMARY KEY, digest TEXT NOT NULL, id TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS by_content ON media(digest);
    CREATE TABLE IF NOT EXISTS voice (id TEXT PRIMARY KEY, file TEXT, meta TEXT);
    CREATE TABLE IF NOT EXISTS revisions (rev INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS team_cache(scope TEXT PRIMARY KEY, body TEXT NOT NULL);
    PRAGMA user_version=1;`)
  const lookup = db.prepare('SELECT id,digest FROM media WHERE signature=?')
  const original = db.prepare('SELECT id FROM media WHERE digest=? ORDER BY rowid LIMIT 1')
  const insert = db.prepare('INSERT OR IGNORE INTO media VALUES (?,?,?)')
  const current = db.prepare('SELECT rev,created,body FROM revisions ORDER BY rev DESC LIMIT 1')
  const history = db.prepare(
    'SELECT rev,created,length(body) AS size FROM revisions ORDER BY rev DESC LIMIT 26',
  )
  const signature = (path, stat) => JSON.stringify([path, stat.size, stat.mtimeMs, stat.ctimeMs, stat.ino])
  return {
    async teamCache(req) {
      let size = 0
      const chunks = []
      for await (const buf of req) {
        if ((size += buf.length) > 32 * 1024 * 1024) throw Error('Project cache exceeds 32 MB.')
        chunks.push(buf)
      }
      const { scope, value } = JSON.parse(Buffer.concat(chunks).toString())
      if (typeof scope !== 'string' || scope.length > 512 || !scope.startsWith('team:'))
        throw Error('Invalid team scope')
      if (value === undefined)
        return JSON.parse(db.prepare('SELECT body FROM team_cache WHERE scope=?').get(scope)?.body || '{}')
      if (value === null) db.prepare('DELETE FROM team_cache WHERE scope=?').run(scope)
      else {
        if (!Array.isArray(value.pending) || typeof value.project !== 'string')
          throw Error('Invalid team state')
        db.prepare('INSERT OR REPLACE INTO team_cache VALUES(?,?)').run(scope, JSON.stringify(value))
      }
      return {}
    },
    digest(id) {
      return db.prepare('SELECT digest FROM media WHERE id=? LIMIT 1').get(id)?.digest
    },
    voice(id) {
      return db.prepare('SELECT * FROM voice WHERE id=?').get(id)
    },
    setVoice(id, file, meta) {
      db.prepare('INSERT OR REPLACE INTO voice VALUES (?,?,?)').run(id, file, JSON.stringify(meta))
    },
    async identify(path, stat, legacy, useDigest) {
      const sig = signature(path, stat)
      const known = lookup.get(sig)
      if (known) return known.id
      const hash = createHash('sha256')
      for await (const chunk of createReadStream(path)) hash.update(chunk)
      if (signature(path, statSync(path)) !== sig)
        throw Object.assign(Error('Demo is still changing. Try again after recording stops.'), {
          code: 'CHANGING',
        })
      const digest = hash.digest('hex')
      const id =
        original.get(digest)?.id ??
        (useDigest || db.prepare('SELECT 1 FROM media WHERE id=?').get(legacy) ? digest.slice(0, 20) : legacy)
      insert.run(sig, digest, id)
      return id
    },
    read(rev) {
      const row = rev ? db.prepare('SELECT * FROM revisions WHERE rev=?').get(rev) : current.get()
      if (rev && !row) throw Error('Recovery point unavailable.')
      return { rev: row?.rev ?? 0, data: row ? JSON.parse(row.body) : {}, history: history.all() }
    },
    async save(req) {
      let size = 0
      const chunks = []
      for await (const buf of req) {
        size += buf.length
        if (size > 24 * 1024 * 1024) throw Error('Workspace exceeds 24 MB.')
        chunks.push(buf)
      }
      const { rev, data } = JSON.parse(Buffer.concat(chunks).toString())
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        Object.entries(data).some(
          ([k, v]) =>
            !['pins', 'drawings', 'playlists', 'strats', 'catalog', 'prep'].includes(k) ||
            !v ||
            typeof v !== 'object' ||
            Array.isArray(v),
        )
      )
        throw Error('Invalid workspace.')
      const body = JSON.stringify(data)
      db.exec('BEGIN IMMEDIATE')
      try {
        const prev = current.get()
        if ((prev?.rev ?? 0) !== rev)
          throw Error('Another tab changed this workspace. Export your edits before reloading.')
        if (body !== prev?.body) {
          db.prepare('INSERT INTO revisions(created,body) VALUES (?,?)').run(Date.now(), body)
          db.exec(
            'DELETE FROM revisions WHERE rev NOT IN (SELECT rev FROM revisions ORDER BY rev DESC LIMIT 26)',
          )
        }
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
      return { rev: current.get().rev }
    },
  }
}
