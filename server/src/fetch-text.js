// 抓網頁／feed 並依實際編碼解碼。
// res.text() 和 rss-parser 一律當 UTF-8（rss-parser 只認 Node Buffer 支援的幾種），
// Big5、GBK、Shift_JIS 的舊站抓下來全文、稍後閱讀、訂閱內容都會變亂碼。
// 判斷順序跟瀏覽器差不多：BOM > Content-Type 的 charset > 文件內宣告（<?xml encoding>、<meta charset>）
// > 能當 UTF-8 解就是 UTF-8 > 都不是的話猜 Big5（這個閱讀器的使用者在台灣，沒宣告編碼的舊站多半是 Big5）

const BOMS = [
  { bytes: [0xef, 0xbb, 0xbf], encoding: 'utf-8' },
  { bytes: [0xff, 0xfe], encoding: 'utf-16le' },
  { bytes: [0xfe, 0xff], encoding: 'utf-16be' },
]

/** 從 Content-Type 取 charset */
export function charsetFromContentType(contentType) {
  return /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType ?? '')?.[1] ?? null
}

/** 從文件開頭的宣告取編碼（只看前 4KB，宣告一定在很前面；先用 latin1 解，宣告本身都是 ASCII） */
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
    return null // 不認得的編碼名稱
  }
}

/** bytes → 字串 */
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

/** fetch 並解碼；非 2xx 丟 HttpStatusError（anyStatus 時照樣回傳內容） */
export async function fetchText(url, { timeout = 20000, headers, anyStatus = false } = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeout), headers, redirect: 'follow' })
  if (!res.ok && !anyStatus) throw new HttpStatusError(res.status)
  const text = decodeBody(await res.arrayBuffer(), res.headers.get('content-type'))
  return { text, url: res.url || url, contentType: res.headers.get('content-type') }
}
