import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(viteConfig, defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    // 要測的多半是操作 DOM 的純函式（autolink、譯文插入），不用真的瀏覽器
    environment: 'jsdom',
  },
}))
