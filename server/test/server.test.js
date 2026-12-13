// 真的開 port 才測得到的行為（@hono/node-server）
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { serve } from '@hono/node-server'
import { app } from '../src/app.js'
import { saveSettings } from '../src/db.js'
import { addEntry, addFeed, resetDb } from './helpers/db.js'
import { startServer, waitFor } from './helpers/http.js'

let server
let base
beforeAll(async () => {
  resetDb()
  await new Promise((resolve) => {
    server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, (info) => {
      base = `http://127.0.0.1:${info.port}`
      resolve()
    })
  })
})
afterAll(() => new Promise((resolve) => server.close(resolve)))

describe('翻譯串流', () => {
  it('前端斷線時中斷還在跑的翻譯請求，不再消耗額度', async () => {
    let llmClosed = false
    // 慢速的翻譯 API：收到請求後一直不回，直到連線被對方關掉
    const llm = await startServer((req) => new Promise((resolve) => {
      req.socket.on('close', () => {
        llmClosed = true
        resolve()
      })
    }))
    try {
      saveSettings({ translation: { baseUrl: llm.url, model: 'm' } })
      const id = addEntry(addFeed(), { content: '<p>Hello</p>' })
      const client = new AbortController()
      const res = await fetch(`${base}/api/entries/${id}/translate`, {
        method: 'POST', body: '{}', headers: { 'content-type': 'application/json' }, signal: client.signal,
      })
      const reader = res.body.getReader()
      // 先收到骨架，表示已經開始串流、翻譯請求送出去了
      const first = new TextDecoder().decode((await reader.read()).value)
      expect(JSON.parse(first.split('\n')[0]).type).toBe('skeleton')
      await waitFor(() => llm.requests.length > 0)

      client.abort()
      await waitFor(() => llmClosed, { timeout: 3000 })
    } finally {
      await llm.close()
    }
  })
})
