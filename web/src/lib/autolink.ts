/* 內文（RSS/社群貼文）常見只有純文字網址，沒有 <a>；這裡在渲染前把它們補成可點的連結。
 * 用 DOMParser 走文字節點，避免正則直接改 HTML 時誤傷標籤屬性裡的網址。 */

// 允許 http(s):// 開頭，或以 www. 開頭的裸網址
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi
// 同一個樣式的非 global 版本，只做「這段文字有沒有網址」的判斷（不動 lastIndex）
const HAS_URL_RE = new RegExp(URL_RE.source, 'i')
// 不進去處理的容器：已經是連結、程式碼、或本來就不該動的節點
const SKIP_TAGS = new Set(['A', 'CODE', 'PRE', 'KBD', 'SAMP', 'SCRIPT', 'STYLE', 'TEXTAREA'])

/** 修掉網址尾巴常見的黏字：句尾標點、以及沒有對應左括號的右括號 */
function trimTrailing(url: string): string {
  let end = url.length
  while (end > 0) {
    const ch = url[end - 1]
    if ('.,;:!?、。，；：！？'.includes(ch)) { end--; continue }
    if (ch === ')' || ch === ']' || ch === '}') {
      const open = ch === ')' ? '(' : ch === ']' ? '[' : '{'
      const slice = url.slice(0, end)
      // 括號成對（例如維基百科網址）就保留，否則視為句子的括號
      if (slice.split(open).length >= slice.split(ch).length) break
      end--
      continue
    }
    break
  }
  return url.slice(0, end)
}

function linkifyTextNode(node: Text, doc: Document) {
  const text = node.nodeValue ?? ''
  URL_RE.lastIndex = 0
  let match: RegExpExecArray | null
  let cursor = 0
  const frag = doc.createDocumentFragment()

  while ((match = URL_RE.exec(text))) {
    const raw = trimTrailing(match[0])
    if (!raw) continue
    const start = match.index
    if (start > cursor) frag.appendChild(doc.createTextNode(text.slice(cursor, start)))
    const a = doc.createElement('a')
    a.href = raw.toLowerCase().startsWith('www.') ? `https://${raw}` : raw
    a.target = '_blank'
    a.rel = 'noreferrer noopener'
    a.textContent = raw
    frag.appendChild(a)
    cursor = start + raw.length
    URL_RE.lastIndex = cursor
  }

  if (!cursor) return
  if (cursor < text.length) frag.appendChild(doc.createTextNode(text.slice(cursor)))
  node.parentNode?.replaceChild(frag, node)
}

/** 這個文字節點是否位在不該動的容器裡（已是連結、程式碼…） */
function isSkipped(node: Text, root: Node): boolean {
  for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
    if (SKIP_TAGS.has(el.tagName)) return true
  }
  return false
}

/** 把 HTML 內文裡的純文字網址轉成 <a>，已存在的連結與程式碼區塊不動 */
export function autolink(html: string): string {
  if (!html || !HAS_URL_RE.test(html)) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  const targets: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n as Text
    if (HAS_URL_RE.test(text.nodeValue ?? '') && !isSkipped(text, doc.body)) targets.push(text)
  }
  targets.forEach((n) => linkifyTextNode(n, doc))
  return doc.body.innerHTML
}
