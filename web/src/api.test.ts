import { describe, expect, it } from 'vitest'
import { proxyContentImages, proxyImage, thumbnailImage } from './api'

const IG = 'https://scontent-tpe1-1.cdninstagram.com/v/a.jpg?oe=1&x=2'

describe('圖片網址', () => {
  it('IG/FB CDN 的圖走同源代理，其他照舊', () => {
    expect(proxyImage(IG)).toBe(`/api/img?url=${encodeURIComponent(IG)}`)
    expect(proxyImage('https://a.example/i.jpg')).toBe('https://a.example/i.jpg')
    expect(proxyImage(null)).toBeNull()
    // 網域只是剛好包含字樣的不算
    expect(proxyImage('https://fbcdn.net.evil.example/i.jpg')).toBe('https://fbcdn.net.evil.example/i.jpg')
  })

  it('內文 <img> 的 src 也換成代理網址', () => {
    expect(proxyContentImages(`<p><img alt="x" src="${IG}"><img src="https://a.example/i.jpg"></p>`))
      .toBe(`<p><img decoding="async" loading="lazy" alt="x" src="/api/img?url=${encodeURIComponent(IG)}"><img decoding="async" loading="lazy" src="https://a.example/i.jpg"></p>`)
  })

  it('內文圖片補上 lazy／async，原本就有指定的不蓋掉', () => {
    expect(proxyContentImages('<img loading="eager" src="https://a.example/i.jpg">'))
      .toBe('<img decoding="async" loading="eager" src="https://a.example/i.jpg">')
    expect(proxyContentImages('<IMG SRC="https://a.example/i.jpg" decoding="sync">'))
      .toBe('<img loading="lazy" SRC="https://a.example/i.jpg" decoding="sync">')
  })

  it('Twitter 縮圖改抓 medium，其他網址不動', () => {
    expect(thumbnailImage('https://pbs.twimg.com/media/abc?format=jpg&name=orig'))
      .toBe('https://pbs.twimg.com/media/abc?format=jpg&name=medium')
    expect(thumbnailImage('https://pbs.twimg.com/profile_images/abc.jpg')).toBe('https://pbs.twimg.com/profile_images/abc.jpg')
    expect(thumbnailImage(undefined)).toBeUndefined()
  })
})
