import { expect, it } from 'vitest'
import { faviconSrc } from './feed-icon'

it('只把網域交給 favicon 服務，不帶路徑', () => {
  expect(faviconSrc('https://blog.example.com/posts/1?token=x')).toBe('https://icons.duckduckgo.com/ip3/blog.example.com.ico')
})

it('沒有網址或網址無效就不抓，直接用字母頭像', () => {
  for (const url of [null, undefined, '', 'not a url']) expect(faviconSrc(url)).toBeNull()
})
