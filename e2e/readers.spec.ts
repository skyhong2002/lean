import { expect, test } from '@playwright/test'

test('public reader feed reconnects after a capacity or rate limit response', async ({ page }) => {
  await page.clock.install()
  await page.route('**/live', route => route.fulfill({ path: 'private/live/index.html', contentType: 'text/html' }))
  const responses = [503, 429, 200]
  await page.route('**/api/readers', async route => {
    const status = responses.shift() ?? 503
    await route.fulfill({ status, contentType: 'text/event-stream', body: status === 200 ? 'data: []\n\n' : '' })
  })
  await page.goto('/live')
  await expect(page.getByText(/正在重新連線/)).toBeVisible()
  await page.clock.fastForward(6000)
  await expect.poll(() => responses.length).toBe(1)
  await page.clock.fastForward(6000)
  await expect.poll(() => responses.length).toBe(0)
})
