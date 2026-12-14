import { existsSync } from 'node:fs'
import { join } from 'node:path'

const { FACEIT_API_KEY, FACEIT_DOWNLOAD_TOKEN, FACEIT_PLAYER_ID } = process.env
export const sync = {
  configured: !!(FACEIT_API_KEY && FACEIT_DOWNLOAD_TOKEN && FACEIT_PLAYER_ID),
  status: 'Disabled',
}
async function api(path, token = FACEIT_API_KEY, body) {
  const res = await fetch('https://open.faceit.com/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) throw Error('FACEIT returned ' + res.status + ' for ' + path.split('/')[0])
  return res.json()
}
export function autoSync(dir, store) {
  if (!sync.configured) return
  async function poll() {
    try {
      sync.status = 'Checking history'
      const history = await api(
        'data/v4/players/' + encodeURIComponent(FACEIT_PLAYER_ID) + '/history?game=cs2&limit=10',
      )
      for (const game of history.items) {
        const id = game.match_id
        if (!/^[a-z0-9-]+$/i.test(id)) continue
        const info = await api('data/v4/matches/' + id)
        for (const [index, url] of (info.demo_url || []).entries()) {
          const file = join(
            dir,
            (/esea/i.test(info.competition_name) ? 'ESEA' : 'FACEIT') + '-' + id + '-' + index + '.dem',
          )
          if (existsSync(file)) continue
          const { payload } = await api('download/v2/demos/download', FACEIT_DOWNLOAD_TOKEN, {
            resource_url: url,
          })
          const result = await fetch(payload.download_url, { signal: AbortSignal.timeout(300000) })
          if (!result.ok) throw Error('Demo download failed (' + result.status + ')')
          await store(result.body, file, new URL(url).pathname)
        }
      }
      sync.status = 'Last checked ' + new Date().toLocaleTimeString()
    } catch (err) {
      sync.status = err.message
    }
    setTimeout(poll, 15 * 60 * 1000).unref()
  }
  poll()
}
