// 條目內文翻譯：把內文拆成段落交給 OpenAI 相容的 chat completions API，
// 每段原文後面插入譯文（雙語對照）。前端用 CSS 決定要不要藏原文（只顯示譯文），
// 所以兩種顯示方式共用同一份結果，切換時不用重新翻。結果不存 DB，快取交給前端。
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

/** signal：同一篇其他批次撞到上限時用來中斷還在跑的請求 */
async function callModel(cfg, segments, signal) {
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
      }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
    })
  } catch (err) {
    throw new TranslateError(`無法連線到翻譯服務：${err.message}`)
  }
  if (!res.ok) {
    const body = await res.text()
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
  const json = await res.json()
  const content = json.choices?.[0]?.message?.content ?? ''
  // 有些模型會把 JSON 包在 ```json 區塊裡
  const start = content.indexOf('{')
  const end = content.lastIndexOf('}')
  const parsed = start >= 0 && end > start ? JSON.parse(content.slice(start, end + 1)) : null
  const translations = parsed?.translations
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

async function callModelWithRetry(cfg, segments, signal) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await callModel(cfg, segments, signal)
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

/** 一批翻不好（段數不對、JSON 壞掉）就重試一次；還是不行就逐段翻，個別失敗的段落留原文。
 * API 本身回錯（key 無效、上限重試後仍失敗…）直接往上丟 */
async function translateBatch(cfg, segments, signal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await callModelWithRetry(cfg, segments, signal)
    } catch (err) {
      if (err instanceof TranslateError) throw err
    }
  }
  if (segments.length === 1) return [null]
  const out = []
  for (const s of segments) {
    if (signal?.aborted) break
    out.push((await translateBatch(cfg, [s], signal))[0])
  }
  return out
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

/** 回傳每段的譯文（翻失敗的是 null） */
async function translateTexts(cfg, texts) {
  const results = new Array(texts.length).fill(null)
  const queue = toBatches(texts)
  // 任一批 API 回錯（例如上限重試後仍失敗）就整篇停下：中斷另一個還在跑的請求，佇列剩下的也不送，免得繼續消耗額度
  const controller = new AbortController()
  const worker = async () => {
    while (queue.length && !controller.signal.aborted) {
      const batch = queue.shift()
      const out = await translateBatch(cfg, batch.map((i) => texts[i]), controller.signal)
      batch.forEach((i, k) => { results[i] = out[k] })
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))
  } catch (err) {
    controller.abort()
    throw err
  }
  return results
}

/* ---- 對外 ---- */

export function translationConfig() {
  const cfg = { ...TRANSLATION_DEFAULTS, ...(getSettings().translation ?? {}) }
  if (!cfg.baseUrl || !cfg.model) throw new TranslateError('請先到設定填入翻譯服務的 API 位址與模型', 400)
  return cfg
}

/** 把一段 HTML 翻成雙語對照的 HTML */
export async function translateHtml(html, cfg) {
  const { document } = parseHTML(`<!doctype html><html><body><div id="fl-root">${html}</div></body></html>`)
  const root = document.getElementById('fl-root')
  normalize(root, document, true)
  const blocks = []
  collectBlocks(root, blocks)
  if (!blocks.length) throw new TranslateError('這個條目沒有可以翻譯的文字', 422)

  const encoded = blocks.map(encodeBlock)
  const translated = await translateTexts(cfg, encoded.map((e) => e.text))
  if (translated.every((t) => t == null)) throw new TranslateError('翻譯服務沒有回傳可用的結果，請稍後再試')

  blocks.forEach((block, i) => {
    if (translated[i] == null) return
    const html = decodeBlock(translated[i], encoded[i].map)
    if (!html) return
    const tag = tagOf(block)
    if (INNER_TAGS.has(tag)) {
      const original = document.createElement('span')
      original.setAttribute('data-fl-original', '')
      original.append(...Array.from(block.childNodes))
      const translation = document.createElement('div')
      translation.className = 'fl-translation'
      translation.setAttribute('data-fl-translation', '')
      translation.innerHTML = html
      block.append(original, translation)
    } else {
      block.setAttribute('data-fl-original', '')
      const translation = document.createElement(tag)
      translation.className = 'fl-translation'
      translation.setAttribute('data-fl-translation', '')
      translation.innerHTML = html
      block.after(translation)
    }
  })
  return root.innerHTML
}

/** source：'content' 翻 RSS 原本的內容；'readability' 翻全文模式抓回來的全文 */
export async function translateEntry(entryId, source) {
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
  return { content: await translateHtml(html, cfg) }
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
