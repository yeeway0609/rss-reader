// 稍後閱讀：從 iOS 捷徑或 app 內貼上的網址，存成內建 read_later feed 底下的文章。
// 先建一筆只有網址的佔位文章就回應（捷徑不用等抓取），全文在背景抓好再補上；
// 抓不到的話佔位文章留著，打開時前端看到沒有 content 會自動開全文模式再試一次
import {
  findReadLaterEntry, insertReadLaterEntry, bumpReadLaterEntry, updateReadLaterEntry, getSettings,
} from './db.js'
import { fetchPage, parsePage, extractArticle, PageError } from './readability.js'
import { TRANSLATION_DEFAULTS } from './translate.js'

export class ReadLaterError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

// 只是追蹤用、不影響內容的 query 參數，去掉之後同一篇文章才認得出是重複
const TRACKING_PARAM = /^(utm_\w+|fbclid|gclid|dclid|msclkid|igshid|igsh|mc_cid|mc_eid|_hsenc|_hsmi|ref_src|ref_url)$/i

/** 從分享進來的文字取出網址（有些 app 分享的是「標題 + 網址」的文字）並去掉追蹤參數 */
export function normalizeUrl(raw) {
  const text = String(raw ?? '').trim()
  const candidate = /^https?:\/\//i.test(text) ? text : text.match(/https?:\/\/[^\s<>"']+/i)?.[0]
  if (!candidate) throw new ReadLaterError('沒有找到網址')
  let url
  try { url = new URL(candidate) } catch { throw new ReadLaterError('網址格式不正確') }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ReadLaterError('只支援 http／https 網址')
  // 先複製成陣列再刪：邊走 searchParams 的 iterator 邊 delete，會跳過緊接在被刪參數後面的那一個
  // oxlint-disable-next-line unicorn/no-useless-spread
  for (const key of [...url.searchParams.keys()]) if (TRACKING_PARAM.test(key)) url.searchParams.delete(key)
  url.hash = ''
  return url.href
}

const hostOf = (url) => new URL(url).hostname.replace(/^www\./, '')

/* ---- 語言判斷：決定要不要自動翻譯 ---- */
const count = (text, re) => text.match(re)?.length ?? 0

/** 粗略判斷文字的語言：zh / ja / ko / en（拉丁字母）/ other；文字太少回 null */
export function detectLang(text) {
  const sample = String(text ?? '').slice(0, 5000)
  const letters = count(sample, /\p{L}/gu)
  if (letters < 40) return null
  const kana = count(sample, /[\p{Script=Hiragana}\p{Script=Katakana}]/gu)
  const hangul = count(sample, /\p{Script=Hangul}/gu)
  const han = count(sample, /\p{Script=Han}/gu)
  const latin = count(sample, /\p{Script=Latin}/gu)
  if (kana / letters > 0.05) return 'ja'
  if (hangul / letters > 0.2) return 'ko'
  if (han / letters > 0.3) return 'zh'
  if (latin / letters > 0.6) return 'en'
  return 'other'
}

/** 稍後閱讀的文章要不要自動翻譯：設定開著、翻譯服務設好了，而且文章語言跟目標語言不同 */
export function shouldAutoTranslate(lang) {
  const settings = getSettings()
  if (settings.readLaterAutoTranslate === false) return false
  const cfg = { ...TRANSLATION_DEFAULTS, ...settings.translation }
  if (!cfg.baseUrl || !cfg.model || !lang) return false
  return lang !== cfg.targetLang.split('-')[0]
}

/* ---- 抽 metadata ---- */
function meta(document, ...keys) {
  for (const key of keys) {
    const el = document.querySelector(`meta[property="${key}"], meta[name="${key}"]`)
    const value = el?.getAttribute('content')?.trim()
    if (value) return value
  }
  return null
}

function parseDate(value) {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

/** JSON-LD 的 datePublished（很多新聞網站只放在這裡） */
function jsonLdDate(document) {
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    const match = script.textContent.match(/"datePublished"\s*:\s*"([^"]+)"/)
    const time = parseDate(match?.[1])
    if (time) return time
  }
  return null
}

function absolute(url, base) {
  if (!url) return null
  try { return new URL(url, base).href } catch { return null }
}

/** 把網頁整理成要寫進 entries 的欄位 */
export function articleFromHtml(html, pageUrl) {
  const document = parsePage(html, pageUrl)
  // Readability 會改動 DOM，metadata 要先讀
  const metaInfo = {
    title: meta(document, 'og:title', 'twitter:title'),
    siteName: meta(document, 'og:site_name', 'application-name'),
    image: absolute(meta(document, 'og:image', 'og:image:url', 'twitter:image'), pageUrl),
    author: meta(document, 'author', 'article:author', 'twitter:creator'),
    publishedAt: parseDate(meta(document, 'article:published_time', 'og:published_time', 'date', 'pubdate'))
      ?? jsonLdDate(document)
      ?? parseDate(document.querySelector('time[datetime]')?.getAttribute('datetime')),
  }
  const article = extractArticle(document, pageUrl)
  const text = (article.textContent ?? '').replace(/\s+/g, ' ').trim()
  return {
    title: metaInfo.title || article.title || hostOf(pageUrl),
    siteName: metaInfo.siteName || article.siteName || hostOf(pageUrl),
    author: article.byline || metaInfo.author,
    image: metaInfo.image,
    publishedAt: metaInfo.publishedAt ?? parseDate(article.publishedTime),
    content: article.content,
    snippet: (article.excerpt?.trim() || text).slice(0, 240),
    lang: detectLang(text),
  }
}

// 同一篇正在背景抓的話不要重複抓
const inFlight = new Set()

async function fillEntry(id, url, html) {
  if (inFlight.has(id)) return
  inFlight.add(id)
  try {
    const page = html ? { html, url } : await fetchPage(url)
    updateReadLaterEntry(id, articleFromHtml(page.html, page.url))
  } catch (err) {
    const reason = err instanceof PageError ? err.message : String(err.message ?? err).slice(0, 200)
    console.warn(`[read-later] 抓取失敗 ${url}：${reason}`)
  } finally {
    inFlight.delete(id)
  }
}

/**
 * 存一個網址。html 是呼叫端自己帶的網頁原始碼（登入後才看得到的頁面用），沒帶就由 server 抓。
 * 回傳 { id, created }；created 為 false 表示原本就存過，這次只是移回最上面
 */
export function saveReadLater({ url: rawUrl, html }) {
  const url = normalizeUrl(rawUrl)
  const existing = findReadLaterEntry(url)
  if (existing) {
    bumpReadLaterEntry(existing.id)
    // 上次沒抓到內容，或這次有帶網頁原始碼，就再抓一次
    if (!existing.content || html) fillEntry(existing.id, url, html)
    return { id: existing.id, created: false }
  }
  const id = insertReadLaterEntry({ url, title: url, siteName: hostOf(url) })
  fillEntry(id, url, html)
  return { id, created: true }
}
