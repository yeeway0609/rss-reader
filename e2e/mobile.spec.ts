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
