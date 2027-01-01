import { expect, it } from 'vitest'
import { startServer } from './helpers/http.js'

it('連外網會被擋下，本機假伺服器照常連', async () => {
  const err = await fetch('http://rss.example/feed.xml').catch((e) => e)
  expect(err.cause?.message).toContain('測試不能連外網（rss.example）')
  const server = await startServer((_req, res) => res.end('ok'))
  expect(await (await fetch(server.url)).text()).toBe('ok')
  await server.close()
})
