// 手機版判斷（對應 Folo packages/internal/components/src/hooks/useMobile.ts）。
// Folo 網頁版 < 768px 直接換成下載 App 頁、768～1024 才是 mobile 模式；
// lite 不做平板版面，只分「手機（< 768，對應 Tailwind 的 max-md）」與「桌面」兩種
import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 767px)'

// MediaQueryList 建一次就好：getSnapshot 每次 render 都會呼叫，每次 matchMedia 都要重新解析查詢
let mql: MediaQueryList | null = null
const getMql = () => (mql ??= window.matchMedia(QUERY))

function subscribe(onChange: () => void) {
  const mql = getMql()
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}

export const isMobile = () => getMql().matches

export function useMobile() {
  return useSyncExternalStore(subscribe, isMobile)
}
