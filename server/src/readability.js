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

/** 跟 extractArticle 分兩步：Readability 會改動 DOM，要讀 <meta> 的呼叫端得在抽正文之前讀 */
export function parsePage(html, pageUrl) {
  const { document } = parseHTML(html)
  const base = document.createElement('base')
  base.href = pageUrl
  document.head?.prepend(base)
  for (const el of document.querySelectorAll('img[src], a[href]')) {
    const attr = el.tagName === 'IMG' ? 'src' : 'href'
    if (attr === 'href' && el.getAttribute('href').startsWith('#')) continue
    try { el.setAttribute(attr, new URL(el.getAttribute(attr), pageUrl).href) } catch {}
  }
  return document
}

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
