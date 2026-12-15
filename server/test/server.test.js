// 真的開 port 才測得到的行為（@hono/node-server）
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { serve } from '@hono/node-server'
import { app } from '../src/app.js'
import { getTranslation, saveSettings } from '../src/db.js'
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
  it('前端斷線時翻譯照樣跑完並存起來，下次打開不用再打 API', async () => {
    let release
    const gate = new Promise((r) => { release = r })
    // 慢速的翻譯 API：等 gate 打開才回
    const llm = await startServer(async (_req, res, { body }) => {
      await gate
      const { segments } = JSON.parse(JSON.parse(body).messages[1].content)
      const content = JSON.stringify({ translations: segments.map((s) => `譯:${s}`) })
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content } }] }))
    })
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
      release()
      await waitFor(() => getTranslation(id, 'content', 'zh-TW'))
      const again = await fetch(`${base}/api/entries/${id}/translate`, {
        method: 'POST', body: '{}', headers: { 'content-type': 'application/json' },
      })
      expect((await again.text()).trim().split('\n').map((l) => JSON.parse(l)).at(-1)).toEqual({ type: 'done', translated: 1 })
      expect(llm.requests.length).toBe(1)
    } finally {
      await llm.close()
    }
  })
})
