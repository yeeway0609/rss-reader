import { describe, expect, it } from 'vitest'
import { autolink } from './autolink'

describe('autolink', () => {
  it('純文字網址變成連結', () => {
    expect(autolink('<p>see https://a.example/x now</p>'))
      .toBe('<p>see <a href="https://a.example/x" target="_blank" rel="noreferrer noopener">https://a.example/x</a> now</p>')
  })

  it('www. 開頭補上 https://', () => {
    expect(autolink('www.a.example')).toContain('href="https://www.a.example"')
  })

  it('句尾標點與沒成對的括號不算網址的一部分', () => {
    expect(autolink('看 https://a.example/x。')).toContain('>https://a.example/x</a>。')
    expect(autolink('(https://a.example/x)')).toContain('>https://a.example/x</a>)')
  })

  it('成對的括號保留（維基百科網址）', () => {
    const url = 'https://en.wikipedia.org/wiki/Rust_(programming_language)'
    expect(autolink(url)).toContain(`>${url}</a>`)
  })

  it('已經是連結、程式碼裡的網址不動', () => {
    const html = '<a href="https://a.example">https://a.example</a><code>https://b.example</code><pre>https://c.example</pre>'
    expect(autolink(html)).toBe(html)
  })

  it('不動屬性裡的網址', () => {
    const html = '<img src="https://a.example/i.png" alt="x">'
    expect(autolink(html)).toBe(html)
  })

  it('同一段文字裡有多個網址', () => {
    const out = autolink('https://a.example and https://b.example')
    expect(out.match(/<a /g)).toHaveLength(2)
  })

  it('沒有網址時原樣回傳', () => {
    expect(autolink('<p>plain</p>')).toBe('<p>plain</p>')
    expect(autolink('')).toBe('')
  })
})
