import { chromium } from 'playwright'
import { teamService } from '../server/teams.mjs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const web = process.argv.includes('--web')
const setup = randomUUID()
const server = teamService(':memory:', setup)
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const host = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
const base = process.env.OPENBOX_URL || 'http://127.0.0.1:5274'
const errors = []
const btn = (page, name) => page.getByRole('button', { name, exact: true })
async function connect(name, code) {
  const p = await browser.newPage({ viewport: { width: 1366, height: 810 } })
  p.setDefaultTimeout(10000)
  p.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err.message)
  })

  if (web && name === 'Analyst') {
    // Serve the browser build on the ephemeral team's own origin.
    await p.route(host + '/**', (route) => {
      const req = route.request()
      const path = new URL(req.url()).pathname
      if (path.startsWith('/api/')) errors.push('Desktop API requested ' + path)
      if (req.method() !== 'GET') return route.continue()
      return route.fulfill({ path: '.work/web' + (path === '/' ? '/index.html' : path) })
    })
    await p.goto(host + '/#invite=' + code)
    await p.getByLabel('Display name').fill(name)
    assert.equal(new URL(p.url()).hash, '')
    assert.ok((await p.getByLabel('Invitation or member key').inputValue()) === code)
    await btn(p, 'Join team').click()
    await btn(p, 'Activity').waitFor()
    return p
  }
  let saved = {}
  await p.route('**/api/team-cache', (route) => {
    const { value } = route.request().postDataJSON()
    if (value) saved = value
    return route.fulfill({ json: saved })
  })
  await p.route('**/api/workspace*', (route) => route.fulfill({ json: { data: {}, rev: 0, history: [] } }))
  await p.route('**/api/library', (route) =>
    route.fulfill({
      json: {
        demos: [
          {
            id: 'example',
            digest: (name === 'Coach' ? 'a' : 'b').repeat(64),
            name: 'Example',
            source: 'Example',
            cached: true,
          },
        ],
        recordings: [],
        plugin: false,
        sync: { configured: false },
      },
    }),
  )
  await p.route('**/api/team-config', (route) => route.fulfill({ json: { host, canCreate: false } }))
  await p.goto(base)
  await btn(p, 'Teams').click()
  if (name === 'Coach') {
    await btn(p, 'Custom host').click()
    await p.getByLabel('Team host').fill(host)
  }
  await p.getByLabel('Display name').fill(name)
  await p.getByLabel(name === 'Coach' ? 'Invitation or owner key' : 'Invitation or member key').fill(code)
  await btn(p, 'Connect to team').click()
  await btn(p, 'Activity').waitFor()
  return p
}
try {
  const a = await connect('Coach', setup)
  await btn(a, 'Members').click()
  await btn(a, 'Create invitation').click()
  const b = await connect('Analyst', await a.getByLabel('Invitation code').inputValue())
  await btn(a, 'Share').click()
  await a.getByLabel(/Include 2D replay/).check()
  await btn(a, 'Preview share').click()
  await btn(a, 'Publish to team').click()
  try {
    await a.getByText(/2D replay included/).waitFor()
  } catch (e) {
    console.error(await a.locator('.team-message').allInnerTexts())
    throw e
  }
  if (web) {
    await a.context().grantPermissions(['clipboard-write', 'clipboard-read'])
    await btn(a, 'Copy browser link').click()
    await a.getByText(/Browser link copied/).waitFor()
    const link = await a.evaluate(() => navigator.clipboard.readText())
    assert.ok(link.startsWith(host + '/#review=' + 'a'.repeat(64) + '&project='))
    assert.ok(!link.includes('invite='))
  }
  await btn(b, 'Open replay').click()
  await b.locator('.team-indicator').waitFor()
  if (web) {
    assert.equal(await btn(b, 'Import demo').count(), 0)
    assert.equal(await btn(b, 'Open in CS2').count(), 0)
    const project = await b.evaluate(() => JSON.parse(localStorage.getItem('ob:teamSession')).id)
    assert.ok(project)
    await b.reload()
    await btn(b, 'Activity').waitFor()
    const id = await b.getByLabel('Team project').inputValue()
    await b.goto(host + '/#review=' + 'a'.repeat(64) + '&project=' + id + '&round=2&t=7')
    await b.reload()
    await b.locator('.team-indicator').waitFor()
    assert.equal(await b.locator('.strip [aria-current=step]').innerText(), '2')
  } else assert.equal(await b.getByTitle('Open in CS2', { exact: true }).isDisabled(), true)
  await btn(a, 'Share').click()
  await a.getByLabel('Share type').selectOption('task')
  await a.locator('.teams textarea').fill('Review the opening duel')
  await a.getByLabel('Assign to').selectOption({ label: 'Analyst' })
  await btn(a, 'Preview share').click()
  await btn(a, 'Publish to team').click()
  await btn(b, 'Teams').click()
  await b.getByText('Review the opening duel', { exact: true }).waitFor()
  await b
    .locator('.teams article')
    .filter({ hasText: 'Review the opening duel' })
    .getByText('0 replies')
    .click()
  await b.getByLabel('Reply', { exact: true }).fill('Reviewed')
  await btn(b, 'Reply').click()
  await btn(b, 'Resolve').click()
  await btn(a, 'Reopen').waitFor()
  if (!web) {
    await b.route(host + '/**', (route) => route.abort())
    await btn(b, 'Share').click()
    await b.getByLabel('Share type').selectOption('task')
    await b.locator('.teams textarea').fill('Offline task')
    await btn(b, 'Preview share').click()
    await btn(b, 'Publish to team').click()
    await b.getByText(/Pending .*Offline task/).waitFor()
    await b.reload()
    await btn(b, 'Teams').click()
    await b.getByText(/Pending .*Offline task/).waitFor()
    await b.unroute(host + '/**')
    await a.getByText('Offline task', { exact: true }).waitFor()
  }
  await btn(a, 'Present playback').click()
  await btn(b, 'Follow Coach').click()
  await btn(a, '2D Viewer').click()
  await a.locator('.strip button').first().click()
  await b.waitForFunction(() => document.querySelector('.strip [aria-current=step]')?.innerText === '1')
  await btn(b, '2D Viewer').click()
  await b.locator('.track').press('ArrowRight')
  await b.getByText('Following Coach', { exact: false }).waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
  console.log(
    web
      ? 'Hosted invite, replay, deep link, tasks, reply and live follow passed'
      : 'Team invitation, replay transfer, tasks, reply, offline reload and sync, follow and local seek passed',
  )
} finally {
  await browser.close()
  server.close()
}
