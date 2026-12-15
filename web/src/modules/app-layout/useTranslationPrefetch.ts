import { useEffect } from 'react'
import { api } from '@/api'

/** 頁面在前景時，每隔這麼久請後端預翻一次（新抓到的文章也會被翻到） */
const INTERVAL_MS = 10 * 60_000
/** 切回分頁時，距離上次超過這麼久才再請一次 */
const MIN_GAP_MS = 2 * 60_000

/**
 * app 開著時請後端把「開了自動翻譯的 feed」裡最近的未讀文章先翻好存起來，
 * 之後打開文章直接讀快取。實際排程、限速、撞上限後的冷卻都在後端（server/src/translate.js）
 */
export function useTranslationPrefetch(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let last = 0
    const ping = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < MIN_GAP_MS) return
      last = Date.now()
      api.translatePrefetch().catch(() => {})
    }
    ping()
    const timer = setInterval(ping, INTERVAL_MS)
    document.addEventListener('visibilitychange', ping)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', ping)
    }
  }, [enabled])
}
