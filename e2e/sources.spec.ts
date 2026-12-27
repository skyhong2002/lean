import { expect, test } from '@playwright/test'
import { directory } from '../server/media'
import { newsFeed } from '../server/news'

test('品牌改名後仍能依顯示名稱找報導，來源時間和過期事件分開處理', async ({ page }) => {
  expect(new URL(test.info().project.use.baseURL!).hostname).toBe('127.0.0.1')
  const now = Date.parse('2026-12-01T04:00:00Z')
  const newName = '測試新社名'
  const media = directory({
    generatedAt: '2026-12-01T03:59:00Z', totals: { last24h: 30, publishingMedia24h: 2 },
    media: [{ media: 'cna', title: newName, icon: '', last24h: 1 }],
  }, now)
  const article = {
    id: 1, media: 'cna', mediaTitle: '測試舊社名', title: '測試交通報導',
    publishedAt: '2026-12-01T03:30:00Z', url: 'https://example.org/report',
  }
  const feed = newsFeed({ generatedAt: '2026-12-01T03:59:50Z', articles: [article] }, {
    generatedAt: '2026-12-01T03:55:00Z', eventHour: '2026-12-01T03:00:00Z',
    events: [{ major: ['過期事件'], href: '/eve/1/', articles: [article] }],
  }, now)
  await page.route('**/api/me', route => route.fulfill({ json: { user: null, google: false, media: true } }))
  await page.route('**/api/media', route => route.fulfill({ json: { ...media, validFor: 240000 } }))
  await page.route('**/api/news', route => route.fulfill({ json: feed }))
  await page.goto('/#/insights')
  const sources = page.locator('.origins')
  await sources.locator('summary').click()
  await expect(sources.getByRole('link', { name: newName })).toHaveAttribute('href', 'https://www.cna.com.tw/')
  await expect(sources.locator('li')).toContainText('別名含 中央社')
  await expect(sources.locator('time').first()).toHaveAttribute('datetime', media.generatedAt)
  await expect(sources.locator('time').last()).toHaveAttribute('datetime', media.fetchedAt)
  await expect(sources).toContainText('公開查詢不代表取得文章或圖示的重製授權')
  await page.getByRole('button', { name: '新聞與議題' }).click()
  await expect(page.getByText('暫時無法取得同題報導。')).toBeVisible()
  await expect(page.locator('.news-story strong')).toHaveText(newName)
  await expect(page.locator('.news-story time')).toHaveAttribute('datetime', article.publishedAt)
  await expect(page.locator('.news-source time')).toHaveAttribute('datetime', feed.generatedAt)
  for (const query of [article.mediaTitle, newName]) {
    await page.getByLabel('搜尋標題或媒體').fill(query)
    await expect(page.getByRole('link', { name: /測試交通報導/ })).toHaveAttribute('href', article.url)
  }
})
