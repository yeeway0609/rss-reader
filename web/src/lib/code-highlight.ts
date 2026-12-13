// 程式碼高亮（shiki）。用 JavaScript 正規表示式引擎，不用預設的 Oniguruma：
// 後者要多載一個約 230 KB（gzip）的 wasm，文章裡第一次出現程式碼時要等它下載。
// 少數文法 JS 引擎轉不過去，forgiving 模式下那幾條規則會被略過（顏色少一點，不會壞）。
// 語言與主題用到才載入；不認得的語言當純文字，照樣有區塊樣式與複製鈕
import type { BundledLanguage, BundledTheme, HighlighterGeneric } from 'shiki'

type Highlighter = HighlighterGeneric<BundledLanguage, BundledTheme>
let highlighter: Promise<Highlighter> | null = null

function getHighlighter() {
  highlighter ??= Promise.all([import('shiki'), import('shiki/engine/javascript')]).then(
    ([{ createHighlighter }, { createJavaScriptRegexEngine }]) =>
      createHighlighter({ langs: [], themes: [], engine: createJavaScriptRegexEngine({ forgiving: true }) }),
  )
  return highlighter
}

export async function highlightCode(code: string, lang: string | undefined, themes: { light: string; dark: string }) {
  const hl = await getHighlighter()
  const loadedThemes = hl.getLoadedThemes()
  await Promise.all([themes.light, themes.dark]
    .filter((theme) => !loadedThemes.includes(theme))
    .map((theme) => hl.loadTheme(theme as BundledTheme)))
  let resolved = 'text'
  if (lang && lang !== 'text') {
    try {
      await hl.loadLanguage(lang as BundledLanguage)
      resolved = lang
    } catch { /* 不認得的語言：當純文字 */ }
  }
  return hl.codeToHtml(code, { lang: resolved, themes })
}
