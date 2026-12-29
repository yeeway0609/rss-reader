import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    // 每個測試檔在 setup 裡拿到自己的暫存 DATA_DIR，絕對不會開到 data/rss-reader.db
    setupFiles: ['test/setup.js'],
    // db.js 是模組層級的單例：每個檔案要有自己的模組實例（vitest 預設就是，這裡寫明）
    isolate: true,
    // 翻譯、稍後閱讀會印 log：只在測試失敗時顯示
    silent: 'passed-only',
  },
})
