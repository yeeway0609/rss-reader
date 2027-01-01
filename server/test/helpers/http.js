import { createServer } from 'node:http'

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

export async function waitFor(check, { timeout = 3000, interval = 20 } = {}) {
  const started = Date.now()
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() - started > timeout) throw new Error('waitFor timeout')
    await new Promise((r) => setTimeout(r, interval))
  }
}
