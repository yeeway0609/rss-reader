import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { IMG_PROXY_ALLOW } from '../src/img-cache.js'

it('前端改走圖片代理的網域（web/src/api.ts 的 CORP_BLOCKED）與後端白名單 IMG_PROXY_ALLOW 一致', () => {
  const api = readFileSync(join(import.meta.dirname, '../../web/src/api.ts'), 'utf8')
  expect(api).toContain(`const CORP_BLOCKED = ${IMG_PROXY_ALLOW}\n`)
})
