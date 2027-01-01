import { expect, test, type Page } from '@playwright/test'

const sidebar = (page: Page) => page.getByRole('complementary')
const reader = (page: Page) => page.getByRole('navigation')
const viewTab = (page: Page, name: string) => sidebar(page).getByRole('button', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Rust 2026 roadmap')).toBeVisible()
})

test('打開文章：顯示內文、網址帶上文章 id、標成已讀', async ({ page }) => {
  await expect(viewTab(page, '文章')).toHaveText('3')
  await page.getByText('Understanding SQLite WAL').click()

  await expect(page).toHaveURL(/\/timeline\/articles\/all\/\d+$/)
  await expect(page.getByRole('link', { name: 'Understanding SQLite WAL' })).toBeVisible()
  await expect(page.getByRole('code').getByText('PRAGMA journal_mode = WAL;')).toBeVisible()
  await expect(viewTab(page, '文章')).toHaveText('2')

  await page.reload()
  await expect(page.getByRole('link', { name: 'Understanding SQLite WAL' })).toBeVisible()

  await reader(page).getByRole('button', { name: '標記為未讀' }).click()
  await expect(viewTab(page, '文章')).toHaveText('3')
})

test('收藏後出現在收藏列表', async ({ page }) => {
  await page.getByText('Rust 2026 roadmap').click()
  await reader(page).getByRole('button', { name: '收藏', exact: true }).click()

  await sidebar(page).getByRole('button', { name: '收藏', exact: true }).click()
  await expect(page).toHaveURL(/\/collections/)
  const items = page.locator('[data-entry-id]')
  await expect(items).toHaveCount(1)
  await expect(items).toContainText('Rust 2026 roadmap')
})

test('翻譯：譯文插在原文後面', async ({ page }) => {
  await page.getByText('CSS anchor positioning').click()
  await reader(page).getByRole('button', { name: '翻譯' }).click()
  await expect(page.getByText('【譯】Anchor positioning is finally here.')).toBeVisible()
  await expect(page.getByRole('main').getByRole('paragraph').filter({ hasText: /^Anchor positioning is finally here\.$/ })).toBeVisible()
})

test('⌘K 搜尋並跳到文章', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k')
  const dialog = page.getByRole('dialog', { name: '搜尋' })
  await dialog.getByRole('combobox', { name: '搜尋' }).fill('sqlite')
  await dialog.getByRole('option', { name: /Understanding SQLite WAL/ }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('link', { name: 'Understanding SQLite WAL' })).toBeVisible()
})

test('只顯示未讀時從搜尋打開文章，那篇仍留在列表上', async ({ page, request }) => {
  const feeds = await (await request.get('/api/feeds')).json() as { id: number; url: string }[]
  const feedId = feeds.find((f) => f.url.endsWith('/articles.xml'))!.id
  const all = await (await request.get(`/api/entries?feedId=${feedId}`)).json() as { id: number; title: string }[]
  const entryId = all.find((e) => e.title === 'CSS anchor positioning')!.id
  const settings = await (await request.get('/api/settings')).json() as object
  await request.post(`/api/entries/${entryId}/state`, { data: { read: false } })
  await request.put('/api/settings', { data: { ...settings, unreadOnly: true } })
  try {
    await page.goto(`/timeline/articles/${feedId}`)
    const row = page.locator('[data-entry-id]', { hasText: 'CSS anchor positioning' })
    await expect(row).toBeVisible()

    await page.keyboard.press('ControlOrMeta+k')
    const dialog = page.getByRole('dialog', { name: '搜尋' })
    await dialog.getByRole('combobox', { name: '搜尋' }).fill('anchor')
    const marked = page.waitForResponse((r) => r.url().endsWith(`/api/entries/${entryId}/state`))
    await dialog.getByRole('option', { name: /CSS anchor positioning/ }).click()
    await marked
    await page.waitForLoadState('networkidle')
    await expect(row).toBeVisible()
  } finally {
    await request.put('/api/settings', { data: settings })
    await request.post(`/api/entries/${entryId}/state`, { data: { read: false } })
  }
})

test('切換視圖：社群媒體與圖片', async ({ page }) => {
  await viewTab(page, '社群媒體').click()
  await expect(page).toHaveURL(/\/timeline\/social-media\//)
  await expect(page.getByText('Beautiful morning in the park')).toBeVisible()
  await expect(page.getByText('Second coffee of the day')).toBeVisible()

  await viewTab(page, '圖片').click()
  await expect(page).toHaveURL(/\/timeline\/pictures\//)
  await expect(page.getByRole('gridcell', { name: /Sunset/ })).toBeVisible()
  await expect(page.getByRole('gridcell', { name: /Mountains/ })).toBeVisible()
})

test('全部標記為已讀要按兩次確認', async ({ page }) => {
  await viewTab(page, '圖片').click()
  await expect(viewTab(page, '圖片')).toHaveText('2')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: '全部標記為已讀' }).click()
  await expect(main.getByRole('button', { name: '確認將全部標記為已讀？' })).toBeVisible()
  await expect(viewTab(page, '圖片')).toHaveText('2')
  await main.getByRole('button', { name: '確認將全部標記為已讀？' }).click()
  await expect(viewTab(page, '圖片')).toHaveText('0')
})

test('稍後閱讀：用 API 存網址，背景抓到全文後在列表與閱讀頁出現', async ({ page, request }) => {
  const feeds = await (await request.get('/api/feeds')).json() as { url: string }[]
  const fixtureBase = new URL(feeds.find((f) => f.url.endsWith('/articles.xml'))!.url).origin

  const res = await request.post('/api/service/read-later', { data: { url: `${fixtureBase}/page/hello?utm_source=e2e` } })
  expect(await res.json()).toMatchObject({ ok: true, created: true })

  await sidebar(page).getByRole('button', { name: '稍後閱讀' }).click()
  await expect(async () => {
    await page.reload()
    await expect(page.getByRole('main').getByText('Saved: hello').first()).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 10_000 })

  await page.getByRole('main').getByText('Saved: hello').first().click()
  await expect(page.getByText('Saved paragraph 0 with enough words')).toBeVisible()
})

test('稍後閱讀：移除正在看的文章後不會跳到下一篇，剛讀過的仍留在列表上', async ({ page, request }) => {
  const feeds = await (await request.get('/api/feeds')).json() as { id: number; url: string; kind: string }[]
  const fixtureBase = new URL(feeds.find((f) => f.url.endsWith('/articles.xml'))!.url).origin
  const readLaterId = feeds.find((f) => f.kind === 'read_later')!.id
  const settings = await (await request.get('/api/settings')).json() as object
  await request.put('/api/settings', { data: { ...settings, unreadOnly: true } })
  try {
    for (const name of ['third', 'second', 'first']) {
      await request.post('/api/service/read-later', { data: { url: `${fixtureBase}/page/${name}` } })
    }
    const row = (name: string) => page.locator('[data-entry-id]', { hasText: `Saved: ${name}` })
    await expect(async () => {
      await page.goto(`/timeline/articles/${readLaterId}`)
      for (const name of ['first', 'second', 'third']) await expect(row(name)).toBeVisible({ timeout: 1000 })
    }).toPass({ timeout: 10_000 })

    await row('third').click()
    await expect(page).toHaveURL(/\/\d+\/\d+$/)
    await row('first').click()
    await expect(page.getByRole('link', { name: 'Saved: first' })).toBeVisible()
    await row('first').click({ button: 'right' })
    await page.getByRole('menuitem', { name: '從稍後閱讀移除' }).click()

    await expect(row('first')).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`/timeline/articles/${readLaterId}$`))
    await page.waitForLoadState('networkidle')
    await expect(row('third')).toBeVisible()
    const entries = await (await request.get(`/api/entries?feedId=${readLaterId}`)).json() as { title: string; read: number }[]
    expect(entries.find((e) => e.title === 'Saved: second')!.read).toBe(0)
    expect(entries.some((e) => e.title === 'Saved: first')).toBe(false)
  } finally {
    await request.put('/api/settings', { data: settings })
    const left = await (await request.get(`/api/entries?feedId=${readLaterId}`)).json() as { id: number; title: string }[]
    for (const e of left) if (/Saved: (first|second|third)/.test(e.title)) await request.delete(`/api/read-later/${e.id}`)
  }
})

test('按需載入的頁面：設定、發現都打得開', async ({ page }) => {
  await sidebar(page).getByRole('button', { name: '設定', exact: true }).click()
  await expect(page.getByText('介面語言')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('介面語言')).toBeHidden()

  await sidebar(page).getByRole('button', { name: '發現', exact: true }).click()
  await expect(page).toHaveURL(/\/discover$/)
  await expect(page.getByRole('heading', { name: '發現' })).toBeVisible()
})

test('按需載入的元件預載失敗，恢復連線後仍打得開', async ({ page }) => {
  const chunk = '**/assets/SettingsModal-*.js'
  await page.route(chunk, (route) => route.abort())
  const failed = page.waitForEvent('requestfailed', (r) => r.url().includes('SettingsModal-'))
  await page.reload()
  await failed
  // modulepreload 先失敗、接著 import() 才失敗：等請求都結束再放行，兩者才都算試過
  await page.waitForLoadState('networkidle')
  await page.unroute(chunk)
  await sidebar(page).getByRole('button', { name: '設定', exact: true }).click()
  await expect(page.getByText('介面語言')).toBeVisible()
})

test('列表：滑過才出現工具列，右鍵選單打開時才建', async ({ page }) => {
  const row = page.locator('[data-entry-id]', { hasText: 'CSS anchor positioning' })
  const other = page.locator('[data-entry-id]', { hasText: 'Understanding SQLite WAL' })
  await expect(row.getByTitle('更多操作')).toHaveCount(0)
  await row.hover()
  await expect(row.getByTitle('更多操作')).toBeVisible()
  await other.hover()
  await expect(other.getByTitle('更多操作')).toBeVisible()
  await expect(row.getByTitle('更多操作')).toHaveCount(0)

  await row.click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: '在新分頁中開啟' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
})

test('程式碼塊：shiki 上色、有複製鈕，不下載 Oniguruma wasm', async ({ page }) => {
  const wasm: string[] = []
  page.on('request', (r) => { if (/wasm/i.test(r.url())) wasm.push(r.url()) })
  await page.getByText('Understanding SQLite WAL').click()
  const block = page.locator('pre[data-highlighted]')
  await expect(block).toContainText('PRAGMA journal_mode = WAL;')
  await expect(page.getByTitle('複製程式碼')).toHaveCount(1)
  expect(wasm).toEqual([])
})

test('頻道圖載入失敗時改用網站的 icon', async ({ page }) => {
  await page.goto('/')
  const row = page.locator('[data-entry-id]', { hasText: 'CSS anchor positioning' })
  await expect(row.locator('img[src^="/api/favicon?host="]')).toBeVisible()
})

test('影片在貼文原位播放，不開燈箱，同時只播一部', async ({ page }) => {
  await page.goto('/')
  await viewTab(page, '社群媒體').click()
  const clip = page.locator('[data-entry-id]', { hasText: 'A portrait clip' })
  const mixed = page.locator('[data-entry-id]', { hasText: 'Clip with photos' })
  const state = (row: typeof clip) => row.locator('video[controls]').evaluate((v: HTMLVideoElement) => ({ paused: v.paused, muted: v.muted }))

  await clip.getByRole('button', { name: '播放影片' }).click()
  await expect.poll(() => state(clip)).toEqual({ paused: false, muted: false })
  await expect.poll(async () => {
    const box = (await clip.locator('video').boundingBox())!
    return box.width / box.height
  }).toBeCloseTo(36 / 64, 1)

  await expect(clip.locator('video')).toBeInViewport({ ratio: 0.99 })

  await mixed.getByRole('button', { name: '播放影片' }).click()
  await expect.poll(() => state(mixed)).toEqual({ paused: false, muted: false })
  expect((await state(clip)).paused).toBe(true)

  await mixed.locator('img[src$="/img/m2.png"]').click()
  const close = page.getByRole('button', { name: '關閉' })
  await expect(close).toBeVisible()
  await expect(page.locator('img[src$="/img/m2.png"]')).toHaveCount(3)
  await expect(page.locator('img[src$="/img/c2.png"]')).toHaveCount(0)
})
