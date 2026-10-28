// Readability 全文抓取（對應 Folo 的 readability / source_content 機制）
import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import { getReadabilityContent, setReadabilityContent } from './db.js'
import { sanitizeEntryHtml } from './fetcher.js'

export async function fetchReadability(entryId) {
  const row = getReadabilityContent(entryId)
  if (!row) return { error: 'not found', status: 404 }
  if (row.content) return { content: row.content }
  if (!row.url) return { error: '這篇沒有原文連結', status: 422 }

  const res = await fetch(row.url, {
    signal: AbortSignal.timeout(20000),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
  })
  if (!res.ok) return { error: `原文回應 ${res.status}`, status: 502 }

  const html = await res.text()
  const { document } = parseHTML(html)
  // 相對路徑轉絕對，圖片才會正常顯示
  const base = document.createElement('base')
  base.href = res.url ?? row.url
  document.head?.prepend(base)
  for (const el of document.querySelectorAll('img[src], a[href]')) {
    const attr = el.tagName === 'IMG' ? 'src' : 'href'
    // 頁內錨點（註腳等）保持 #fn1，sanitize 時才認得出是頁內連結
    if (attr === 'href' && el.getAttribute('href').startsWith('#')) continue
    try { el.setAttribute(attr, new URL(el.getAttribute(attr), res.url ?? row.url).href) } catch { /* 保留原值 */ }
  }

  const article = new Readability(document, { charThreshold: 100 }).parse()
  if (!article?.content) return { error: '無法從原文抽出正文', status: 422 }

  const content = sanitizeEntryHtml(article.content, res.url ?? row.url)
  setReadabilityContent(entryId, content)
  return { content }
}
