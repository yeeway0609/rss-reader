import { useRef } from 'react'

/** 內容（JSON）沒變就回傳上一次的同一個物件。
 *  給「每次重算都是新物件、但內容多半一樣」的值用，例如從網址＋feeds 換算出來的 selection：
 *  feeds 每次重抓（讀一篇未讀數就變）都會讓它換新，連帶 query key、effect 全部重跑 */
export function useStableValue<T>(value: T): T {
  const ref = useRef({ key: JSON.stringify(value), value })
  const key = JSON.stringify(value)
  if (ref.current.key !== key) ref.current = { key, value }
  return ref.current.value
}
