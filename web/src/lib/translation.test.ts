import { describe, expect, it } from 'vitest'
import { applyTranslations, buildTranslatedHtml } from './translation'

const rootOf = (html: string) => {
  const div = document.createElement('div')
  div.innerHTML = html
  return div
}

describe('applyTranslations', () => {
  it('一般段落：譯文插成後面的兄弟節點，沿用同一個標籤', () => {
    const root = rootOf('<p data-fl-seg="0">Hello</p><h2 data-fl-seg="1">Title</h2>')
    applyTranslations(root, { 0: '你好', 1: '標題' })
    expect(root.innerHTML).toBe(
      '<p data-fl-seg="0" data-fl-original="">Hello</p><p class="fl-translation" data-fl-translation="">你好</p>'
      + '<h2 data-fl-seg="1" data-fl-original="">Title</h2><h2 class="fl-translation" data-fl-translation="">標題</h2>',
    )
  })

  it('清單項目：譯文放在 <li> 裡面，不多出一個項目符號', () => {
    const root = rootOf('<ul><li data-fl-seg="0">Item</li></ul>')
    applyTranslations(root, { 0: '項目' })
    expect(root.querySelectorAll('li')).toHaveLength(1)
    expect(root.querySelector('li')!.innerHTML)
      .toBe('<span data-fl-original="">Item</span><div class="fl-translation" data-fl-translation="">項目</div>')
  })

  it('重複套用不會插兩次；譯文變了就換掉', () => {
    const root = rootOf('<p data-fl-seg="0">Hello</p>')
    applyTranslations(root, { 0: 'A' })
    applyTranslations(root, { 0: 'A' })
    expect(root.querySelectorAll('[data-fl-translation]')).toHaveLength(1)
    applyTranslations(root, { 0: 'B' })
    expect(root.querySelectorAll('[data-fl-translation]')).toHaveLength(1)
    expect(root.querySelector('[data-fl-translation]')!.textContent).toBe('B')
  })

  it('收到 null（這段最後翻不出來）時拿掉先前插的譯文，還原原文', () => {
    const root = rootOf('<p data-fl-seg="0">Hello</p><ul><li data-fl-seg="1">Item</li></ul>')
    applyTranslations(root, { 0: 'A', 1: 'B' })
    applyTranslations(root, { 0: null, 1: null })
    expect(root.innerHTML).toBe('<p data-fl-seg="0">Hello</p><ul><li data-fl-seg="1">Item</li></ul>')
  })

  it('transform 只套在譯文上', () => {
    const root = rootOf('<p data-fl-seg="0">x</p>')
    applyTranslations(root, { 0: 'y' }, (html) => html.toUpperCase())
    expect(root.querySelector('[data-fl-translation]')!.innerHTML).toBe('Y')
  })
})

describe('buildTranslatedHtml', () => {
  it('組成完整的雙語 HTML', () => {
    const html = buildTranslatedHtml({ skeleton: '<p data-fl-seg="0">Hi</p>', segments: { 0: '嗨' }, done: true })
    expect(html).toBe('<p data-fl-seg="0" data-fl-original="">Hi</p><p class="fl-translation" data-fl-translation="">嗨</p>')
  })
})
