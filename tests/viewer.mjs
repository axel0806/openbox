import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const url = process.env.OPENBOX_URL || 'http://127.0.0.1:5274'
const wide = { width: 1440, height: 900 }
const compact = { width: 1280, height: 720 }
const note = 'Review smoke timing'
const strat = 'Mirage smoke setup'
const errors = []

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
try {
  const page = await browser.newPage({ viewport: wide, serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  // The library response on a local server can contain personal demos and recordings.
  await page.route(/\/api\//, async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    if (request.method() === 'GET' && pathname === '/api/library') {
      await route.fulfill({
        json: {
          demos: [{ id: 'example', name: 'North vs Apex · Mirage', source: 'Example', cached: true }],
          recordings: [],
          plugin: false,
          sync: { configured: false, status: '' },
        },
      })
    } else if (
      request.method() === 'GET' &&
      pathname === '/api/demo' &&
      searchParams.get('id') === 'example'
    ) {
      await route.continue()
    } else {
      errors.push('Unexpected viewer API request')
      await route.abort()
    }
  })
  await page.addInitScript(() => localStorage.setItem('ob:last', JSON.stringify('example')))
  await page.goto(url)

  const timeline = page.getByRole('slider', { name: 'Round timeline' })
  const round = page.locator('.strip [aria-current="step"]')
  const paths = page.locator('.vectors > polyline[stroke-linejoin="round"]')
  const stroke = page.locator('.vectors > g > polyline')
  const mapPin = page.locator('.mapPin').and(page.getByTitle(note, { exact: true }))
  const transport = page.locator('.transport')
  const stratbook = page.getByRole('dialog', { name: 'Stratbook' })

  await timeline.waitFor()
  assert.match(await page.locator('.mapSwitch').innerText(), /Mirage\s+Example/)
  assert.equal(await round.innerText(), '6')
  await checkLayout(page, wide)

  await page.getByTitle('Map layers').click()
  const layers = page.getByRole('dialog', { name: 'Map layers' })
  await layers.getByRole('checkbox', { name: 'Full round paths' }).check()
  await layers.getByTitle('Close', { exact: true }).click()
  assert.equal(await paths.count(), 10)
  assert.match(await paths.first().getAttribute('points'), /\S+ \S+/)

  await page.getByTitle('Map layers').click()
  await layers.getByRole('checkbox', { name: 'Full round paths' }).uncheck()
  await layers.getByTitle('Close', { exact: true }).click()
  assert.equal(await paths.count(), 0)
  await page.locator('.roster.left .player').first().click()
  await page.locator('.dot.selected').waitFor()
  assert.equal(await paths.count(), 10)
  await page.getByTitle('Dismiss', { exact: true }).click()

  await timeline.press('Home')
  await timeline.press('ArrowRight')
  assert.equal(await timeline.getAttribute('aria-valuenow'), '5')
  await page.getByLabel('Playback speed').selectOption('8')
  await transport.getByTitle('Play (Space)', { exact: true }).click()
  await page.waitForFunction(
    () => Number(document.querySelector('.track')?.getAttribute('aria-valuenow')) >= 7,
  )
  await transport.getByTitle('Pause (Space)', { exact: true }).click()
  await transport.getByTitle('Play (Space)', { exact: true }).waitFor()
  await timeline.press('Home')
  await timeline.press('ArrowRight')
  await timeline.press('ArrowRight')
  const savedTime = await timeline.getAttribute('aria-valuenow')
  assert.equal(savedTime, '10')

  const map = await page.locator('.radar canvas').boundingBox()
  assert.ok(map, 'Radar canvas has a layout box')
  const x = map.x + map.width * 0.46
  const y = map.y + map.height * 0.43
  await page.getByTitle('Freehand (P)', { exact: true }).click()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 75, y + 35, { steps: 6 })
  await page.mouse.up()
  const drawnPoints = await stroke.getAttribute('points')
  assert.match(drawnPoints, /\S+ \S+/)
  assert.equal(await page.getByTitle('Undo drawing').isEnabled(), true)

  await page.getByTitle('Pin comment (C)', { exact: true }).click()
  await page.mouse.click(x - 40, y + 65)
  const addComment = page.getByRole('dialog', { name: 'Add comment' })
  await addComment.getByPlaceholder('What should the team review?').fill(note)
  await addComment.getByRole('button', { name: 'Save comment' }).click()
  await mapPin.waitFor()

  await page.getByRole('button', { name: 'Stratbook', exact: true }).click()
  await stratbook.getByRole('button', { name: 'New strat' }).click()
  await stratbook.getByLabel('Title').fill(strat)
  await stratbook.getByRole('button', { name: 'Save strat' }).click()
  await stratbook.getByText('Strat saved.', { exact: true }).waitFor()
  await stratbook.getByTitle('Close', { exact: true }).click()

  await page.reload()
  await mapPin.waitFor()
  await mapPin.click()
  const comments = page.getByRole('dialog', { name: 'Comments' })
  await comments.getByRole('button', { name: /Review smoke timing/ }).waitFor()
  await comments.getByTitle('Close', { exact: true }).click()
  assert.equal(await stroke.getAttribute('points'), drawnPoints)
  await page.getByTitle('Clear drawings').click()
  await stroke.waitFor({ state: 'detached' })
  await transport.getByTitle('Next round').click()
  assert.equal(await round.innerText(), '7')

  await page.getByRole('button', { name: 'Stratbook', exact: true }).click()
  await stratbook.getByRole('heading', { name: strat, exact: true }).waitFor()
  await stratbook.getByRole('button', { name: 'Load in viewer' }).click()
  await stratbook.waitFor({ state: 'hidden' })
  assert.equal(await round.innerText(), '6')
  assert.equal(await timeline.getAttribute('aria-valuenow'), savedTime)
  assert.equal(await stroke.getAttribute('points'), drawnPoints)

  await page.setViewportSize(compact)
  await checkLayout(page, compact)
  await page.locator('.toast').waitFor({ state: 'hidden' })
} catch (error) {
  if (errors.length) console.error('Browser errors:', errors)
  throw error
} finally {
  await browser.close()
}
assert.deepEqual(errors, [], 'Browser emitted errors')
console.log('Viewer desktop smoke test passed')

async function checkLayout(page, { width, height }) {
  const { nav, workspace, left, right, radar, timeline } = await page.evaluate(
    (panels) =>
      Object.fromEntries(
        Object.entries(panels).map(([name, selector]) => [
          name,
          document.querySelector(selector)?.getBoundingClientRect().toJSON(),
        ]),
      ),
    {
      nav: 'nav',
      workspace: '.workspace',
      left: '.roster.left',
      right: '.roster.right',
      radar: '.radar canvas',
      timeline: '.timeline',
    },
  )
  const size = `${width}×${height}`

  for (const [name, box] of Object.entries({ nav, workspace, left, right, timeline })) {
    assert.ok(box?.width > 0 && box.height > 0, `${name} is visible at ${size}`)
    assert.ok(
      box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height,
      `${name} fits the viewport at ${size}`,
    )
  }
  assert.ok(radar?.width > 0 && Math.abs(radar.width - radar.height) < 1, `Square radar at ${size}`)
  assert.ok(
    nav.bottom <= workspace.top && workspace.bottom <= timeline.top,
    `Desktop panels stack at ${size}`,
  )
  assert.ok(
    left.right < radar.left + radar.width / 2 && right.left > radar.left + radar.width / 2,
    `Rosters flank the radar at ${size}`,
  )
  assert.deepEqual(
    await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]),
    [width, height],
    `No page overflow at ${size}`,
  )
}
