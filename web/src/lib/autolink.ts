const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi
const HAS_URL_RE = new RegExp(URL_RE.source, 'i')
const SKIP_TAGS = new Set(['A', 'CODE', 'PRE', 'KBD', 'SAMP', 'SCRIPT', 'STYLE', 'TEXTAREA'])

function trimTrailing(url: string): string {
  let end = url.length
  while (end > 0) {
    const ch = url[end - 1]
    if ('.,;:!?、。，；：！？'.includes(ch)) { end--; continue }
    if (ch === ')' || ch === ']' || ch === '}') {
      const open = ch === ')' ? '(' : ch === ']' ? '[' : '{'
      const slice = url.slice(0, end)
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

function isSkipped(node: Text, root: Node): boolean {
  for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
    if (SKIP_TAGS.has(el.tagName)) return true
  }
  return false
}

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
