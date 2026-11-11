// 條目內文翻譯：把內文拆成段落交給 OpenAI 相容的 chat completions API。
// 回應是串流：先送「骨架」（原文，每個要翻的段落標上 data-fl-seg="i"），
// 再一段一段送譯文，前端收到就插到對應段落後面（雙語對照，見 web/src/lib/translation.ts）。
// 模型那邊也用 stream: true，批次切法跟不串流時一樣，所以請求數與 token 用量不變。
// 結果不存 DB，快取交給前端。
import { parseHTML } from 'linkedom'
import sanitizeHtml from 'sanitize-html'
import { getEntry, getReadabilityContent, getSettings } from './db.js'

// 不綁定特定服務：任何 OpenAI 相容的 chat completions API 都能用（Gemini、OpenAI、DeepSeek、OpenRouter、Ollama…）
export const TRANSLATION_DEFAULTS = {
  baseUrl: '',
  apiKey: '',
  model: '',
  targetLang: 'zh-TW',
}

const LANGUAGES = {
  'zh-TW': {
    name: 'Traditional Chinese (Taiwan)',
    extra: 'Write in Traditional Chinese as used in Taiwan, with Taiwanese vocabulary (e.g. 軟體、程式、影片、網路、資料、伺服器、使用者、預設) and full-width punctuation.',
  },
  'zh-CN': { name: 'Simplified Chinese', extra: '' },
  en: { name: 'English', extra: '' },
  ja: { name: 'Japanese', extra: '' },
}

export class TranslateError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.status = status
  }
}

/* ---- 拆段落 ---- */

const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'aside', 'header', 'footer', 'main', 'nav',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'figure', 'figcaption',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
  'details', 'summary', 'pre', 'hr', 'video', 'audio', 'iframe',
])
/** 要翻的區塊：本身沒有區塊子元素（是葉節點）、裡面有文字 */
const CANDIDATE_TAGS = new Set([
  'p', 'div', 'section', 'article', 'aside', 'header', 'footer', 'main',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'figcaption', 'li', 'dt', 'dd', 'td', 'th', 'summary',
])
/** 這些區塊在後面插一個同名兄弟會破壞結構（多一個項目符號、多一格），譯文改插在元素內部 */
const INNER_TAGS = new Set(['li', 'dt', 'dd', 'td', 'th', 'summary'])
/** 整棵子樹都不翻 */
const SKIP_TAGS = new Set(['pre', 'script', 'style', 'svg', 'math', 'video', 'audio', 'iframe', 'noscript'])
/** 原樣保留在譯文裡、不送去翻的行內元素 */
const VERBATIM_TAGS = new Set(['code', 'kbd', 'samp', 'br', 'math'])
/** 譯文裡不要重複出現的媒體 */
const MEDIA_TAGS = new Set(['img', 'picture', 'video', 'audio', 'iframe', 'svg', 'source'])

const tagOf = (el) => el.tagName.toLowerCase()
const isBlock = (node) => node.nodeType === 1 && BLOCK_TAGS.has(tagOf(node))
const hasBlockChild = (el) => Array.from(el.childNodes).some(isBlock)

/** 只算會送去翻的文字（排除程式碼、媒體） */
function translatableText(node) {
  if (node.nodeType === 3) return node.textContent
  if (node.nodeType !== 1) return ''
  const tag = tagOf(node)
  if (VERBATIM_TAGS.has(tag) || MEDIA_TAGS.has(tag) || SKIP_TAGS.has(tag)) return ''
  return Array.from(node.childNodes).map(translatableText).join('')
}
const hasLetters = (node) => /\p{L}/u.test(translatableText(node))

/**
 * 區塊裡混著文字和子區塊時（例如 `<li>文字<ul>…</ul></li>`、或內文最外層直接是文字），
 * 把連續的行內內容包成 div，讓每段文字都落在某個葉節點區塊裡。
 */
function normalize(container, doc, isRoot) {
  const children = Array.from(container.childNodes)
  if (isRoot || children.some(isBlock)) {
    let run = []
    const flush = () => {
      if (run.some(hasLetters)) {
        const wrap = doc.createElement('div')
        run[0].before(wrap)
        for (const n of run) wrap.append(n)
      }
      run = []
    }
    for (const n of children) {
      if (isBlock(n)) flush()
      else run.push(n)
    }
    flush()
  }
  for (const n of Array.from(container.childNodes)) {
    if (isBlock(n) && !SKIP_TAGS.has(tagOf(n))) normalize(n, doc, false)
  }
}

function collectBlocks(container, out) {
  for (const el of Array.from(container.children)) {
    const tag = tagOf(el)
    if (SKIP_TAGS.has(tag)) continue
    if (!BLOCK_TAGS.has(tag)) continue
    if (!hasBlockChild(el)) {
      if (CANDIDATE_TAGS.has(tag) && hasLetters(el)) out.push(el)
    } else {
      collectBlocks(el, out)
    }
  }
}

/* ---- 行內標記換成代號 ---- */

const escapeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/**
 * 把區塊內容轉成 `文字 <t1>連結</t1> <t2/>` 這種格式送給模型：
 * 屬性（href 等）留在本地，模型改不到；程式碼整段換成自閉合代號，原樣放回
 */
function encodeBlock(el) {
  const map = new Map()
  let n = 0
  const walk = (node) => {
    if (node.nodeType === 3) return escapeText(node.textContent)
    if (node.nodeType !== 1) return ''
    const tag = tagOf(node)
    if (MEDIA_TAGS.has(tag)) return ''
    const id = ++n
    if (VERBATIM_TAGS.has(tag)) {
      map.set(id, { html: node.outerHTML })
      return `<t${id}/>`
    }
    const attrs = Array.from(node.attributes)
      .filter((a) => a.name !== 'id')
      .map((a) => ` ${a.name}="${escapeAttr(a.value)}"`)
      .join('')
    map.set(id, { open: `<${tag}${attrs}>`, close: `</${tag}>` })
    return `<t${id}>${Array.from(node.childNodes).map(walk).join('')}</t${id}>`
  }
  const text = Array.from(el.childNodes).map(walk).join('').replace(/\s+/g, ' ').trim()
  return { text, map }
}

const FRAGMENT_SANITIZE = {
  allowedTags: sanitizeHtml.defaults.allowedTags.concat(['br']),
  allowedAttributes: { a: ['href', 'title', 'target', 'rel'] },
  allowedSchemes: ['http', 'https', 'mailto'],
}

function decodeBlock(translated, map) {
  const html = translated.replace(/<(\/?)t(\d+)\s*(\/?)>/g, (_m, closing, num, selfClosing) => {
    const entry = map.get(Number(num))
    if (!entry) return ''
    if (entry.html) return closing ? '' : entry.html
    if (selfClosing) return ''
    return closing ? entry.close : entry.open
  })
  return sanitizeHtml(html, FRAGMENT_SANITIZE).trim()
}

/* ---- 呼叫模型 ---- */

function buildPrompt(targetLang) {
  const lang = LANGUAGES[targetLang] ?? { name: targetLang, extra: '' }
  return [
    `You are a professional translator. Translate every string in the "segments" array of the user's JSON into ${lang.name}.`,
    'Rules:',
    '1. Reply with JSON only, in the form {"translations": ["...", "..."]}. The array must have the same length and order as "segments": exactly one translation per segment.',
    '2. Markers such as <t1>…</t1> and <t2/> are formatting placeholders. Keep each one in the translation around the corresponding words. Do not add, remove or rename them.',
    '3. Keep product names, brand names, code, commands, file names, URLs and personal names in their original form.',
    '4. Output the translations only, with no explanations or notes.',
    lang.extra,
  ].filter(Boolean).join('\n')
}

function errorMessage(body) {
  try {
    const json = JSON.parse(body)
    const err = Array.isArray(json) ? json[0]?.error : json.error
    return err?.message ?? body
  } catch {
    return body
  }
}

/**
 * 從模型串流回來的文字裡，邊收邊抓 {"translations": ["…", "…"]} 陣列中已經寫完的字串。
 * 模型照順序輸出，所以第 k 個寫完的字串就是第 k 段的譯文
 */
function createTranslationsScanner(onString) {
  let buf = ''
  let pos = -1
  let count = 0
  const scan = () => {
    if (pos < 0) {
      const key = buf.indexOf('"translations"')
      if (key < 0) return
      const bracket = buf.indexOf('[', key)
      if (bracket < 0) return
      pos = bracket + 1
    }
    for (;;) {
      while (pos < buf.length && /[\s,]/.test(buf[pos])) pos++
      // 不是字串開頭：陣列結束（]），或還沒收到
      if (pos >= buf.length || buf[pos] !== '"') return
      let end = pos + 1
      let escaped = false
      for (; end < buf.length; end++) {
        const c = buf[end]
        if (escaped) escaped = false
        else if (c === '\\') escaped = true
        else if (c === '"') break
      }
      if (end >= buf.length) return
      let value
      try {
        value = JSON.parse(buf.slice(pos, end + 1))
      } catch {
        return
      }
      pos = end + 1
      onString(count++, value)
    }
  }
  return (chunk) => {
    buf += chunk
    scan()
  }
}

/** 讀 OpenAI 相容的 SSE 串流（data: {...choices[0].delta.content}），把文字片段交給 onText，回傳完整內容 */
async function readEventStream(res, onText, signal) {
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  let content = ''
  const handleLine = (line) => {
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (!data || data === '[DONE]') return
    let json
    try {
      json = JSON.parse(data)
    } catch {
      return
    }
    if (json.error) throw new Error(json.error.message ?? 'stream error')
    const text = json.choices?.[0]?.delta?.content ?? ''
    if (text) {
      content += text
      onText(text)
    }
  }
  for (;;) {
    let chunk
    try {
      chunk = await reader.read()
    } catch (err) {
      if (signal?.aborted) throw signal.reason ?? err
      throw err
    }
    if (chunk.done) break
    pending += decoder.decode(chunk.value, { stream: true })
    const lines = pending.split(/\r?\n/)
    pending = lines.pop()
    for (const line of lines) handleLine(line)
  }
  pending += decoder.decode()
  if (pending) handleLine(pending)
  return content
}

/**
 * signal：同一篇其他批次撞到上限時用來中斷還在跑的請求
 * onPartial(k, text)：有給就用串流，第 k 段的譯文一寫完就先回報（最後還是會整批驗證段數）
 */
async function callModel(cfg, segments, signal, onPartial) {
  const started = Date.now()
  const log = (result) => console.log(`[translate] model call: ${segments.length} segments, ${segments.reduce((n, t) => n + t.length, 0)} chars, ${onPartial ? 'stream' : 'no-stream'} → ${result} (${Date.now() - started}ms)`)
  const url = new URL('chat/completions', cfg.baseUrl.endsWith('/') ? cfg.baseUrl : `${cfg.baseUrl}/`)
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      // 本機服務（Ollama 等）不需要 key，沒填就不送 Authorization
      headers: { 'Content-Type': 'application/json', ...(cfg.apiKey && { Authorization: `Bearer ${cfg.apiKey}` }) },
      // 不送 temperature 等取樣參數：部分模型（例如 OpenAI 的推理模型）只接受預設值，送了會直接報錯
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: buildPrompt(cfg.targetLang) },
          { role: 'user', content: JSON.stringify({ segments }) },
        ],
        ...(onPartial && { stream: true }),
      }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
    })
  } catch (err) {
    throw new TranslateError(`無法連線到翻譯服務：${err.message}`)
  }
  if (!res.ok) {
    const body = await res.text()
    log(`HTTP ${res.status}`)
    const detail = errorMessage(body).slice(0, 200)
    if (res.status === 401 || res.status === 403) throw new TranslateError(`API key 無效或沒有權限：${detail}`, 400)
    if (res.status === 404) throw new TranslateError(`找不到模型或 API 位址錯誤：${detail}`, 400)
    // 429 RESOURCE_EXHAUSTED：RPM／TPM／RPD 任一項超過都會回這個
    if (res.status === 429) {
      // Gemini 撞到每日上限時 quotaId 會帶 PerDay，等幾秒也不會恢復
      const daily = /PerDay/i.test(body)
      const err = new TranslateError(daily ? '已達翻譯服務的每日使用上限' : '已達翻譯服務的使用上限，請稍後再試', 429)
      err.retryAfterMs = retryHintMs(res, body)
      err.daily = daily
      throw err
    }
    throw new TranslateError(`翻譯服務回應 ${res.status}：${detail}`)
  }
  let content
  // 有些服務不支援串流、會忽略 stream 直接回一般 JSON：看 content-type 分辨
  if (onPartial && /text\/event-stream/i.test(res.headers.get('content-type') ?? '')) {
    const scanner = createTranslationsScanner((k, text) => {
      if (k < segments.length && typeof text === 'string') onPartial(k, text)
    })
    content = await readEventStream(res, scanner, signal)
  } else {
    const json = await res.json()
    content = json.choices?.[0]?.message?.content ?? ''
  }
  // 有些模型會把 JSON 包在 ```json 區塊裡
  const start = content.indexOf('{')
  const end = content.lastIndexOf('}')
  const parsed = start >= 0 && end > start ? JSON.parse(content.slice(start, end + 1)) : null
  const translations = parsed?.translations
  log(Array.isArray(translations) && translations.length === segments.length ? 'ok' : `mismatch (${Array.isArray(translations) ? translations.length : 'no array'})`)
  if (!Array.isArray(translations) || translations.length !== segments.length
    || !translations.every((t) => typeof t === 'string')) {
    throw new Error('segment count mismatch')
  }
  return translations
}

/** 429 時服務建議的等待時間：Retry-After header，或 Gemini 錯誤內容裡的 RetryInfo.retryDelay（"30s"） */
function retryHintMs(res, body) {
  const header = Number(res.headers.get('retry-after'))
  if (Number.isFinite(header) && header > 0) return header * 1000
  const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body)
  return m ? Number(m[1]) * 1000 : null
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason)
  const timer = setTimeout(resolve, ms)
  signal?.addEventListener('abort', () => {
    clearTimeout(timer)
    reject(signal.reason)
  }, { once: true })
})

/* 撞到每分鐘上限（RPM／TPM）通常等幾秒就恢復：先等再重試，最多兩次。
 * 每日上限、或服務要求等太久的就直接停，免得畫面卡著不動 */
const RATE_LIMIT_BACKOFF_MS = [2000, 5000]
const RATE_LIMIT_MAX_WAIT_MS = 20_000

async function callModelWithRetry(cfg, segments, signal, onPartial) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await callModel(cfg, segments, signal, onPartial)
    } catch (err) {
      if (!(err instanceof TranslateError) || err.status !== 429 || err.daily) throw err
      if (attempt >= RATE_LIMIT_BACKOFF_MS.length) throw err
      const wait = (err.retryAfterMs ?? RATE_LIMIT_BACKOFF_MS[attempt]) + Math.random() * 500
      if (wait > RATE_LIMIT_MAX_WAIT_MS) throw err
      try {
        await sleep(wait, signal)
      } catch {
        throw err
      }
    }
  }
}

/**
 * 一批翻不好（段數不對、JSON 壞掉）就重試一次；還是不行就逐段翻，個別失敗的段落留原文。
 * API 本身回錯（key 無效、上限重試後仍失敗…）直接往上丟。
 * emit(k, text|null)：第 k 段的譯文。串流時先送出的段落，若整批最後驗證失敗（模型可能合併了段落，
 * 導致後面全部錯位），重試後會再 emit 一次覆蓋；最後仍翻不出來的送 null，前端會把先前插的譯文拿掉
 */
async function translateBatch(cfg, segments, signal, emit) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = await callModelWithRetry(cfg, segments, signal, emit)
      out.forEach((t, k) => emit(k, t))
      return
    } catch (err) {
      if (err instanceof TranslateError || signal?.aborted) throw err
    }
  }
  if (segments.length === 1) {
    emit(0, null)
    return
  }
  for (let k = 0; k < segments.length; k++) {
    if (signal?.aborted) return
    await translateBatch(cfg, [segments[k]], signal, (_j, t) => emit(k, t))
  }
}

const BATCH_CHARS = 4000
const BATCH_SEGMENTS = 40
const CONCURRENCY = 2

function toBatches(texts) {
  const batches = []
  let cur = []
  let size = 0
  texts.forEach((text, index) => {
    if (cur.length && (size + text.length > BATCH_CHARS || cur.length >= BATCH_SEGMENTS)) {
      batches.push(cur)
      cur = []
      size = 0
    }
    cur.push(index)
    size += text.length
  })
  if (cur.length) batches.push(cur)
  return batches
}

/**
 * 翻譯每段文字，每段一有結果（或結果變了）就呼叫 onSegment(i, text|null)。
 * signal：前端斷線時中斷，不再消耗額度
 */
async function translateTexts(cfg, texts, onSegment, signal) {
  const queue = toBatches(texts)
  const last = new Map()
  const emitFor = (batch) => (k, text) => {
    const i = batch[k]
    if (i == null || last.get(i) === text) return
    if (text == null && !last.has(i)) return
    last.set(i, text)
    onSegment(i, text)
  }
  // 任一批 API 回錯（例如上限重試後仍失敗）就整篇停下：中斷另一個還在跑的請求，佇列剩下的也不送，免得繼續消耗額度
  const controller = new AbortController()
  const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
  const worker = async () => {
    while (queue.length && !combined.aborted) {
      const batch = queue.shift()
      await translateBatch(cfg, batch.map((i) => texts[i]), combined, emitFor(batch))
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))
  } catch (err) {
    controller.abort()
    throw err
  }
}

/* ---- 對外 ---- */

export function translationConfig() {
  const cfg = { ...TRANSLATION_DEFAULTS, ...(getSettings().translation ?? {}) }
  if (!cfg.baseUrl || !cfg.model) throw new TranslateError('請先到設定填入翻譯服務的 API 位址與模型', 400)
  return cfg
}

/** 拆段落：回傳骨架 HTML（要翻的段落標上 data-fl-seg="i"）與每段要送去翻的文字 */
function prepareHtml(html) {
  const { document } = parseHTML(`<!doctype html><html><body><div id="fl-root">${html}</div></body></html>`)
  const root = document.getElementById('fl-root')
  normalize(root, document, true)
  const blocks = []
  collectBlocks(root, blocks)
  if (!blocks.length) throw new TranslateError('這個條目沒有可以翻譯的文字', 422)
  blocks.forEach((block, i) => block.setAttribute('data-fl-seg', String(i)))
  const encoded = blocks.map(encodeBlock)
  return { skeleton: root.innerHTML, encoded }
}

/**
 * 準備好要翻的內容（找不到條目、沒設定等錯誤會在這裡直接丟，還來得及回一般的錯誤狀態碼）。
 * 回傳的 run(send, signal) 開始翻譯，透過 send 依序送出：
 *   { type: 'skeleton', html, total }
 *   { type: 'seg', i, html }      html 為 null 表示這段翻不出來，拿掉先前送過的譯文
 *   { type: 'error', message }    中途失敗（已送出的段落仍然有效）
 *   { type: 'done', translated }
 * source：'content' 翻 RSS 原本的內容；'readability' 翻全文模式抓回來的全文
 */
export function prepareEntryTranslation(entryId, source) {
  const cfg = translationConfig()
  let html
  if (source === 'readability') {
    const row = getReadabilityContent(entryId)
    if (!row) throw new TranslateError('not found', 404)
    if (!row.content) throw new TranslateError('全文還沒抓取完成', 409)
    html = row.content
  } else {
    const entry = getEntry(entryId)
    if (!entry) throw new TranslateError('not found', 404)
    html = entry.content
  }
  if (!html) throw new TranslateError('這個條目沒有內容可以翻譯', 422)
  const { skeleton, encoded } = prepareHtml(html)

  return async (send, signal) => {
    send({ type: 'skeleton', html: skeleton, total: encoded.length })
    const done = new Set()
    const started = Date.now()
    console.log(`[translate] entry ${entryId} (${source}): ${encoded.length} segments, ${toBatches(encoded.map((e) => e.text)).length} batches`)
    try {
      await translateTexts(cfg, encoded.map((e) => e.text), (i, text) => {
        const fragment = text == null ? '' : decodeBlock(text, encoded[i].map)
        if (fragment) done.add(i)
        else if (!done.delete(i)) return
        send({ type: 'seg', i, html: fragment || null })
      }, signal)
    } catch (err) {
      if (signal?.aborted) {
        console.log(`[translate] entry ${entryId}: client disconnected, aborted`)
        return
      }
      const message = err instanceof TranslateError ? err.message : `翻譯失敗：${String(err.message ?? err).slice(0, 200)}`
      send({ type: 'error', message })
      return
    }
    console.log(`[translate] entry ${entryId}: ${done.size}/${encoded.length} segments translated (${Date.now() - started}ms)`)
    if (!done.size) send({ type: 'error', message: '翻譯服務沒有回傳可用的結果，請稍後再試' })
    else send({ type: 'done', translated: done.size })
  }
}

/** 設定頁的「測試連線」：翻一句話 */
export async function testTranslation() {
  const cfg = translationConfig()
  const [sample] = await callModel(cfg, ['Hello! This is a translation test.']).catch((err) => {
    if (err instanceof TranslateError) throw err
    throw new TranslateError('模型有回應，但格式不符合預期，請換一個模型試試')
  })
  return { sample, model: cfg.model }
}
