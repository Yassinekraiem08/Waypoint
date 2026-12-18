// Run against the production bundle locally, or point BASE_URL at a deployment.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { preview } from 'vite'
const server = process.env.BASE_URL
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 4378, strictPort: true } })
const origin = process.env.BASE_URL || 'http://127.0.0.1:4378/'
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
try {
  const errors = []
  const test = async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 761 })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(e.message))
    const button = (name) => page.getByRole('button', { name, exact: true })
    const click = (name) => button(name).click()
    const visible = (selector) => page.locator(selector).first().waitFor({ state: 'visible' })
    const expanded = async () => {
      if (await button('Expand panel').count()) await click('Expand panel')
    }
    const verifyFit = async () => {
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll('aside,.toolbar,.closureBar,.playback,dialog')]
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return (
              r.width > 0 &&
              (r.left < -1 ||
                r.right > innerWidth + 1 ||
                r.bottom > innerHeight + 1 ||
                el.scrollWidth > el.clientWidth + 1)
            )
          })
          .map((el) => el.className),
      )
      assert.deepEqual(overflow, [], 'Layout overflow at ' + width + ': ' + overflow.join(', '))
    }
    await page.goto(origin)
    await visible('.stats')
    assert.match(await page.locator('.stats').innerText(), /3.03 km/)
    await verifyFit()
    await click('Dark mode')
    await click('Light mode')
    await click('Benchmarks')
    await page.getByText(/8,000 searches/).waitFor()
    assert.equal(await page.locator('tbody tr').count(), 8)
    await verifyFit()
    await click('Close dialog')
    await click('Run search')
    await visible('.playback')
    await page.locator('.playback .roundPlay').click()
    await click('Next expansion')
    await click('Exit playback')
    await expanded()
    await click('Close Brooklyn Bridge')
    await visible('.n2 .pane-title')
    await page.getByText('4.50 km', { exact: true }).first().waitFor()
    await verifyFit()
    await click('Exit playback')
    await expanded()
    await page.getByText('D* Lite · repair', { exact: true }).waitFor()
    await page.getByText(/Shortest route 3.03 km/).waitFor()
    await click('Reopen all')
    await page.getByText('3.03 km', { exact: true }).first().waitFor()
    await click('Exit playback')
    await expanded()
    await click('Add algorithm')
    await click('Add algorithm')
    await page.locator('.pane-title').nth(3).waitFor()
    assert.equal(await page.locator('.pane').count(), 4)
    await verifyFit()
    await click('Explore')
    await page.locator('.n1 .pane').waitFor()
    await click('Swap endpoints')
    await button('Starting point, Brooklyn Heights').waitFor()
    await click('Reset example')
    await button('Starting point, City Hall').waitFor()
    await click('Fit route')
    await click('Zoom in')
    await click('Zoom out')
    if (width === 1440) {
      for (const alg of [
        'dfs',
        'greedy',
        'bfs',
        'weighted',
        'dijkstra',
        'bidirectional',
        'dstar',
        'astar',
      ]) {
        await page.getByRole('combobox', { name: 'Algorithm 1' }).selectOption(alg)
        await page.waitForFunction(
          (id) =>
            document
              .querySelector('.pane')
              ?.getAttribute('aria-label')
              .startsWith(document.querySelector('select').selectedOptions[0].textContent) &&
            document.querySelector('select').value === id,
          alg,
        )
        if (alg === 'weighted') await page.locator('.weight input').press('ArrowRight')
        await verifyFit()
      }
      await click('Starting point, City Hall')
      await page.getByPlaceholder('Find a street in this area').fill('Wall Street')
      await click('Wall Street')
      await button('Starting point, Wall Street').waitFor()
      await click('Reset example')
      await click('Close road')
      const pos = await button('Move start').boundingBox()
      await page.mouse.click(pos.x + 52, pos.y + 19)
      await visible('.blockedList')
      await click('Reset example')
      await click('How to use Waypoint')
      await click('Close dialog')
      for (const city of ['London', 'Tunis', 'Tokyo', 'Paris', 'San Francisco', 'New York City']) {
        await page.locator('.city').click()
        await page.getByRole('dialog').getByText(city, { exact: false }).first().click()
        await page.locator('.city span').getByText(city, { exact: true }).waitFor()
        await visible('.stats')
        assert.doesNotMatch(await page.locator('.stats').innerText(), /No route/)
      }
      // A service failure must leave the presets usable.
      await page.route('https://photon.komoot.io/**', (r) => r.abort())
      await page.locator('.city').click()
      await page.getByLabel('Search cities').fill('Beijing')
      await click('Search')
      await page.getByText(/Could not load live data/).waitFor()
      await click('Close dialog')
      await visible('.stats')
    }
    console.log('Passed browser checks at', width, height)
    await page.close()
  }
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [320, 640],
    [820, 940],
  ])
    await test(w, h)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server?.httpServer.close()
}
