// 手機版版面（PWA）：底部視圖切換、點文章進閱讀頁、返回
import { expect, test } from '@playwright/test'

test('手機版：列表 → 閱讀頁 → 返回，底部切換視圖', async ({ page }) => {
  await page.goto('/')
  const main = page.getByRole('main')
  await expect(main.getByText('Rust 2026 roadmap')).toBeVisible()

  await main.getByText('Understanding SQLite WAL').click()
  await expect(page).toHaveURL(/\/timeline\/articles\/all\/\d+$/)
  await expect(page.getByText('WAL mode lets readers and writers work together.').last()).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/timeline\/articles\/all$/)
  await expect(main.getByText('CSS anchor positioning')).toBeVisible()

  await page.getByRole('navigation').getByRole('button', { name: '社群媒體' }).click()
  await expect(page.getByText('Beautiful morning in the park')).toBeVisible()
})

/* 用 CDP 送真正的觸控事件（page.touchscreen 只能點） */
async function swipe(page: import('@playwright/test').Page, fromX: number, toX: number, y = 400) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fromX, y }] })
  const steps = 8
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: fromX + ((toX - fromX) * i) / steps, y }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

test('手機版：閱讀頁左右滑動換篇，螢幕邊緣起手的滑動不接手', async ({ page }) => {
  await page.goto('/')
  const main = page.getByRole('main')
  await main.getByText('Understanding SQLite WAL').click()
  await expect(page).toHaveURL(/\/timeline\/articles\/all\/\d+$/)
  // 閱讀頁是從右邊滑進來的：等它就定位再開始滑，不然觸控會打在底下的列表上
  const back = page.getByRole('button', { name: '返回' })
  await expect.poll(async () => (await back.boundingBox())?.x ?? 999).toBeLessThan(10)
  const first = page.url()
  const width = page.viewportSize()!.width

  // 往左滑：下一篇
  await swipe(page, width - 60, 60)
  await expect(page).not.toHaveURL(first)
  const second = page.url()

  // 從左右邊緣起手：留給系統的返回／前進手勢，就算兩邊都有文章也不換篇
  await swipe(page, 5, width - 60)
  await swipe(page, width - 5, 60)
  await page.waitForTimeout(400)
  expect(page.url()).toBe(second)

  // 往右滑：回到上一篇
  await swipe(page, 60, width - 60)
  await expect(page).toHaveURL(first)

  // 換篇用 replace，返回一次就回到列表
  await page.goBack()
  await expect(page).toHaveURL(/\/timeline\/articles\/all$/)
})

test('手機版：寬表格在自己的框裡橫捲，不會變成換篇', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('main').getByText('Rust 2026 roadmap').click()
  await expect(page).toHaveURL(/\/timeline\/articles\/all\/\d+$/)
  const back = page.getByRole('button', { name: '返回' })
  await expect.poll(async () => (await back.boundingBox())?.x ?? 999).toBeLessThan(10)
  const url = page.url()
  const width = page.viewportSize()!.width

  const box = page.locator('.table-scroll')
  const rect = (await box.boundingBox())!
  expect(rect.x + rect.width).toBeLessThanOrEqual(width)

  await swipe(page, width - 60, 60, rect.y + rect.height / 2)
  await expect.poll(() => box.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  await page.waitForTimeout(400)
  expect(page.url()).toBe(url)
})

test('主畫面 icon 是 16-bit PNG，iOS 深色模式才不會改成黑底', async ({ request }) => {
  for (const path of ['/apple-touch-icon.png', '/icon-192.png', '/icon-512.png']) {
    const res = await request.get(path)
    expect(res.headers()['content-type'], path).toBe('image/png')
    // PNG 檔頭第 24 個 byte 是 bit depth
    expect((await res.body())[24], path).toBe(16)
  }
})
