import { useCallback, useLayoutEffect, useRef } from 'react'

/** 給要傳進 memo 元件的事件處理器用：react-router 的 navigate 每換一次網址就是新函式，
 *  直接包 useCallback 的話，側欄這類 memo 元件每點一篇文章還是會整片重繪 */
export function useEventCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn)
  useLayoutEffect(() => { ref.current = fn })
  return useCallback((...args: A) => ref.current(...args), [])
}
