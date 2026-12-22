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
  let withVoice = false
  const second = 'a'.repeat(20)
  page.setDefaultTimeout(5000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  // The library response on a local server can contain personal demos and recordings.
  let saved = { rev: 0, data: {}, history: [] }
  await page.route(/\/api\//, async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    if (pathname === '/api/workspace') {
      if (request.method() === 'POST')
        saved = { ...saved, rev: saved.rev + 1, data: request.postDataJSON().data }
      await route.fulfill({ json: saved })
    } else if (pathname === '/api/analyst') {
      if (request.method() === 'GET') await route.fulfill({ json: { state: 'connected' } })
      else {
        const facts = JSON.parse(request.postData())
        assert.ok(facts.length && facts.every((f) => !('player' in f) && !('event' in f)))
        await route.fulfill({ json: { picks: [{ id: 0, advice: 'Check the next approach.' }] } })
      }
    } else if (pathname === '/api/voice') {
      await route.fulfill({ json: { removed: false } })
    } else if (request.method() === 'GET' && pathname === '/api/library') {
      await route.fulfill({
        json: {
          demos: [
            { id: 'example', name: 'North vs Apex · Mirage', source: 'Example', cached: true },
            ...(withVoice ? [{ id: second, name: 'Second demo', source: 'Imported', cached: true }] : []),
          ],
          recordings: [],
          plugin: false,
          sync: { configured: false, status: '' },
        },
      })
    } else if (pathname === '/api/demo' && searchParams.get('id') === second) {
      const demo = await (await route.fetch({ url: url + '/api/demo?id=example' })).json()
      demo.Map = 'de_inferno'
      await route.fulfill({ json: demo })
    } else if (
      request.method() === 'GET' &&
      pathname === '/api/demo' &&
      searchParams.get('id') === 'example'
    ) {
      if (!withVoice) return route.continue()
      const demo = await (await route.fetch()).json()
      // One 20ms Opus test tone, repeated for two independently selectable speakers.
      const Data =
        'eIIA3uB5j2n5MHMa4aUmdTo2kGPzonP+s8zNjx3Gj+8wsxGmvKf2prAkxbbHTycHE/j2aBa+TvaWjrTRqnyazrVNeIjOo1WUIznbVg=='
      for (const round of demo.Rounds)
        round.Voice = Array.from({ length: 50 }, (_, i) =>
          [0, 5].map((P) => ({ P, T: 3 + i * 0.02, Data })),
        ).flat()
      await route.fulfill({ json: demo })
    } else {
      errors.push('Unexpected viewer API request')
      await route.abort()
    }
  })
  await page.addInitScript(() => localStorage.setItem('ob:last', JSON.stringify('example')))
  await page.goto(url)

  const timeline = page.getByRole('slider', { name: 'Round timeline' })
  const round = page.locator('.strip [aria-current="step"]')
  const paths = page.locator('.vectors > path[stroke-linejoin="round"]')
  const stroke = page.locator('.vectors > g > polyline')
  const mapPin = page.locator('.mapPin').and(page.getByTitle(note, { exact: true }))
  const transport = page.locator('.transport')
  const stratbook = page.getByRole('dialog', { name: 'Stratbook' })

  await timeline.waitFor()
  assert.match(await page.locator('.mapSwitch').innerText(), /Mirage\s+Example/)
  assert.equal(await round.innerText(), '6')
  await checkLayout(page, wide)
  await page.getByTitle('Collapse sidebar').click()
  await checkLayout(page, wide)
  await page.getByTitle('Expand sidebar').click()
  await page.getByRole('button', { name: 'Scouting brief', exact: true }).click()
  await page.locator('.brief-summary article').first().waitFor()
  await page.getByRole('button', { name: 'Demo library', exact: true }).click()
  const libraryWindow = page.getByRole('dialog', { name: 'Demo library' })
  const briefWindow = page.getByRole('dialog', { name: 'Scouting brief' })
  await libraryWindow.waitFor()
  await libraryWindow.getByTitle('Snap left').click()
  const leftBox = await libraryWindow.boundingBox(),
    rightBox = await briefWindow.boundingBox()
  assert.ok(Math.abs(leftBox.x + leftBox.width - rightBox.x) < 2)
  async function dragHandle(locator, dx, dy) {
    const box = await locator.boundingBox()
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 6 })
    await page.mouse.up()
  }
  const divider = libraryWindow.locator('.divider')
  await dragHandle(divider, 105, 0)
  assert.ok((await libraryWindow.boundingBox()).width > leftBox.width + 90)
  assert.ok((await briefWindow.boundingBox()).width < rightBox.width - 90)
  await divider.dblclick()
  await libraryWindow.getByTitle('Minimize').click()
  await libraryWindow.waitFor({ state: 'hidden' })
  await briefWindow.getByTitle('Maximize').click()
  assert.ok((await briefWindow.boundingBox()).width > rightBox.width * 1.9)
  await briefWindow.getByTitle('Restore', { exact: true }).click()
  const bar = await briefWindow.locator(':scope > header').boundingBox()
  await page.mouse.move(bar.x + 70, bar.y + 18)
  await page.mouse.down()
  await page.mouse.move(bar.x - 60, bar.y + 42, { steps: 6 })
  await page.mouse.up()
  assert.ok((await briefWindow.boundingBox()).x < rightBox.x - 100)
  const grip = await briefWindow.locator('.size-grip').boundingBox()
  await page.mouse.move(grip.x + 7, grip.y + 7)
  await page.mouse.down()
  await page.mouse.move(grip.x - 60, grip.y - 40, { steps: 5 })
  await page.mouse.up()
  assert.ok((await briefWindow.boundingBox()).width < rightBox.width - 40)
  await dragHandle(briefWindow.locator(':scope > header h2'), 0, 150)
  const moved = await briefWindow.boundingBox()
  assert.ok(moved.y + moved.height > (await page.locator('.timeline').boundingBox()).y + 25)
  await briefWindow.getByTitle('Maximize').click()
  const full = await briefWindow.boundingBox()
  await dragHandle(briefWindow.locator('.resize-edge.w'), 120, 0)
  assert.ok((await briefWindow.boundingBox()).width < full.width - 100)
  await briefWindow.getByTitle('Snap right').click()
  await briefWindow.getByTitle('Close', { exact: true }).click()
  await page.getByRole('button', { name: 'Demo library', exact: true }).click()
  await libraryWindow.waitFor()
  assert.equal(await libraryWindow.getByTitle('Snap left').getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: '2D Viewer', exact: true }).click()
  const timelineGrip = page.getByRole('separator', { name: 'Timeline height' })
  await dragHandle(timelineGrip, 0, 120)
  assert.equal((await page.locator('.timeline').boundingBox()).height, 112)
  await timelineGrip.press('ArrowUp')
  assert.equal((await page.locator('.timeline').boundingBox()).height, 120)
  await timelineGrip.dblclick()
  assert.ok((await page.locator('.timeline').boundingBox()).height > 120)
  await page.keyboard.press('z')
  assert.equal(await page.getByLabel('Playback speed').inputValue(), '0.75')
  await page.keyboard.press('x')
  assert.equal(await page.getByLabel('Playback speed').inputValue(), '1')

  await page.getByTitle('Map layers').click()
  const layers = page.getByRole('dialog', { name: 'Map layers' })
  await layers.getByRole('checkbox', { name: 'Full round paths' }).check()
  await layers.getByTitle('Close', { exact: true }).click()
  assert.equal(await paths.count(), 10)
  assert.match(await paths.first().getAttribute('d'), /^M.*Q.*L/)

  await page.getByTitle('Map layers').click()
  await layers.getByRole('checkbox', { name: 'Full round paths' }).uncheck()
  await layers.getByTitle('Close', { exact: true }).click()
  assert.equal(await paths.count(), 0)
  await page.locator('.roster.left .player').first().click()
  await page.locator('.dot.selected').waitFor()
  const center = async () => {
    const box = await page.locator('.dot.selected').boundingBox()
    return [box.x + box.width / 2, box.y + box.height / 2]
  }
  const before = await center()
  const checkAnchor = async () => {
    const [x, y] = await center()
    assert.ok(Math.hypot(x - before[0], y - before[1]) < 1, 'Zoom keeps the selected dot stationary')
  }
  await page.getByTitle('Zoom in', { exact: true }).click()
  await checkAnchor()
  await page.mouse.move(710, 410)
  await page.mouse.wheel(0, -100)
  await page.waitForFunction(() => document.querySelector('[title="Reset view"]').textContent === '138%')
  await checkAnchor()
  const mapOffset = () =>
    page.locator('.radar').evaluate((el) => {
      const transform = new DOMMatrix(getComputedStyle(el).transform)
      const width = el.getBoundingClientRect().width / transform.a
      return [transform.e / width, transform.f / width, transform.a]
    })
  const camera = await mapOffset()
  await page.getByRole('button', { name: 'Scouting brief', exact: true }).click()
  await briefWindow.waitFor()
  assert.ok((await mapOffset()).every((v, i) => Math.abs(v - camera[i]) < 0.001))
  assert.equal(await page.locator('.radar').evaluate((el) => getComputedStyle(el).transitionDuration), '0s')
  await briefWindow.getByTitle('Close', { exact: true }).click()
  await checkAnchor()
  await page.getByTitle('Reset view', { exact: true }).click()
  await checkAnchor()
  await page.getByTitle('Practice position').click()
  assert.match(
    await page.getByRole('dialog', { name: 'Practice position' }).locator('code').innerText(),
    /^setpos /,
  )
  await page.keyboard.press('Escape')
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
  // The first smoke landed at 8.75s. Two others are still in flight.
  assert.equal(await page.locator('.util.smoke').count(), 1)
  assert.equal(await page.locator('.vectors > polyline[data-weapon*="Smoke"]').count(), 2)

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

  await page.mouse.click(x, y, { button: 'right' })
  const contextNote = page.getByRole('dialog', { name: 'Add comment' })
  await contextNote.getByText(/Round 6.*0:10/).waitFor()
  await contextNote.locator('textarea').fill('Right-click test')
  await contextNote.getByRole('button', { name: 'Save comment' }).click()
  const marker = page.locator('.mapPin[title="Right-click test"]')
  const coords = await marker.evaluate((el) => [parseFloat(el.style.left), parseFloat(el.style.top)])
  assert.ok(Math.abs(coords[0] - 46) < 0.3 && Math.abs(coords[1] - 43) < 0.3)
  await marker.click()
  await page.locator('.noteRow').filter({ hasText: 'Right-click test' }).getByTitle('Delete comment').click()
  await page.keyboard.press('Escape')
  await page.getByTitle('Pin comment (C)', { exact: true }).click()
  await page.mouse.click(x - 40, y + 65)
  const addComment = page.getByRole('dialog', { name: 'Add comment' })
  await addComment.getByPlaceholder('What should the team review?').fill(note)
  await addComment.getByRole('button', { name: 'Save comment' }).click()
  await mapPin.waitFor()

  await page.getByRole('button', { name: 'Stratbook', exact: true }).click()
  await stratbook.getByRole('button', { name: 'New strat' }).click()
  await stratbook.getByLabel('Title').fill(strat)
  await stratbook.getByText('Build animation', { exact: true }).click()
  const board = stratbook.locator('.build-board svg')
  await board.click({ position: { x: 120, y: 140 } })
  await board.click({ position: { x: 220, y: 200 } })
  await stratbook.getByRole('button', { name: 'Smoke', exact: true }).click()
  await board.click({ position: { x: 240, y: 160 } })
  assert.equal(await stratbook.locator('.build-cues>div').count(), 3)
  await stratbook.getByText('Apply animation').click()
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
  await page.keyboard.press('Control+z')
  await stroke.waitFor()
  await page.getByTitle('Redo drawing').click()
  await stroke.waitFor({ state: 'detached' })
  await transport.getByTitle('Next round').click()
  assert.equal(await round.innerText(), '7')

  await page.getByRole('button', { name: 'Stratbook', exact: true }).click()
  await stratbook.getByRole('heading', { name: strat, exact: true }).waitFor()
  await stratbook.getByText('View animation').click()
  assert.equal(await stratbook.locator('.build-cues>div').count(), 3)
  await stratbook.getByTitle('Play animation').click()
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Animation time"]')?.value) > 0)
  await stratbook.getByTitle('Pause animation').click()
  await stratbook.getByRole('button', { name: 'Back', exact: true }).click()
  await stratbook.getByRole('button', { name: 'Edit', exact: true }).click()
  await stratbook.getByRole('button', { name: /Build animation/ }).click()
  await stratbook.getByLabel('Reuse saved throw').selectOption('0')
  assert.equal(await stratbook.locator('.build-cues>div').count(), 4)
  await stratbook.getByRole('button', { name: 'Discard changes' }).click()
  await stratbook.getByRole('button', { name: 'Cancel' }).click()
  await stratbook.getByRole('button', { name: 'Load in viewer' }).click()
  await stratbook.waitFor({ state: 'hidden' })
  assert.equal(await round.innerText(), '6')
  assert.equal(await timeline.getAttribute('aria-valuenow'), savedTime)
  assert.equal(await stroke.getAttribute('points'), drawnPoints)

  await page.setViewportSize(compact)
  await checkLayout(page, compact)
  for (const title of ['Search rounds', 'Statistics', 'Pattern finder']) {
    const dialog = page.getByRole('dialog', { name: title, exact: true })
    await page.getByRole('button', { name: title, exact: true }).click()
    await dialog.waitFor()
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), title + ' fits the dialog')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await round.innerText(), '6')
    assert.equal(await timeline.getAttribute('aria-valuenow'), savedTime)
  }
  const action = (name) => page.getByRole('button', { name, exact: true })
  await page.keyboard.press('q')
  const search = page.getByLabel('Search filtered rounds')
  await search.fill('opening kills')
  await action('Overlay 8').click()
  await action('Multi · 8').waitFor()
  await action('Multi · 8').click()
  await page.getByLabel('Synchronize at').selectOption('Kill')
  await page.getByLabel('Overlay players').selectOption('CT')
  await action('All eligible').click()
  await action('Jump to −3s').click()
  assert.ok((await page.locator('.ghost-player').count()) > 0)
  assert.ok((await page.locator('.ghost-player').count()) <= 40)
  await action('Multi · 8').click()
  await page.getByLabel('Synchronize at').selectOption('Start')
  await page.getByLabel('Overlay players').selectOption('')
  await action('View 8 overlays').click()
  assert.equal(await round.innerText(), '6')
  await timeline.press('Home')
  await timeline.press('ArrowRight')
  await timeline.press('ArrowRight')
  assert.ok(await page.locator('.ghost-utility').count())
  await action('Multi · 8').click()
  await page.locator('.multi-choices summary').click()
  await page.getByLabel('Player dots').uncheck()
  await action('View 8 overlays').click()
  assert.equal(await page.locator('.ghost-player').count(), 0)
  await action('Multi · 8').click()
  await page.locator('.multi-choices summary').click()
  await action('Reset overlay details').click()
  await action('View 8 overlays').click()
  await page.keyboard.down('Control')
  const area = await page.locator('.radar canvas').boundingBox()
  await page.mouse.move(area.x + area.width * 0.1, area.y + area.height * 0.15)
  await page.mouse.down()
  await page.mouse.move(area.x + area.width * 0.9, area.y + area.height * 0.85, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.up('Control')
  await action('Invert').click()
  await action('Invert').click()
  await action('Replay selection').click()
  await page.getByTitle('Exit review and show all filtered rounds').click()
  await page.keyboard.press('q')
  await search.fill('opening kills')
  await action('Overlay 8').click()
  await page.locator('.roster.left .player').first().click()
  await page.getByTitle('Isolate player').click()
  assert.equal(await page.locator('.dot').count(), 1)
  assert.equal(await paths.count(), 9)
  const soloName = await page.locator('.soloReset span').innerText()
  await page.getByTitle('Dismiss', { exact: true }).click()
  await transport.getByTitle('Next round').click()
  assert.equal(await page.locator('.dot').count(), 1)
  assert.ok((await page.locator('.dot').getAttribute('title')).startsWith(soloName + ' · '))
  await page.locator('.soloReset').click()
  assert.equal(await page.locator('.dot').count(), 10)

  await action('Search rounds').click()
  await action('Similar rounds').click()
  await page.locator('.round-search-score').first().waitFor()
  await action('Plain language').click()
  await search.fill('opening kills')
  await action('Review all').click()
  const exit = page.getByTitle('Exit review and show all filtered rounds')
  assert.equal(await exit.innerText(), 'Review 1/9')
  assert.equal(await timeline.getAttribute('aria-valuenow'), '17')
  await page.locator('.reviewHit').click()
  assert.equal(await timeline.getAttribute('aria-valuenow'), '20')
  await page.keyboard.press('k')
  assert.equal(await exit.innerText(), 'Review 2/9')
  await page.keyboard.press('j')
  assert.equal(await exit.innerText(), 'Review 1/9')
  await exit.click()
  await action('Pattern finder').click()
  await action('Analyst').click()
  await page.getByLabel('Analyst topic').selectOption('Site response')
  await action('Generate brief').click()
  await page.locator('.brief-summary').filter({ hasText: 'Check the next approach' }).waitFor()
  await action('View evidence').click()
  await page.locator('.scout-advice').filter({ hasText: 'Check the next approach' }).waitFor()
  await action('Review hits').click()
  await exit.click()
  await action('Pattern finder').click()
  await action('Rotations').click()
  await page.getByLabel('Rotation timing').selectOption('switch')
  const ranking = page.getByLabel('Ranked patterns')
  await ranking.getByText('B Site → A Site', { exact: false }).first().click()
  await page.getByLabel('Minimum rounds').selectOption('2')
  const evidence = page.getByLabel('Pattern evidence').locator('button')
  assert.ok((await evidence.count()) >= 2)
  await evidence.first().hover()
  assert.ok((await page.locator('.habit-preview path').count()) >= 2)
  for (const name of ['Routes', 'Holds', 'Utility pairs']) {
    await action(name).click()
    assert.ok((await ranking.locator('button').count()) > 0)
    assert.ok((await evidence.count()) > 0)
  }
  await action('Rotations').click()
  await page.getByLabel('Rotation timing').selectOption('switch')
  await page.locator('.habit-actions button').first().click()
  await exit.click()
  await action('Pattern finder').click()
  await action('Grenades').click()
  await action('Origin').click()
  await page.locator('.pf-radar').click()
  await page.locator('.pf-area-mark').first().waitFor()
  await action('Reset filters').click()
  await action('Heatmaps').click()
  await action('Deaths').click()
  await page.locator('.pf-heat-details').getByText('62', { exact: true }).waitFor()
  await action('Grenades').click()
  await page.getByTitle('Jump to throw').first().click()
  await page.getByTitle('Find similar throws').waitFor()
  await page.getByTitle('Save lineup to Stratbook').click()
  assert.ok(await stratbook.getByLabel('Title', { exact: true }).inputValue())
  await stratbook.getByRole('button', { name: 'Save strat' }).click()
  await stratbook.getByText('Strat saved.').waitFor()
  await page.keyboard.press('Escape')
  await action('Statistics').click()
  await action('Players').click()
  await page.locator('.st-table tbody tr').first().waitFor()
  await action('Overview').click()
  await page.locator('.st-metric').first().click()
  await page.locator('.st-moment').first().click()
  await page.locator('.st-review').waitFor({ state: 'hidden' })
  await action('Statistics').click()
  await action('Tendencies').click()
  await page.locator('.scout-list button').first().click()
  await page.locator('.scout-evidence button').first().click()
  await page.getByTitle('Map layers').click()
  await layers.getByLabel('Map callouts').check()
  await page.keyboard.press('Escape')
  await page.locator('.map-callout').filter({ hasText: 'Window' }).waitFor()
  await action('Search rounds').click()
  await search.fill('Mid then Connector')
  assert.equal(await page.locator('.round-search-results li').count(), 8)
  await action('Sequence').click()
  await page.getByLabel('Add named callout').selectOption({ label: 'Mid' })
  await page.getByLabel('Add named callout').selectOption({ label: 'Connector' })
  assert.equal(await page.locator('.round-search-results li').count(), 8)
  await action('Clear steps').click()
  await action('Plain language').click()
  await search.fill('flash then death')
  assert.equal(await page.locator('.round-search-results li').count(), 7)
  await action('Sequence').click()
  await action('Add route checkpoint').click()
  await page.getByLabel('Checkpoint 1 name').fill('Mid')
  await action('Add event').click()
  await action('Clear steps').click()
  await action('Flash then death').click()
  await action('Review all').click()
  assert.equal(await exit.innerText(), 'Review 1/7')
  await page.locator('.reviewRange').waitFor()
  await action('Playlists').click()
  await page.getByLabel('New playlist name').fill('Utility review')
  await action('Create').click()
  await action('Add queue (7)').click()
  await page.getByLabel('Clip 1 note').fill('Check spacing')
  await page.getByTitle('Move clip down').first().click()
  assert.equal(await page.getByLabel('Clip 2 note').inputValue(), 'Check spacing')
  await page.getByTitle('Move clip up').nth(1).click()
  const download = page.waitForEvent('download')
  await page.getByTitle('Export playlist').click()
  const file = await download
  await page.reload()
  await action('Playlists').click()
  assert.equal(await page.getByLabel('Clip 1 note').inputValue(), 'Check spacing')
  await page.getByLabel('Import playlist file').setInputFiles(await file.path())
  await page.locator('.pl aside button').nth(1).waitFor()
  await action('Review').click()
  await page.locator('.pl-caption').waitFor()
  assert.match(await page.locator('.pl-caption').innerText(), /Check spacing/)
  assert.equal(await timeline.getAttribute('aria-valuenow'), '12')
  assert.equal(await round.innerText(), '2')
  await exit.click()
  await page.setViewportSize(compact)
  await page.getByTitle('Keyboard shortcuts (?)').click()
  await page.getByText('Mark clip start or end').waitFor()
  await page.keyboard.press('Escape')
  await page.keyboard.press('[')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press(']')
  const tools = await page.locator('.clip-tools').boundingBox()
  assert.ok(tools.x + tools.width < (await transport.locator('.buttons').boundingBox()).x)
  await page.getByTitle('Save selection to playlist').click()
  await action('Add selection').click()
  await page.getByLabel('Clip 8 assignment').fill('Rifler')
  await page.getByLabel('Filter clips').fill('rifler')
  assert.equal(await page.locator('.pl li').count(), 1)
  await page.getByTitle('Clip 8 complete').click()
  await page.getByRole('button', { name: /Open only/ }).click()
  await page.getByText('No clips match these filters.').waitFor()
  await page.getByRole('button', { name: /Open only/ }).click()
  await action('Review').click()
  assert.equal(await exit.innerText(), 'Review 1/1')
  assert.equal(await timeline.getAttribute('aria-valuenow'), '12')
  await page.getByText('Rifler', { exact: true }).waitFor()
  await page.getByTitle('Clear selection').click()
  await page.getByTitle('Presentation mode (F)').click()
  await page.locator('.present-notes').getByText('Rifler').waitFor()
  await page.getByLabel('Pause after each clip').check()
  assert.equal(await page.locator('.roster.left').isVisible(), false)
  await page.keyboard.press('Escape')
  await page.locator('.roster.left').waitFor()
  await page.getByLabel('Playback speed').selectOption('8')
  await transport.locator('.play').click()
  await transport.getByTitle('Play (Space)').waitFor()
  assert.equal(await timeline.getAttribute('aria-valuenow'), '17')
  await exit.click()
  await action('Filters').click()
  const filters = page.getByRole('dialog', { name: 'Round filters' })
  await filters.getByLabel('Bomb plant').selectOption('A')
  await page.keyboard.press('Control+z')
  assert.equal(await filters.getByLabel('Bomb plant').inputValue(), '')
  await page.keyboard.press('Control+Shift+z')
  assert.equal(await filters.getByLabel('Bomb plant').inputValue(), 'A')
  await action('Show 3 rounds').click()
  assert.equal(await page.locator('.strip button').count(), 3)
  await action('Demo library').click()
  await page.getByTitle('Add favorite').click()
  await page.getByTitle('Organize demo').click()
  await page.getByLabel('Folder', { exact: true }).fill('Practice')
  await page.getByLabel('Tags', { exact: true }).fill('mid, review')
  await page.locator('.lib-edit .btn').click()
  await page.getByLabel('Search library').fill('mid North')
  assert.equal(await page.locator('.lib-open').count(), 1)
  await action('Backup & restore').click()
  const backup = page.waitForEvent('download')
  await action('Export backup').click()
  const archive = await backup
  await page.getByLabel('Workspace backup file').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"openbox":1,"data":{"pins":{"example":42}}}'),
  })
  await page.getByText('This backup is empty or invalid. Nothing changed.').waitFor()
  await page.getByLabel('Workspace backup file').setInputFiles(await archive.path())
  await action('Restore and reload').click()
  await page.waitForLoadState('domcontentloaded')
  await action('Demo library').click()
  await page.getByTitle('Remove favorite').waitFor()
  await page.locator('.lib-tags').filter({ hasText: 'Practice' }).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.keyboard.press('Control+k')
  const quick = page.getByLabel('Find a tool, player or round')
  await quick.fill('r2 0:09')
  await quick.press('Enter')
  assert.equal(await timeline.getAttribute('aria-valuenow'), '9')
  assert.equal(await round.innerText(), '2')
  await page.getByTitle('Quick jump (Ctrl + K)').click()
  await quick.fill('spoilers')
  await quick.press('Enter')
  assert.equal(await page.locator('.strip [title*=" won"]').count(), 0)
  await page.getByTitle('Reveal timeline spoilers').click()
  assert.ok((await page.locator('.strip [title*=" won"]').count()) > 0)
  await action('Voice comms').click()
  await page.getByText(/No in-game voice found/).waitFor()
  await page.keyboard.press('Escape')
  withVoice = true
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer.getChannelData(0).some((sample) => Math.abs(sample) > 0.001))
        window.started = (window.started || 0) + 1
      return start.apply(this, args)
    }
  })
  await page.reload()
  await action('Voice comms').click()
  await action('Enable voice').click()
  await page.locator('.calls button').nth(1).waitFor()
  await page.locator('.speaker-grid button').first().click()
  assert.equal(await page.locator('.calls button').count(), 1)
  await page.locator('.calls button').first().click()
  await page.waitForFunction(() => window.started > 0)
  await page.locator('.roster.left .live-speaker').first().waitFor()
  assert.equal(await page.evaluate(() => window.started), 1)
  await page.locator('.speech-band').first().waitFor()
  await action('Voice comms').click()
  await action('Review conversations · 9').click()
  await page.locator('.pl-caption').filter({ hasText: 'Comms' }).waitFor()
  await exit.click()
  await action('Voice comms').click()
  await action('Turn off').click()
  await page.keyboard.press('Escape')
  await action('Statistics').click()
  await page
    .getByRole('dialog', { name: 'Statistics' })
    .getByRole('button', { name: 'Player report', exact: true })
    .click()
  await page.getByTitle('Remember my player').click()
  await action('Analyze library · 1').click()
  await page.getByText(/2 demos · 18 rounds/).waitFor()
  await page.getByLabel('Profile team buy').selectOption({ index: 1 })
  await action('History').click()
  assert.ok((await page.locator('.personal-rounds button').count()) < 18)
  await action('Reset sample').click()
  await action('Leaderboard').click()
  assert.equal(await page.locator('.personal tbody tr').count(), 10)
  await action('History').click()
  assert.equal(await page.locator('.personal-rounds button').count(), 18)
  const playerExport = page.waitForEvent('download')
  await page.getByTitle('Export player report').click()
  const playerFile = await playerExport
  assert.equal(playerFile.suggestedFilename(), 'openbox-player-report.txt')
  await playerFile.delete()
  await action('Roles').click()
  await page.getByText('Role situations').waitFor()
  await action('Map & buy').click()
  await page.getByLabel('Profile map').selectOption('de_mirage')
  await action('Opponents').click()
  await page.locator('.personal .prep-split').first().click()
  await page.locator('.personal .prep-split').first().click()
  await exit.click()
  await action('Match prep').click()
  await page.getByLabel('Add demo to report').selectOption(second)
  await page.getByTitle('Add selected demo').click()
  await page.getByText(/18 main rounds/).waitFor()
  await page.getByLabel('Comparison group').nth(1).check()
  await page.getByText(/9 comparison rounds/).waitFor()
  await page.getByLabel('Game plan').fill('Review opener')
  await action('Save report').click()
  await action('Players').click()
  assert.equal(await page.locator('.prep tbody tr').count(), 5)
  await action('Map pool').click()
  await page.getByRole('dialog', { name: 'Match prep' }).locator('.prep-split').first().click()
  await page.getByRole('dialog', { name: 'Match prep' }).locator('.prep-split.evidence').first().click()
  await exit.click()
  await page.reload()
  await action('Match prep').click()
  await page.getByLabel('Saved reports').selectOption({ index: 1 })
  await page.getByText(/9 comparison rounds/).waitFor()
  assert.equal(await page.getByLabel('Game plan').inputValue(), 'Review opener')
  const exported = page.waitForEvent('download')
  await action('Export brief').click()
  assert.match((await exported).suggestedFilename(), /\.txt$/)
  await page.keyboard.press('Escape')
  await page.goto(url + '/#demo=example&round=6&t=20.25')
  await page.waitForFunction(
    () => document.querySelector('.track')?.getAttribute('aria-valuenow') === '20' && !location.hash,
  )
  assert.equal(await round.innerText(), '6')
  await page.evaluate(() => {
    let value = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          value = text
        },
        readText: async () => value,
      },
    })
  })
  await page.getByTitle('Copy local link to this moment').click()
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /#demo=example&round=6&t=20.25$/)
  await page.locator('.strip button').first().click({ button: 'right' })
  await page.getByText('Local replay link copied · R1', { exact: true }).waitFor()
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /#demo=example&round=1&t=0$/)
  await timeline.press('End')
  await page.keyboard.press('Shift+Comma')
  await page.locator('.kill-feed button').last().click()
  await action('Search rounds').click()
  await search.fill('kills')
  await page.getByRole('button', { name: /Review \d+ moments/ }).click()
  await page.locator('.other-hit').last().click()
  assert.ok(!(await exit.innerText()).startsWith('Review 1/'))
  await exit.click()
  await action('Player paths').click()
  const grid = page.locator('.atlas-round')
  await grid.first().waitFor()
  assert.equal(await grid.count(), 9)
  assert.equal(await grid.first().locator('g').count(), 10)
  await page.getByLabel('Path side').selectOption('CT')
  assert.equal(await grid.first().locator('g').count(), 5)
  await page.getByLabel('Path side').selectOption('')
  await page.getByLabel('Path duration').selectOption('15')
  await page.locator('.atlas-players button').nth(1).click()
  assert.equal(await grid.first().locator('g').count(), 1)
  const pathPlayers = page.locator('.atlas-players button')
  await pathPlayers.nth(2).click()
  assert.equal(await grid.first().locator('g').count(), 2)
  await pathPlayers.first().click()
  assert.equal(await grid.first().locator('g').count(), 10)
  await pathPlayers.nth(1).click()
  await action('Overlay rounds').click()
  assert.equal(await page.locator('.route-line').count(), 9)
  await page.locator('.atlas-rounds button').first().click()
  await page.locator('.atlas-overlay .primary').click()
  assert.equal(await page.locator('.dot').count(), 1)
  assert.equal(await round.innerText(), '1')
  await page.getByTitle('Overlay this player across all rounds').click()
  await page.locator('.atlas-overlay').waitFor()
  assert.equal(await page.locator('.route-line').count(), 9)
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
    nav.right <= workspace.left &&
      nav.right <= timeline.left &&
      workspace.bottom <= timeline.top &&
      nav.height === height,
    `Sidebar sits beside the viewer at ${size}`,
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
