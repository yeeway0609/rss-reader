import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const web = fileURLToPath(new URL('../../../web', import.meta.url))

export default {
  root: web,
  resolve: {
    alias: { '@': `${web}/src` },
    // 檢查檔在 web/ 外面，這些套件要從 web/node_modules 找
    dedupe: ['react', 'react-dom', '@tanstack/react-query'],
  },
  server: { fs: { strict: false } },
  test: {
    dir: here,
    include: ['**/*.check.ts'],
    environment: 'jsdom',
    disableConsoleIntercept: true,
    env: { SERVER_SRC: new URL('../../../server/src/', import.meta.url).href },
    testTimeout: 300_000,
    hookTimeout: 300_000,
  },
}
