import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:net'
import { chromium } from 'playwright'

const dir = await mkdtemp(join(tmpdir(), 'openbox-portable-'))
const root = join(dir, 'Openbox')
let browser, server
try {
  const archive = resolve(process.env.OPENBOX_TEST_ZIP || 'release/Openbox-Monochrome-Windows-x64.zip')
  execFileSync('tar.exe', ['-xf', archive, '-C', dir], {
    windowsHide: true,
  })
  assert.ok(!(await readdir(root)).includes('.data'))
  const portReservation = createServer()
  portReservation.listen(0, '127.0.0.1')
  await once(portReservation, 'listening')
  const port = portReservation.address().port
  await new Promise((resolve) => portReservation.close(resolve))
  const address = 'http://127.0.0.1:' + port
  const env = {
    ...process.env,
    PATH: join(process.env.SystemRoot, 'System32'),
    PORT: String(port),
    CS2_DIR: join(dir, 'cs2'),
    DEMO_DIR: join(dir, 'extra'),
    LOCALAPPDATA: join(dir, 'local'),
    FACEIT_API_KEY: '',
    FACEIT_DOWNLOAD_TOKEN: '',
    FACEIT_PLAYER_ID: '',
  }
  server = spawn(join(root, 'runtime/node.exe'), ['server/index.mjs'], {
    cwd: root,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Portable server did not start')
    }),
  ])
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  const first = await browser.newPage()
  first.setDefaultTimeout(10000)
  await first.addInitScript(() =>
    localStorage.setItem(
      'ob:pins',
      JSON.stringify({ example: [{ round: 5, id: 'test', time: 4, x: 200, y: 200, text: 'Legacy note' }] }),
    ),
  )
  await first.goto(address)
  await first.getByTitle('Legacy note', { exact: true }).first().waitFor()
  await first.getByRole('button', { name: 'Voice comms', exact: true }).click()
  const wav = Buffer.alloc(16044)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(16000, 40)
  await first
    .locator('.ob-voice input[type=file]')
    .setInputFiles({ name: 'review.wav', mimeType: 'audio/wav', buffer: wav })
  await first.getByText('review.wav', { exact: true }).waitFor()
  await first.locator('.wave path').waitFor()
  await first.getByRole('button', { name: '+100 ms' }).click()
  assert.equal(await first.getByLabel('Recording time (seconds)').inputValue(), '0.1')
  await first.getByRole('button', { name: 'Listen', exact: true }).click()
  await first.getByRole('button', { name: 'Stop', exact: true }).click()
  await first.getByRole('button', { name: 'Sync here' }).click()
  await first.locator('.ob-voice[aria-busy=false]').waitFor()
  await first.context().close()
  const clean = await browser.newPage()
  await clean.addInitScript(() => {
    const NativeAudio = window.Audio
    window.Audio = class extends NativeAudio {
      constructor(...args) {
        super(...args)
        this.addEventListener('playing', () => (window.openboxTestPlayback = true))
      }
    }
  })
  clean.setDefaultTimeout(10000)
  await clean.goto(address)
  await clean.getByTitle('Legacy note', { exact: true }).first().waitFor()
  await clean.getByRole('button', { name: 'Voice comms', exact: true }).click()
  await clean.getByText('review.wav', { exact: true }).waitFor()
  assert.equal(await clean.getByLabel('Recording time (seconds)').inputValue(), '0.1')
  await clean.keyboard.press('Escape')
  await clean.getByTitle('Play (Space)', { exact: true }).click()
  await clean.waitForFunction(() => window.openboxTestPlayback === true)
  await clean.getByRole('button', { name: 'Voice comms', exact: true }).click()
  await clean.getByLabel('Remove recording').click()
  await clean.getByText('review.wav', { exact: true }).waitFor({ state: 'hidden' })
  if (process.env.OPENBOX_TEST_DEMO) {
    const response = await fetch(address + '/api/upload?name=test.dem', {
      method: 'POST',
      headers: { 'X-Openbox': '1' },
      body: (await import('node:fs')).createReadStream(process.env.OPENBOX_TEST_DEMO),
      duplex: 'half',
    })
    assert.ok(response.ok)
    const { id } = await response.json()
    await clean.keyboard.press('Escape')
    await clean.getByRole('button', { name: 'Demo library', exact: true }).click()
    await clean.getByRole('button', { name: 'Index 1 demo', exact: true }).click()
    const indexed = clean.locator('.lib-open').filter({ hasText: 'Imported' })
    await indexed.locator('strong').filter({ hasText: /\d+–\d+/ }).waitFor({ timeout: 90000 })
    await clean.getByRole('button', { name: /Recently opened/ }).click()
    assert.equal(await indexed.count(), 0)
    await clean.keyboard.press('Escape')
    const match = await fetch(address + '/api/demo?id=' + id)
    const data = await match.json()
    assert.ok(data.Rounds.length)
    if (process.env.OPENBOX_TEST_RATING) {
      const first = data.Rounds[0]
      assert.equal(first.Ratings.length, 10)
      for (const r of data.Rounds) {
        assert.equal(r.Impact.length, 10)
        assert.ok(Math.abs(r.Impact.reduce((sum, s) => sum + s.Swing, 0)) < 1e-6)
      }
      first.IDs.forEach((id, i) => {
        const swings = data.Rounds.map(r => r.Impact[r.IDs.indexOf(id)].Swing)
        const mean = swings.reduce((a, b) => a + b, 0) / swings.length
        assert.ok(Math.abs(mean - first.Ratings[i].All.Swing) < 1e-6)
      })
    }
    if (process.env.OPENBOX_TEST_VOICE) {
      assert.equal(data.Rounds[0].Voice.length, 100)
      assert.equal(data.Rounds[0].Voice[0].P, 0)
      assert.ok(Math.abs(data.Rounds[0].Voice[0].T - 5.3) < 0.03)
      await clean.addInitScript(() => {
        const start = AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start = function (...args) {
          if (this.buffer.getChannelData(0).some((sample) => Math.abs(sample) > 0.001)) window.started = true
          return start.apply(this, args)
        }
      })
      await clean.evaluate((id) => localStorage.setItem('ob:last', JSON.stringify(id)), id)
      await clean.reload()
      await clean.getByRole('button', { name: 'Voice comms', exact: true }).click()
      await clean.getByRole('button', { name: 'Enable voice' }).click()
      await clean.locator('.calls button').first().click()
      await clean.waitForFunction(() => window.started)
      console.log('Verified embedded Opus from DEM through packaged browser playback')
    }
  }
  console.log('Portable build passed clean-profile recovery and audio checks')
  if (process.env.OPENBOX_TEST_TEAMS) {
    process.env.OPENBOX_URL = address
    await import('./teams-browser.mjs')
  }
  if (process.env.OPENBOX_TEST_VIEWER) {
    process.env.OPENBOX_URL = address
    await import('./viewer.mjs')
  }
} finally {
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    await once(server, 'close')
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 5 })
}
