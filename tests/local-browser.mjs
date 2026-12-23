import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync, zstdCompressSync } from 'node:zlib'
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const url = process.env.OPENBOX_LOCAL_URL || 'http://127.0.0.1:5317/viewer/'
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.on('request', (r) => {
    if (new URL(r.url()).origin !== new URL(url).origin || r.url().includes('/api/') || r.method() !== 'GET')
      errors.push(r.url())
  })
  p.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url())
  })
  const btn = (name) => p.getByRole('button', { name, exact: true })
  await p.goto(url)
  await btn('Import demo').waitFor({ timeout: 10000 })
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await p.reload()
  await btn('Import demo').waitFor()
  if (process.env.OPENBOX_CAPTURE) await p.screenshot({ path: '.work/preview.png' })
  await btn('Match prep').click()
  await p.getByLabel('File modified').selectOption('14')
  await btn('Playbook').click()
  await p.locator('.prep-cuts button:enabled').first().waitFor()
  await btn('Positions').click()
  await btn('1:25–1:10').click()
  await p.locator('.prep-places button:enabled').first().click()
  await p.locator('.prep-split.evidence').first().waitFor()
  await p.keyboard.press('Escape')
  await p.context().setOffline(true)
  await btn('Demo library').click()
  await p.getByLabel('File modified').selectOption('14')
  await p.getByText('No matching demos').waitFor()
  await btn('Reset filters').click()
  assert.equal(await p.locator('.lib-item').count(), 1)
  await p.keyboard.press('Escape')
  await btn('Import demo').click()
  const input = p.locator('input[accept=".dem,.bz2,.gz,.zst"]')
  await input.setInputFiles({
    name: 'invalid.dem',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad'),
  })
  await p.getByText(/Invalid CS2 demo header/).waitFor()
  await input.setInputFiles({
    name: 'truncated.dem',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('PBDEMS2\0'),
  })
  await p.getByText(/Incomplete CS2 demo/).waitFor()
  for (const [extension, compress] of [
    ['gz', gzipSync],
    ['zst', zstdCompressSync],
  ]) {
    await input.setInputFiles({
      name: 'invalid.dem.' + extension,
      mimeType: 'application/octet-stream',
      buffer: compress(Buffer.from('not a demo')),
    })
    await p.getByText(new RegExp('invalid.dem.' + extension + ' .*Choose a single recording')).waitFor()
  }
  if (process.env.OPENBOX_TEST_DEMO) {
    const raw = await readFile(process.env.OPENBOX_TEST_DEMO)
    const expected = createHash('sha256').update(raw).digest('hex').slice(0, 20)
    const dir = await mkdtemp(join(tmpdir(), 'openbox-formats-'))
    try {
      const gz = join(dir, 'match.dem.gz')
      const zst = join(dir, 'match.dem.ZST')
      await writeFile(gz, gzipSync(raw, { level: 1 }))
      await writeFile(zst, zstdCompressSync(raw))
      const bad = join(dir, 'broken.dem')
      await writeFile(bad, 'bad')
      await input.setInputFiles([bad, gz])
      await p.getByText('1 match in library · 1 failed').waitFor({ timeout: 90000 })
      await p
        .locator('.import-errors')
        .getByText(/broken.dem/)
        .waitFor()
      assert.match(await p.locator('.list button').filter({ hasText: 'match.dem.gz' }).innerText(), /\d+–\d+/)
      assert.notEqual(await p.evaluate(() => localStorage.getItem('ob:last')), JSON.stringify(expected))
      await p.keyboard.press('Escape')
      await btn('Demo library').click()
      const imported = p.locator('.lib-open').filter({ hasText: 'This browser' })
      const team = (await imported.locator('strong').innerText()).split(/\d+–\d+/)[0].trim()
      await p.getByLabel('Search library').fill(team)
      await imported.waitFor()
      await p.keyboard.press('Escape')
      await btn('Import demo').click()
      // Only a successful batch with one distinct recording opens the match.
      await input.setInputFiles([gz, zst, process.env.OPENBOX_TEST_DEMO])
      await p.waitForFunction((id) => localStorage.getItem('ob:last') === JSON.stringify(id), expected, {
        timeout: 180000,
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
    const id = await p.evaluate(() => localStorage.getItem('ob:last'))
    await p.evaluate(() => localStorage.setItem('ob:hideFuture', 'true'))
    await p.reload()
    await btn('Import demo').waitFor()
    assert.equal(await p.evaluate(() => localStorage.getItem('ob:last')), id)
    await btn('Demo library').click()
    await p
      .getByText(/This browser ·/)
      .first()
      .waitFor()
    const hidden = await p.locator('.lib-open').filter({ hasText: 'This browser' }).locator('strong').innerText()
    assert.doesNotMatch(hidden, /\d+–\d+/)
    assert.match(hidden, / vs /)
  }
  assert.deepEqual(errors, [])
  console.log('Local viewer, offline reload, demo import and browser storage passed')
} finally {
  await browser.close()
}
