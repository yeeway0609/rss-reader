// res.text() 和 rss-parser 一律當 UTF-8（rss-parser 只認 Node Buffer 支援的幾種），
// Big5、GBK、Shift_JIS 的舊站抓下來全文、稍後閱讀、訂閱內容都會變亂碼。
// 猜 Big5（這個閱讀器的使用者在台灣，沒宣告編碼的舊站多半是 Big5）

const BOMS = [
  { bytes: [0xef, 0xbb, 0xbf], encoding: 'utf-8' },
  { bytes: [0xff, 0xfe], encoding: 'utf-16le' },
  { bytes: [0xfe, 0xff], encoding: 'utf-16be' },
]

export function charsetFromContentType(contentType) {
  return /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType ?? '')?.[1] ?? null
}

export function charsetFromDocument(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096))
  return /<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/i.exec(head)?.[1]
    ?? /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(head)?.[1]
    ?? null
}

function decoderFor(label, fatal = false) {
  if (!label) return null
  try {
    return new TextDecoder(label.trim().toLowerCase(), { fatal })
  } catch {
    return null
  }
}

export function decodeBody(buffer, contentType) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  const bom = BOMS.find((b) => b.bytes.every((x, i) => bytes[i] === x))
  if (bom) return new TextDecoder(bom.encoding).decode(bytes) // TextDecoder 會自己吃掉 BOM
  const declared = decoderFor(charsetFromContentType(contentType)) ?? decoderFor(charsetFromDocument(bytes))
  if (declared) return declared.decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('big5').decode(bytes)
  }
}

export class HttpStatusError extends Error {
  constructor(status) {
    super(`Status code ${status}`)
    this.status = status
  }
}

export async function fetchText(url, { timeout = 20000, headers, anyStatus = false } = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeout), headers, redirect: 'follow' })
  if (!res.ok && !anyStatus) throw new HttpStatusError(res.status)
  const text = decodeBody(await res.arrayBuffer(), res.headers.get('content-type'))
  return { text, url: res.url || url, contentType: res.headers.get('content-type') }
}
