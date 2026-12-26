import { expect, test, type Page } from '@playwright/test'
import type { Topic } from '../src/topics/content'

const now = Date.parse('2026-12-01T04:00:00Z')
function topic(id: string, subject: string, minutes: number): Topic {
  return {
    poll: {
      id, version: 1, subject, question: '你怎麼看？', choices: ['贊成', '反對'], multiple: false,
      publishedAt: now - minutes * 60000, opensAt: now, closesAt: now + minutes * 60000,
      status: 'published', activity24h: null,
    },
    evidence: [{ title: '測試文件', kind: 'fact', url: 'https://example.org/', context: '背景', locator: '第一段', date: '2026-12-01' }],
    quiz: [], statements: [], related: [],
  }
}

async function openTopics(page: Page) {
  expect(new URL(test.info().project.use.baseURL!).hostname).toBe('127.0.0.1')
  await page.clock.setFixedTime(now)
  const topics = [topic('bus', '公車', 1), topic('rail', '鐵路', 2)]
  await page.route('**/api/content', route => route.fulfill({ json: { topics, materials: [] } }))
  await page.goto('/#/topics')
  await expect(page.getByRole('button', { name: /查看背景並作答/ })).toHaveCount(2)
}

test('私人理由在換題、重新整理和返回快取時清除，且不送出', async ({ page }) => {
  const marker = 'synthetic-note-56'
  const unexpected: string[] = []
  page.on('request', request => {
    if (request.method() !== 'GET' || JSON.stringify([request.url(), request.headers(), request.postData()]).includes(marker))
      unexpected.push(request.url())
  })
  await openTopics(page)
  const note = page.getByRole('textbox', { name: '選項沒說到的地方，你怎麼看？' })
  async function choose(subject: string) {
    await page.getByRole('button', { name: '：' + subject }).click()
    await page.getByText('補充理由（選填，僅供自己查看）').click()
    await expect(note).toHaveValue('')
  }
  await choose('公車')
  await note.fill(marker)
  await page.getByRole('button', { name: '贊成' }).click()
  await expect(note).toHaveValue(marker)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]))).not.toContain(marker)
  await page.getByRole('button', { name: '回到議題清單' }).click()
  await choose('鐵路')
  await note.fill(marker)
  await page.getByRole('button', { name: '回到議題清單' }).click()
  await choose('公車')
  await page.getByRole('button', { name: '回到議題清單' }).click()
  await choose('鐵路')
  await note.fill(marker)
  await page.reload()
  await choose('鐵路')
  await note.fill(marker)
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))
  await expect(note).toHaveValue('')
  // The app reloads on a persisted pageshow. Also check the field before that reload above.
  await Promise.all([
    page.waitForEvent('load'),
    page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))),
  ])
  await choose('鐵路')
  expect(unexpected).toEqual([])
})

for (const opened of [false, true]) test('切回前景時立即移除過期題，不等重新讀取完成：' + (opened ? '作答中' : '清單'), async ({ page }) => {
  await openTopics(page)
  await page.getByRole('button', { name: '熱門', exact: true }).click()
  await expect(page.getByText(/目前沒有熱門排序資料/)).toBeVisible()
  await expect(page.getByText(/\b0\s*(票|人作答|次作答)/)).toHaveCount(0)
  const choices = page.getByRole('button', { name: /查看背景並作答/ })
  await expect(choices).toHaveText(['查看背景並作答：公車', '查看背景並作答：鐵路'])
  if (opened) {
    await choices.first().click()
    await page.getByText('補充理由（選填，僅供自己查看）').click()
    await expect(page.getByRole('textbox', { name: '選項沒說到的地方，你怎麼看？' })).toBeVisible()
  }
  // Move the wall clock without firing suspended background timers. Neither
  // the session check nor the topic refresh can trigger a parent render yet.
  let resume!: () => void
  const pending = new Promise<void>(resolve => { resume = resolve })
  await page.route('**/api/**', async route => { await pending; await route.fallback() })
  try {
    await page.clock.setFixedTime(now + 60000)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(choices).toHaveText(['查看背景並作答：鐵路'])
    await expect(page.getByText('補充理由（選填，僅供自己查看）')).toHaveCount(0)
    if (!opened) await expect(page.getByText(/目前沒有熱門排序資料/)).toBeVisible()
  } finally { resume() }
})
