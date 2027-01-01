import { createHash } from 'node:crypto'
import { parseHTML } from 'linkedom'
import sanitizeHtml from 'sanitize-html'
import {
  getEntry, getReadabilityContent, getSettings, getTranslation, pruneCaches, saveTranslation, translationPrefetchCandidates,
} from './db.js'
import { fetchReadability } from './readability.js'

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

const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'aside', 'header', 'footer', 'main', 'nav',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'figure', 'figcaption',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
  'details', 'summary', 'pre', 'hr', 'video', 'audio', 'iframe',
])
const CANDIDATE_TAGS = new Set([
  'p', 'div', 'section', 'article', 'aside', 'header', 'footer', 'main',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'figcaption', 'li', 'dt', 'dd', 'td', 'th', 'summary',
])
const SKIP_TAGS = new Set(['pre', 'script', 'style', 'svg', 'math', 'video', 'audio', 'iframe', 'noscript'])
const VERBATIM_TAGS = new Set(['code', 'kbd', 'samp', 'br', 'math'])
const MEDIA_TAGS = new Set(['img', 'picture', 'video', 'audio', 'iframe', 'svg', 'source'])

const tagOf = (el) => el.tagName.toLowerCase()
const isBlock = (node) => node.nodeType === 1 && BLOCK_TAGS.has(tagOf(node))
const hasBlockChild = (el) => Array.from(el.childNodes).some(isBlock)

function translatableText(node) {
  if (node.nodeType === 3) return node.textContent
  if (node.nodeType !== 1) return ''
  const tag = tagOf(node)
  if (VERBATIM_TAGS.has(tag) || MEDIA_TAGS.has(tag) || SKIP_TAGS.has(tag)) return ''
  return Array.from(node.childNodes).map(translatableText).join('')
}
const hasLetters = (node) => /\p{L}/u.test(translatableText(node))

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

const escapeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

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

async function translateTexts(cfg, texts, onSegment, concurrency = CONCURRENCY) {
  const queue = toBatches(texts)
  const last = new Map()
  const emitFor = (batch) => (k, text) => {
    const i = batch[k]
    if (i == null || last.get(i) === text) return
    if (text == null && !last.has(i)) return
    last.set(i, text)
    onSegment(i, text)
  }
  const controller = new AbortController()
  const { signal } = controller
  const worker = async () => {
    while (queue.length && !signal.aborted) {
      const batch = queue.shift()
      await translateBatch(cfg, batch.map((i) => texts[i]), signal, emitFor(batch))
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker))
  } catch (err) {
    controller.abort()
    throw err
  }
}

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

function sourceHtml(entryId, source) {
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
  return html
}

const hashHtml = (html) => createHash('sha1').update(html).digest('hex')

class TranslationJob {
  events = []
  listeners = new Set()
  finished = false

  emit(event) {
    this.events.push(event)
    for (const fn of this.listeners) fn(event)
  }

  finish() {
    this.finished = true
    for (const fn of this.listeners) fn(null)
    this.listeners.clear()
  }

  pipe(send, signal) {
    for (const e of this.events) send(e)
    if (this.finished || signal?.aborted) return Promise.resolve()
    return new Promise((resolve) => {
      const listener = (event) => {
        if (event) return send(event)
        resolve()
      }
      this.listeners.add(listener)
      signal?.addEventListener('abort', () => {
        this.listeners.delete(listener)
        resolve()
      }, { once: true })
    })
  }
}

const jobs = new Map()
const jobKey = (entryId, source, lang) => `${entryId}:${source}:${lang}`
let userJobs = 0

function replayCached(cached, send) {
  const total = cached.skeleton.match(/data-fl-seg="/g)?.length ?? 0
  send({ type: 'skeleton', html: cached.skeleton, total })
  let translated = 0
  for (const [i, html] of Object.entries(cached.segments)) {
    if (!html) continue
    translated++
    send({ type: 'seg', i: Number(i), html })
  }
  send({ type: 'done', translated })
}

async function translateItems(cfg, items, concurrency) {
  const texts = []
  const owners = []
  for (const item of items) {
    item.done = new Set()
    item.segments = {}
    item.job.emit({ type: 'skeleton', html: item.skeleton, total: item.encoded.length })
    item.encoded.forEach((e, i) => {
      texts.push(e.text)
      owners.push([item, i])
    })
  }
  const started = Date.now()
  const label = items.map((it) => `${it.entryId}(${it.source})`).join(', ')
  console.log(`[translate] entries ${label}: ${texts.length} segments, ${toBatches(texts).length} batches`)
  let failure = null
  try {
    await translateTexts(cfg, texts, (g, text) => {
      const [item, i] = owners[g]
      const fragment = text == null ? '' : decodeBlock(text, item.encoded[i].map)
      if (fragment) item.done.add(i)
      else if (!item.done.delete(i)) return
      item.segments[i] = fragment || null
      item.job.emit({ type: 'seg', i, html: fragment || null })
    }, concurrency)
  } catch (err) {
    failure = err
  }
  for (const item of items) {
    if (failure) {
      const message = failure instanceof TranslateError ? failure.message : `翻譯失敗：${String(failure.message ?? failure).slice(0, 200)}`
      item.job.emit({ type: 'error', message })
    } else if (!item.done.size) {
      item.job.emit({ type: 'error', message: '翻譯服務沒有回傳可用的結果，請稍後再試' })
    } else {
      try {
        saveTranslation(item.entryId, item.source, item.lang, { hash: item.hash, skeleton: item.skeleton, segments: item.segments })
      } catch (err) {
        console.log(`[translate] entry ${item.entryId}: cache not saved (${err.message})`)
      }
      item.job.emit({ type: 'done', translated: item.done.size })
    }
    jobs.delete(jobKey(item.entryId, item.source, item.lang))
    item.job.finish()
  }
  console.log(`[translate] entries ${label}: ${failure ? `failed (${failure.message})` : 'done'} (${Date.now() - started}ms)`)
  return failure
}

export function translationConfig() {
  const cfg = { ...TRANSLATION_DEFAULTS, ...getSettings().translation }
  if (!cfg.baseUrl || !cfg.model) throw new TranslateError('請先到設定填入翻譯服務的 API 位址與模型', 400)
  return cfg
}

/**
 * 回傳的 run(send, signal) 透過 send 依序送出：
 *   { type: 'skeleton', html, total }
 *   { type: 'seg', i, html }      html 為 null 表示這段翻不出來，拿掉先前送過的譯文
 *   { type: 'error', message }    中途失敗（已送出的段落仍然有效）
 *   { type: 'done', translated }
 * signal 只停止送出，不中斷翻譯
 */
export function prepareEntryTranslation(entryId, source) {
  const cfg = translationConfig()
  const html = sourceHtml(entryId, source)
  const hash = hashHtml(html)
  const lang = cfg.targetLang
  const cached = getTranslation(entryId, source, lang)
  if (cached?.hash === hash) {
    console.log(`[translate] entry ${entryId} (${source}): cache hit`)
    return async (send) => replayCached(cached, send)
  }
  const key = jobKey(entryId, source, lang)
  let job = jobs.get(key)
  if (!job) {
    const { skeleton, encoded } = prepareHtml(html)
    job = new TranslationJob()
    jobs.set(key, job)
    userJobs++
    translateItems(cfg, [{ entryId, source, lang, hash, skeleton, encoded, job }], CONCURRENCY)
      .catch((err) => console.error('[translate]', err))
      .finally(() => { userJobs-- })
  }
  return (send, signal) => job.pipe(send, signal)
}

export const PREFETCH = {
  maxAgeMs: 3 * 86_400_000,
  maxEntries: 30,
  gapMs: 5000,
  cooldownMs: 10 * 60_000,
  dailyCooldownMs: 6 * 3_600_000,
}

let prefetchRunning = false
let prefetchCooldownUntil = 0

export function resetTranslationPrefetch() {
  prefetchCooldownUntil = 0
}

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function prefetchItem(cfg, row) {
  const source = !row.hasContent || (row.autoReadability && row.url) ? 'readability' : 'content'
  if (source === 'readability') {
    if (!row.url) return null
    const result = await fetchReadability(row.id).catch(() => null)
    if (!result?.content) return null
  }
  const lang = cfg.targetLang
  if (jobs.has(jobKey(row.id, source, lang))) return null
  let html
  try {
    html = sourceHtml(row.id, source)
  } catch {
    return null
  }
  const hash = hashHtml(html)
  if (getTranslation(row.id, source, lang)?.hash === hash) return null
  try {
    return { entryId: row.id, source, lang, hash, ...prepareHtml(html) }
  } catch {
    return null
  }
}

export async function prefetchTranslations() {
  if (prefetchRunning) return { status: 'running', translated: 0 }
  if (Date.now() < prefetchCooldownUntil) return { status: 'cooldown', translated: 0 }
  let cfg
  try {
    cfg = translationConfig()
  } catch {
    return { status: 'not-configured', translated: 0 }
  }
  prefetchRunning = true
  let translated = 0
  try {
    const rows = translationPrefetchCandidates(Date.now() - PREFETCH.maxAgeMs, PREFETCH.maxEntries * 3)
    let group = []
    let groupChars = 0
    let picked = 0
    let first = true
    const flush = async () => {
      if (!group.length) return null
      const items = group
      group = []
      groupChars = 0
      if (!first) await sleepMs(PREFETCH.gapMs)
      first = false
      // oxlint-disable-next-line eslint/no-unmodified-loop-condition -- 其他請求會在 await 期間改它
      while (userJobs > 0) await sleepMs(500)
      const ready = items.filter((it) => !jobs.has(jobKey(it.entryId, it.source, it.lang)))
      if (!ready.length) return null
      for (const it of ready) {
        it.job = new TranslationJob()
        jobs.set(jobKey(it.entryId, it.source, it.lang), it.job)
      }
      const failure = await translateItems(cfg, ready, 1)
      if (!failure) translated += ready.length
      return failure
    }
    for (const row of rows) {
      if (picked >= PREFETCH.maxEntries) break
      const item = await prefetchItem(cfg, row)
      if (!item) continue
      picked++
      const chars = item.encoded.reduce((n, e) => n + e.text.length, 0)
      if (group.length && groupChars + chars > BATCH_CHARS) {
        const failure = await flush()
        if (failure) return stopPrefetch(failure, translated)
      }
      group.push(item)
      groupChars += chars
    }
    const failure = await flush()
    if (failure) return stopPrefetch(failure, translated)
    if (translated) console.log(`[translate] prefetch: ${translated} entries translated`)
    return { status: 'done', translated }
  } finally {
    prefetchRunning = false
  }
}

function stopPrefetch(failure, translated) {
  if (failure instanceof TranslateError && failure.status === 429) {
    prefetchCooldownUntil = Date.now() + (failure.daily ? PREFETCH.dailyCooldownMs : PREFETCH.cooldownMs)
  }
  console.log(`[translate] prefetch stopped after ${translated} entries: ${failure.message}`)
  return { status: 'stopped', translated }
}

export const CACHE_RETENTION_DAYS = 30

export function pruneTranslationCaches(now = Date.now()) {
  const lang = { ...TRANSLATION_DEFAULTS, ...getSettings().translation }.targetLang
  const result = pruneCaches({ days: CACHE_RETENTION_DAYS, lang, now })
  if (result.translations || result.readability) {
    console.log(`[cache] pruned ${result.translations} translations, ${result.readability} full texts`)
  }
  return result
}

export function startCacheCleanup() {
  const run = () => {
    try {
      pruneTranslationCaches()
    } catch (err) {
      console.error(`[cache] cleanup failed: ${err.message}`)
    }
  }
  run()
  setInterval(run, 24 * 3_600_000)
}

export async function testTranslation() {
  const cfg = translationConfig()
  const [sample] = await callModel(cfg, ['Hello! This is a translation test.']).catch((err) => {
    if (err instanceof TranslateError) throw err
    throw new TranslateError('模型有回應，但格式不符合預期，請換一個模型試試')
  })
  return { sample, model: cfg.model }
}
