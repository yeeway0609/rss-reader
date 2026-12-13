// 翻譯檔的一致性（原版 Folo 用 ESLint 規則 check-i18n-json 做同樣的事）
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

  it('程式裡用到、又沒給 defaultValue 的 key 都存在', () => {
    const all = new Set(namespaces.flatMap((ns) => [...keysOf(ns, 'en'), ...keysOf(ns, 'zh-TW')]))
    const missing: string[] = []
    let checked = 0
    for (const [path, code] of Object.entries(sources)) {
      // t('key') 或 t('key', {...})；有 defaultValue 的算刻意的備援，略過
      for (const m of code.matchAll(/\bt\(\s*['"]([\w.-]+)['"]\s*(,[^)]*)?\)/g)) {
        if (m[2]?.includes('defaultValue')) continue
        checked++
        if (!all.has(stripPlural(m[1]))) missing.push(`${m[1]}（${path}）`)
      }
    }
    expect(missing).toEqual([])
    // glob 沒抓到檔案的話上面會空跑通過
    expect(checked).toBeGreaterThan(100)
  })
})
