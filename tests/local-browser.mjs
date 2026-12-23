import { chromium } from 'playwright'
import assert from 'node:assert/strict'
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
  assert.equal(await p.locator('.lib-item').count(),1)
  await p.keyboard.press('Escape')
  await btn('Import demo').click()
  const input = p.locator('input[accept=".dem,.bz2"]')
  await input.setInputFiles({
    name: 'invalid.dem',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad'),
  })
  await p.getByText(/Invalid CS2 demo header/).waitFor()
  if (process.env.OPENBOX_TEST_DEMO) {
    await input.setInputFiles(process.env.OPENBOX_TEST_DEMO)
    await p.waitForFunction(() => localStorage.getItem('ob:last')?.length === 22, null, { timeout: 100000 })
    const id = await p.evaluate(() => localStorage.getItem('ob:last'))
    await p.reload()
    await btn('Import demo').waitFor()
    assert.equal(await p.evaluate(() => localStorage.getItem('ob:last')), id)
    await btn('Demo library').click()
    await p
      .getByText(/This browser ·/)
      .first()
      .waitFor()
  }
  assert.deepEqual(errors, [])
  console.log('Local viewer, offline reload, demo import and browser storage passed')
} finally {
  await browser.close()
}
