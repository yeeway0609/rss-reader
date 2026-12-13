// 內文程式碼塊：shiki 上色＋右上角複製鈕（對應 Folo HTML renderer 的 code block 增強）。
// 內文是 dangerouslySetInnerHTML 進來的，所以在掛載後直接改 DOM；
// 上色完的區塊標 data-highlighted，重跑時跳過（換主題靠呼叫端換 key 重建 DOM）
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { highlightCode } from '@/lib/code-highlight'

const COPY_ICON = '<span class="icon-[mingcute--copy-line] size-3.5"></span>'
const CHECK_ICON = '<span class="icon-[mingcute--check-line] size-3.5"></span>'

export function useCodeHighlight(el: HTMLElement | null, html: string | null | undefined, options: {
  themeLight: string
  themeDark: string
  /** 沒標語言的區塊用 flourite 猜 */
  guessLanguage: boolean
}) {
  const { t } = useTranslation()
  const { themeLight, themeDark, guessLanguage } = options
  useEffect(() => {
    if (!html || !el) return
    let cancelled = false
    ;(async () => {
      for (const code of el.querySelectorAll('pre > code')) {
        if (cancelled) return
        const pre = code.parentElement
        if (!pre || pre.getAttribute('data-highlighted')) continue
        const text = code.textContent ?? ''
        let lang = /language-([\w-]+)/.exec(code.className)?.[1]
        if (!lang && guessLanguage && text.length > 20) {
          const { default: flourite } = await import('flourite')
          const guess = flourite(text, { shiki: true }).language
          if (guess && guess !== 'unknown') lang = guess
        }
        let highlighted: string
        try {
          highlighted = await highlightCode(text, lang, { light: themeLight, dark: themeDark })
        } catch {
          continue // shiki 載入失敗（離線等）：保留原本的區塊
        }
        if (cancelled) return
        const wrapper = document.createElement('div')
        wrapper.innerHTML = highlighted
        const next = wrapper.firstElementChild as HTMLElement | null
        if (!next) continue
        next.setAttribute('data-highlighted', 'true')
        const holder = document.createElement('div')
        holder.className = 'group/code relative'
        const copyBtn = document.createElement('button')
        copyBtn.className = 'absolute right-2 top-2 z-[1] flex size-7 items-center justify-center rounded-md bg-black/30 text-white/80 opacity-0 backdrop-blur transition-opacity duration-200 group-hover/code:opacity-100 hover:bg-black/50 pointer-coarse:opacity-100'
        copyBtn.innerHTML = COPY_ICON
        copyBtn.title = t('lite.reader.copy_code')
        copyBtn.addEventListener('click', async () => {
          // 複製失敗（非安全來源、權限被拒）就不要亮打勾
          try { await navigator.clipboard.writeText(text) } catch { return }
          copyBtn.innerHTML = CHECK_ICON
          setTimeout(() => { copyBtn.innerHTML = COPY_ICON }, 1500)
        })
        holder.append(next, copyBtn)
        pre.replaceWith(holder)
      }
    })()
    return () => { cancelled = true }
  }, [el, html, themeLight, themeDark, guessLanguage, t])
}
