import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const header = (page: Page) => page.getByRole('banner')
const main = (page: Page) => page.getByRole('main')
const account = (page: Page, name: string) =>
  header(page).getByRole('button', { name: '帳號，' + name, exact: true })
const login = (page: Page) => header(page).getByRole('button', { name: '登入', exact: true })

async function menu(page: Page, name: string, action: '作答紀錄' | '帳號設定' | '登出') {
  await account(page, name).click()
  await header(page).getByRole('button', { name: action, exact: true }).click()
}

async function checkLayout(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([])
}

test('private history, account preferences and deletion across two independent devices', async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(60_000)
  // Only the local disposable backend should receive these signups and writes.
  expect(new URL(baseURL!).hostname).toMatch(/^(127\.0\.0\.1|localhost|\[::1\])$/)
  const username = 'trial_' + randomUUID().slice(0, 8)
  const password = randomUUID()
  const original = '試用讀者'
  const renamed = '試用讀者二號'

  async function enterCredentials(device: Page) {
    await main(device).getByLabel('帳號', { exact: true }).fill(username)
    await main(device).getByLabel('密碼', { exact: true }).fill(password)
  }

  async function signIn(device: Page) {
    await login(device).click()
    await enterCredentials(device)
    await main(device).getByRole('button', { name: '登入', exact: true }).click()
  }

  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await login(page).click()
  await main(page).getByRole('button', { name: '註冊', exact: true }).click()
  await expect(main(page).getByLabel('顯示名稱')).toBeVisible()
  await checkLayout(page)
  await enterCredentials(page)
  await main(page).getByLabel('顯示名稱').fill(original)
  await main(page).getByRole('button', { name: '建立帳號', exact: true }).click()
  await expect(account(page, original)).toBeVisible()

  await menu(page, original, '作答紀錄')
  await expect(main(page).getByRole('status')).toContainText('還沒有儲存')
  await main(page).getByRole('button', { name: '開始標註' }).click()
  await main(page).getByRole('button', { name: /^偏藍/ }).click()
  await main(page).getByRole('button', { name: /^偏綠/ }).click()
  await main(page).getByRole('button', { name: '下一家' }).click()
  await main(page).getByRole('button', { name: '略過這家' }).click()
  await header(page).getByRole('button', { name: /^總覽/ }).click()
  await main(page).getByRole('button', { name: '儲存這次回答', exact: true }).click()
  await expect(main(page).getByText(/已儲存這次回答/)).toBeVisible()

  await menu(page, original, '帳號設定')
  await main(page).getByLabel('顯示名稱').fill(renamed)
  await main(page).getByLabel('顯示模式').selectOption('dark')
  await main(page).getByRole('button', { name: '儲存設定' }).click()
  await expect(main(page).getByRole('status')).toContainText('設定已儲存')
  await expect(account(page, renamed)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await checkLayout(page)

  // No cookie or other browser state is copied from the registering device.
  const other = await browser.newContext({ baseURL, locale: 'zh-TW', colorScheme: 'light' })
  try {
    const second = await other.newPage()
    await second.goto('/')
    await expect(login(second)).toBeVisible()
    await signIn(second)
    await expect(account(second, renamed)).toBeVisible()
    await expect(second.locator('html')).toHaveAttribute('data-theme', 'dark')
    await menu(second, renamed, '作答紀錄')
    await expect(main(second).getByRole('status')).toHaveText('共 1 筆紀錄')
    await main(second).getByText('已答 1 家，略過 1 家').click()
    await expect(main(second).locator('dl dt')).toHaveText(['中央社', '公視新聞'])
    await expect(main(second).locator('dl dd')).toHaveText(['偏藍、偏綠', '略過'])
    await second.setViewportSize({ width: 320, height: 640 })
    await checkLayout(second)
    await main(second).getByRole('button', { name: '載入作答' }).click()
    await expect(main(second).getByRole('heading', { name: '我眼中的媒體' })).toBeVisible()
    await expect(main(second).getByRole('button', { name: '修改中央社', exact: true })).toHaveCount(2)
    await expect(main(second).getByRole('heading', { name: '略過', exact: true })).toBeVisible()

    await menu(second, renamed, '作答紀錄')
    second.once('dialog', dialog => dialog.accept())
    await main(second).getByRole('button', { name: '刪除', exact: true }).click()
    await expect(main(second).getByRole('status')).toContainText('已刪除')
    await menu(page, renamed, '作答紀錄')
    await expect(main(page).getByRole('status')).toContainText('還沒有儲存')

    page.once('dialog', dialog => dialog.accept())
    await menu(page, renamed, '登出')
    await expect(login(page)).toBeVisible()
    await expect(main(page).getByRole('button', { name: '貢獻觀察', exact: true })).toBeVisible()
    await page.reload()
    await signIn(page)
    await expect(account(page, renamed)).toBeVisible()

    await menu(second, renamed, '帳號設定')
    await main(second).getByText('刪除帳號', { exact: true }).click()
    const remove = main(second).getByRole('button', { name: '永久刪除帳號' })
    await expect(remove).toBeDisabled()
    await main(second).getByLabel('請輸入 DELETE 確認').fill('DELETE')
    await expect(remove).toBeEnabled()
    await remove.click()
    await expect(login(second)).toBeVisible()

    // Removing the account must invalidate the other device's session, too.
    await page.reload()
    await signIn(page)
    await expect(main(page).getByRole('alert')).toContainText('帳號或密碼有誤')
  } finally {
    await other.close()
  }
})

test('editing the saved summary allows another save, logout clears a second tab', async ({page,context,baseURL}) => {
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
  await page.goto('/')
  await login(page).click()
  await main(page).getByRole('button',{name:'註冊'}).click()
  await main(page).getByLabel('帳號',{exact:true}).fill('tabs_'+randomUUID().slice(0,8))
  await main(page).getByLabel('顯示名稱').fill('讀者')
  await main(page).getByLabel('密碼',{exact:true}).fill(randomUUID())
  await main(page).getByRole('button',{name:'建立帳號'}).click()
  await main(page).getByRole('button',{name:'貢獻觀察',exact:true}).click()
  await main(page).getByRole('button',{name:'逐家標註'}).click()
  await main(page).getByRole('button',{name:/^接觸不足/}).click()
  await main(page).getByRole('button',{name:'下一家'}).click()
  await main(page).getByRole('button',{name:/^接觸不足/}).click()
  await header(page).getByRole('button',{name:/^總覽/}).click()
  const save = main(page).getByRole('button',{name:'儲存這次回答'})
  await save.click()
  await expect(main(page).getByText('已儲存這次回答')).toBeVisible()
  await main(page).getByRole('button',{name:'中央社移回未分類'}).click()
  await expect(save).toBeEnabled()
  const other = await context.newPage()
  await other.goto('/')
  await menu(other,'讀者','登出')
  await expect(login(page)).toBeVisible()
  await expect(main(page).getByRole('button',{name:'貢獻觀察',exact:true})).toBeVisible()
})
