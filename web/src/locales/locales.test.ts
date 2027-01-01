import { describe, expect, it } from 'vitest'

const files = import.meta.glob<Record<string, string>>('./*/*.json', { eager: true, import: 'default' })
const sources = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'], { eager: true, query: '?raw', import: 'default' })

/** 複數形式（_one/_other）視為同一個 key：中文只有一種複數形，i18next 找不到 _other 時會用原 key */
const stripPlural = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, '')
const keysOf = (ns: string, lang: string) => new Set(Object.keys(files[`./${ns}/${lang}.json`] ?? {}).map(stripPlural))
const namespaces = [...new Set(Object.keys(files).map((path) => path.split('/')[1]))]

describe('翻譯檔', () => {
  it.each(namespaces)('%s：自己加的 lite.* key 中英文都有', (ns) => {
    const en = [...keysOf(ns, 'en')].filter((k) => k.startsWith('lite.'))
    const zh = [...keysOf(ns, 'zh-TW')].filter((k) => k.startsWith('lite.'))
    expect(en.filter((k) => !zh.includes(k)), '只有英文').toEqual([])
    expect(zh.filter((k) => !en.includes(k)), '只有中文').toEqual([])
  })

  it('程式裡寫死的 key 在對應 namespace 的中英文檔都有', () => {
    const missing: string[] = []
    let checked = 0
    for (const [path, code] of Object.entries(sources)) {
      for (const m of code.matchAll(/\b(i18next\.|i18n\.)?t\(\s*['"]([\w.:-]+)['"]\s*(,[^)]*)?\)/g)) {
        const before = code.slice(0, m.index)
        let ns = m[1] ? 'app' : ([...before.matchAll(/useTranslation\((?:'(\w+)')?\)/g)].at(-1)?.[1] ?? 'app')
        const opts = m[3]?.split(/\bt\(/)[0]
        const nsOpt = opts?.match(/\bns:\s*'(\w+)'/)
        if (nsOpt) ns = nsOpt[1]
        let key = m[2]
        if (key.includes(':')) [ns, key] = key.split(':')
        checked++
        for (const lang of ['en', 'zh-TW']) {
          if (!keysOf(ns, lang).has(stripPlural(key))) missing.push(`${ns}:${key} 缺 ${lang}（${path}）`)
        }
      }
    }
    expect(missing).toEqual([])
    expect(checked).toBeGreaterThan(300)
  })
})
