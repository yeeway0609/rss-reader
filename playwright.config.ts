import { defineConfig, devices } from '@playwright/test'

// e2e 跑的是 web/dist（生產建置）：pnpm test:e2e 會先 build 再跑
const PORT = 4599

export default defineConfig({
  testDir: 'e2e',
  // 所有測試共用同一個伺服器與資料庫：依序跑，彼此用不同的文章避免互相影響
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: process.env.CI ? 'line' : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } }, testIgnore: /mobile\.spec/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec/ },
  ],
  webServer: {
    command: 'node e2e/start-server.mjs',
    url: `http://localhost:${PORT}/api/feeds`,
    env: { E2E_PORT: String(PORT) },
    // 每次都用全新的資料
    reuseExistingServer: false,
    timeout: 30_000,
  },
})
