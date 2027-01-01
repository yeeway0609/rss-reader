import { useEffect } from 'react'
import { api } from '@/api'

const INTERVAL_MS = 10 * 60_000
const MIN_GAP_MS = 2 * 60_000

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
