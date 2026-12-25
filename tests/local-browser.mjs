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
  await btn('Setups').click()
  await p.getByLabel('Add setup callout').selectOption('Market')
  await p.getByLabel('Add setup callout').selectOption('Window')
  await btn('Review 3+ · 4').waitFor({ timeout: 4000 })
  await btn('Review 3+ · 4').click()
  await p.locator('.prep-clips').first().waitFor()
  await btn('Back').click()
  await btn('Window ×').waitFor()
  await p.locator('.setup-timing button').nth(3).click()
  assert.equal(await p.getByLabel('Setup seconds after freeze').inputValue(), '15')
  await p.getByText('Where the bomb gets planted').waitFor()
  await p.getByLabel('Quick buy matchup').selectOption('Full buy|Full buy')
  assert.equal(await p.getByLabel('Opponent buy', { exact: true }).inputValue(), 'Full buy')
  await btn('Pistols').click()
  assert.equal(await p.getByLabel('Pistol grouping').inputValue(), 'exact')
  await p.getByLabel('Sort pistol setups').selectOption('losses')
  await p.getByText('vs Apex · 1 loss', { exact: true }).click()
  await p.getByText('Facing at +12s', { exact: false }).first().waitFor()
  await p.getByRole('button', { name: /B plant.*100% lost/ }).click()
  await p.locator('.prep-split.evidence').filter({ hasText: 'Lost' }).waitFor()
  await btn('Back').click()
  await p.locator('.pistol-report details').last().locator('summary').click()
  assert.equal(await p.getByRole('img',{name:'Pistol positions'}).locator('circle').count(),5)
  await p.getByLabel('Name spot for Atlas').fill('Test hold')
  await btn('Save name').first().click()
  await p.getByRole('button', { name: /▶ .*Test hold/ }).waitFor()
  await p.getByText('Saved position names · 1').click()
  await p.getByText(/Mirage · Test hold .*Z -?\d+/).waitFor()
  await btn('Remove name').click()
  await p.getByLabel('Pistol grouping').selectOption('area')
  await btn('▶ 1 A · 2 B · 1 CT Spawn · 1 Mid').click()
  await p.locator('.prep-split.evidence').filter({ hasText: '0:12' }).waitFor()
  await btn('Back').click()
  await p.getByLabel('Pistol grouping').selectOption('exact')
  await p
    .locator('.pistol-report')
    .getByRole('button', { name: /Market.*Window/ })
    .waitFor()
  await p.getByLabel('Early pistol cutoff').selectOption('25')
  await btn('Team utility · Early').click()
  await p.locator('.prep-split.evidence').filter({ hasText: '0:22' }).waitFor()
  await btn('Back').click()
  await btn('Setups').click()
  assert.equal(await p.getByLabel('Opponent buy', { exact: true }).inputValue(), 'Full buy')
  await p.getByLabel('Quick buy matchup').selectOption('|')
  await btn('Veto').click()
  await p.getByLabel('First team', { exact: true }).fill('Alpha')
  await p.getByLabel('Second team', { exact: true }).fill('Beta')
  await btn('Ban Ancient').click()
  await btn('Undo step').click()
  for (const move of ['Ban Ancient', 'Ban Anubis', 'Pick Dust II', 'Pick Inferno', 'Ban Mirage', 'Ban Nuke'])
    await btn(move).click()
  await p.getByText('1. Dust II → 2. Inferno → 3. Overpass').waitFor()
  await btn('Report').click()
  await btn('Veto').click()
  await p.getByText('Recorded vetoes · 0').waitFor()
  await btn('Record actual veto').click()
  await p.getByText('Recorded vetoes · 1').waitFor()
  await p.locator('.scout').getByRole('button', { name: 'Remove', exact: true }).click()
  await btn('Confirm removal').click()
  await p.getByLabel('File modified').selectOption('14')
  await btn('Playbook').click()
  await p.locator('.prep-cuts button:enabled').first().waitFor()
  await btn('Positions').click()
  await btn('1:25–1:10').click()
  await p.locator('.prep-places button:enabled').first().click()
  await p.locator('.prep-split.evidence').first().waitFor()
  await p.context().setOffline(true)
  const group = p.locator('.prep-clips').first()
  await group.getByLabel('Select evidence rounds').selectOption('none')
  await group.getByRole('checkbox').first().check()
  await group.getByLabel('Clip timing').selectOption('context')
  await group.getByRole('button', { name: 'Save to playlist' }).click()
  await group.getByLabel('New playlist name').fill('Rotation cues')
  await group.getByLabel('Note for selected clips').fill('Check the support flash')
  await group.getByRole('button', { name: 'Create playlist' }).click()
  await group.getByText('Saved 1 clip to Rotation cues').waitFor()
  await group.getByRole('button', { name: 'Save to playlist' }).click()
  await group.getByRole('button', { name: 'Append clips' }).click()
  await group.getByText(/already in the playlist/).waitFor()
  await group.getByLabel('Clip timing').selectOption('round')
  await group.getByRole('button', { name: 'Append clips' }).click()
  await group.getByText('Saved 1 clip to Rotation cues').waitFor()
  await p.keyboard.press('Escape')
  await p.reload()
  await btn('Playlists').click()
  await p.getByRole('button', { name: /Rotation cues.*2 clips/ }).waitFor()
  assert.equal(await p.getByLabel('Playlist title').inputValue(), 'Rotation cues')
  await p.keyboard.press('Escape')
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
    if (process.env.OPENBOX_TEST_RATING) {
      await btn('Player report').click()
      await btn('Leaderboard').click()
      const ranked = p.locator('.rank-table tbody:not(.rank-summary) tr')
      assert.equal(await ranked.count(), 10)
      await p.getByLabel('Compare player with').selectOption({ index: 1 })
      assert.equal(await p.locator('.rank-summary tr').count(), 2)
      await p.getByLabel('Profile player').selectOption({ index: 2 })
      assert.equal(await ranked.count(), 10)
      await btn('OpenRating').click()
      const table = p.locator('.rating-view tbody tr')
      await table.first().waitFor()
      assert.equal(await table.count(), 10)
      await p.getByLabel('OpenRating sample').selectOption('All')
      assert.equal(await table.count(), 10)
      await p.getByLabel('OpenRating sample').selectOption('1')
      await btn('Replay R2').click()
      await p.getByTitle('Exit review and show all filtered rounds').click()
    }
    await btn('Demo library').click()
    await p
      .getByText(/This browser ·/)
      .first()
      .waitFor()
    const hidden = await p
      .locator('.lib-open')
      .filter({ hasText: 'This browser' })
      .locator('strong')
      .innerText()
    assert.doesNotMatch(hidden, /\d+–\d+/)
    assert.match(hidden, / vs /)
  }
  assert.deepEqual(errors, [])
  console.log('Local viewer, offline reload, demo import and browser storage passed')
} finally {
  await browser.close()
}
