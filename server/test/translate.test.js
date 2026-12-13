import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { saveSettings, setReadabilityContent } from '../src/db.js'
import { prepareEntryTranslation, testTranslation, TranslateError } from '../src/translate.js'
import { addEntry, addFeed, resetDb } from './helpers/db.js'
import { startServer } from './helpers/http.js'

/* 假的 OpenAI 相容 API：預設把每段加上「譯:」前綴；個別測試可以換掉 respond */
let server
let respond
const defaultRespond = (segments) => ({ translations: segments.map((s) => `譯:${s}`) })

function sendCompletion(res, content, stream) {
  if (!stream) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify({ choices: [{ message: { content } }] }))
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  // 故意切成小片段：字串會被切在中間，考驗串流解析
  for (let i = 0; i < content.length; i += 7) {
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: content.slice(i, i + 7) } }] })}\n\n`)
  }
  res.end('data: [DONE]\n\n')
}

beforeAll(async () => {
  server = await startServer((req, res, { body }) => {
    const payload = JSON.parse(body)
    const { segments } = JSON.parse(payload.messages[1].content)
    const out = respond(segments, req)
    if (out?.status) return res.writeHead(out.status, out.headers ?? {}).end(out.body ?? '')
    const content = typeof out === 'string' ? out : JSON.stringify(out)
    sendCompletion(res, content, payload.stream)
  })
})
afterAll(() => server.close())
beforeEach(() => {
  resetDb()
  respond = defaultRespond
  saveSettings({ translation: { baseUrl: `${server.url}/v1`, apiKey: 'sk-test', model: 'test-model', targetLang: 'zh-TW' } })
})

/** 跑完整個翻譯，回傳送出的事件 */
async function translate(entryId, source = 'content') {
  const run = prepareEntryTranslation(entryId, source)
  const events = []
  await run((e) => events.push(e))
  return events
}
const entryWith = (content) => addEntry(addFeed(), { content })

describe('prepareEntryTranslation', () => {
  it('先送骨架，再逐段送譯文，最後 done', async () => {
    const id = entryWith('<h2>Title</h2><p>Hello world</p>')
    const events = await translate(id)
    expect(events[0]).toEqual({
      type: 'skeleton',
      html: '<h2 data-fl-seg="0">Title</h2><p data-fl-seg="1">Hello world</p>',
      total: 2,
    })
    expect(events.filter((e) => e.type === 'seg').sort((a, b) => a.i - b.i)).toEqual([
      { type: 'seg', i: 0, html: '譯:Title' },
      { type: 'seg', i: 1, html: '譯:Hello world' },
    ])
    expect(events.at(-1)).toEqual({ type: 'done', translated: 2 })
  })

  it('送 API key、模型與目標語言', async () => {
    const before = server.requests.length
    await translate(entryWith('<p>Hi</p>'))
    const req = server.requests[before]
    expect(req.url).toBe('/v1/chat/completions')
    expect(req.headers.authorization).toBe('Bearer sk-test')
    const payload = JSON.parse(req.body)
    expect(payload.model).toBe('test-model')
    expect(payload.messages[0].content).toMatch(/Traditional Chinese \(Taiwan\)/)
  })

  it('連結屬性留在本地，程式碼原樣放回，不送去給模型', async () => {
    const id = entryWith('<p>Read <a href="https://x.example/">the docs</a> and run <code>npm i</code></p>')
    let sent
    respond = (segments) => {
      sent = segments
      return { translations: ['閱讀<t1>文件</t1>並執行<t2/>'] }
    }
    const events = await translate(id)
    expect(sent).toEqual(['Read <t1>the docs</t1> and run <t2/>'])
    expect(events.find((e) => e.type === 'seg').html)
      .toBe('閱讀<a href="https://x.example/">文件</a>並執行<code>npm i</code>')
  })

  it('模型亂加的代號與危險標籤會被拿掉', async () => {
    const id = entryWith('<p>Hello</p>')
    respond = () => ({ translations: ['你好<t9>x</t9><script>alert(1)</script><img src=x onerror=alert(1)>'] })
    const seg = (await translate(id)).find((e) => e.type === 'seg')
    expect(seg.html).toBe('你好x')
  })

  it('不翻程式碼區塊與只有媒體的段落；文字和子清單混在一起時都翻得到', async () => {
    const id = entryWith('<pre>code here</pre><p><img src="a.png"></p><ul><li>item<ul><li>nested</li></ul></li></ul>')
    let sent
    respond = (segments) => {
      sent = segments
      return defaultRespond(segments)
    }
    await translate(id)
    expect(sent).toEqual(['item', 'nested'])
  })

  it('串流回應也能逐段解析（字串被切在中間、含跳脫字元）', async () => {
    const id = entryWith('<p>a</p><p>b</p>')
    respond = () => ({ translations: ['第一段 "引號"', '第二段\\n'] })
    const segs = (await translate(id)).filter((e) => e.type === 'seg')
    expect(segs.map((e) => e.html)).toEqual(['第一段 "引號"', '第二段\\n'])
  })

  it('模型把 JSON 包在 ``` 區塊裡也接受', async () => {
    const id = entryWith('<p>a</p>')
    respond = (segments) => '```json\n' + JSON.stringify(defaultRespond(segments)) + '\n```'
    expect((await translate(id)).at(-1)).toEqual({ type: 'done', translated: 1 })
  })

  it('段數對不上時重試，再不行就逐段翻；個別翻不出來的留原文', async () => {
    const id = entryWith('<p>ok</p><p>bad</p>')
    respond = (segments) => {
      // 整批送來時永遠少一段；逐段送時 bad 那段回壞掉的 JSON
      if (segments.length > 1) return { translations: ['只有一段'] }
      if (segments[0] === 'bad') return 'not json'
      return defaultRespond(segments)
    }
    const events = await translate(id)
    const final = new Map()
    for (const e of events.filter((x) => x.type === 'seg')) final.set(e.i, e.html)
    expect(final.get(0)).toBe('譯:ok')
    // 串流時先送的錯位譯文要被收回（null）
    expect(final.get(1) ?? null).toBeNull()
    expect(events.at(-1)).toEqual({ type: 'done', translated: 1 })
  })

  it('API key 錯誤直接停下並回報', async () => {
    const id = entryWith('<p>a</p>')
    respond = () => ({ status: 401, body: JSON.stringify({ error: { message: 'bad key' } }) })
    const events = await translate(id)
    expect(events.at(-1)).toEqual({ type: 'error', message: 'API key 無效或沒有權限：bad key' })
  })

  it('撞到每日上限不重試', async () => {
    const id = entryWith('<p>a</p>')
    const before = server.requests.length
    respond = () => ({ status: 429, body: '{"error":{"message":"quota","details":[{"quotaId":"GenerateRequestsPerDay"}]}}' })
    const events = await translate(id)
    expect(events.at(-1)).toEqual({ type: 'error', message: '已達翻譯服務的每日使用上限' })
    expect(server.requests.length - before).toBe(1)
  })

  it('每分鐘上限照 Retry-After 等一下再重試', async () => {
    const id = entryWith('<p>a</p>')
    let calls = 0
    respond = (segments) => (++calls === 1 ? { status: 429, headers: { 'Retry-After': '0.05' }, body: '{}' } : defaultRespond(segments))
    const events = await translate(id)
    expect(calls).toBe(2)
    expect(events.at(-1)).toEqual({ type: 'done', translated: 1 })
  })

  it('翻全文模式抓回來的內容', async () => {
    const id = entryWith('<p>summary</p>')
    setReadabilityContent(id, '<p>full text</p>')
    const events = await translate(id, 'readability')
    expect(events.find((e) => e.type === 'seg').html).toBe('譯:full text')
  })

  it.each([
    ['沒設定翻譯服務', () => { saveSettings({}); return entryWith('<p>a</p>') }, 'content', 400],
    ['找不到條目', () => 999999, 'content', 404],
    ['全文還沒抓', () => entryWith('<p>a</p>'), 'readability', 409],
    ['沒有內容', () => entryWith(''), 'content', 422],
    ['沒有文字可翻', () => entryWith('<p><img src="a.png"></p>'), 'content', 422],
  ])('%s：在開始串流前就丟錯（狀態碼 %#）', (_name, setup, source, status) => {
    const id = setup()
    let error
    try { prepareEntryTranslation(id, source) } catch (err) { error = err }
    expect(error).toBeInstanceOf(TranslateError)
    expect(error.status).toBe(status)
  })
})

describe('testTranslation', () => {
  it('翻一句話回傳結果', async () => {
    expect(await testTranslation()).toEqual({ sample: '譯:Hello! This is a translation test.', model: 'test-model' })
  })

  it('格式不對時給出可讀的錯誤', async () => {
    respond = () => 'I cannot do that'
    await expect(testTranslation()).rejects.toThrow(/格式不符合預期/)
  })
})
