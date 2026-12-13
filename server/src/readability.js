// Readability 全文抓取（對應 Folo 的 readability / source_content 機制）
import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import { getReadabilityContent, setReadabilityContent } from './db.js'
import { sanitizeEntryHtml } from './fetcher.js'
import { fetchText, HttpStatusError } from './fetch-text.js'

export class PageError extends Error {
  constructor(message, status, options) {
    super(message, options)
    this.status = status
  }
}

/** 用一般瀏覽器的 UA 抓網頁，回傳 HTML 與轉址後的最終網址 */
export async function fetchPage(url) {
  try {
    const { text, url: finalUrl } = await fetchText(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    })
    return { html: text, url: finalUrl }
  } catch (err) {
    if (err instanceof HttpStatusError) throw new PageError(`原文回應 ${err.status}`, 502, { cause: err })
    throw err
  }
}

/**
 * 從網頁 HTML 抽出正文；document 另外回傳，呼叫端可以再讀 <meta>。
 * Readability 會改動 DOM，meta 要在呼叫之前讀，所以這裡分兩步：先 parse 再 extract
 */
export function parsePage(html, pageUrl) {
  const { document } = parseHTML(html)
  // 相對路徑轉絕對，圖片才會正常顯示
  const base = document.createElement('base')
  base.href = pageUrl
  document.head?.prepend(base)
  for (const el of document.querySelectorAll('img[src], a[href]')) {
    const attr = el.tagName === 'IMG' ? 'src' : 'href'
    // 頁內錨點（註腳等）保持 #fn1，sanitize 時才認得出是頁內連結
    if (attr === 'href' && el.getAttribute('href').startsWith('#')) continue
    try { el.setAttribute(attr, new URL(el.getAttribute(attr), pageUrl).href) } catch { /* 保留原值 */ }
  }
  return document
}

/** 回傳 Readability 的結果（content 已 sanitize），抽不出正文時丟 PageError */
export function extractArticle(document, pageUrl) {
  const article = new Readability(document, { charThreshold: 100 }).parse()
  if (!article?.content) throw new PageError('無法從原文抽出正文', 422)
  return { ...article, content: sanitizeEntryHtml(article.content, pageUrl) }
}

export async function fetchReadability(entryId) {
  const row = getReadabilityContent(entryId)
  if (!row) return { error: 'not found', status: 404 }
  if (row.content) return { content: row.content }
  if (!row.url) return { error: '這篇沒有原文連結', status: 422 }

  try {
    const page = await fetchPage(row.url)
    const { content } = extractArticle(parsePage(page.html, page.url), page.url)
    setReadabilityContent(entryId, content)
    return { content }
  } catch (err) {
    if (err instanceof PageError) return { error: err.message, status: err.status }
    throw err
  }
}
