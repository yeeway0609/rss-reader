import { createServer } from 'node:http'

/** 開一個本機 HTTP 伺服器當外部服務的替身（RSS、網頁、翻譯 API），回傳 { url, requests, close } */
export async function startServer(handler) {
  const requests = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const record = { method: req.method, url: req.url, headers: req.headers, body }
    requests.push(record)
    try {
      await handler(req, res, record)
    } catch (err) {
      res.writeHead(500).end(String(err))
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise((resolve) => {
      server.closeAllConnections()
      server.close(resolve)
    }),
  }
}

/** 等到 check() 回傳 truthy（背景工作，例如稍後閱讀補抓全文） */
export async function waitFor(check, { timeout = 3000, interval = 20 } = {}) {
  const started = Date.now()
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() - started > timeout) throw new Error('waitFor timeout')
    await new Promise((r) => setTimeout(r, interval))
  }
}
