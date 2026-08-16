// 照抄 Folo packages/internal/hooks/src/useInputComposition.ts
// 解決 IME 組字期間 Enter/Esc 誤觸發、以及 Esc 被 Radix 攔截的問題
import type { CompositionEventHandler } from 'react'
import { useCallback, useEffect, useRef } from 'react'

type InputElementAttributes = React.DetailedHTMLProps<
  React.InputHTMLAttributes<HTMLInputElement>,
  HTMLInputElement
>
type TextareaElementAttributes = React.DetailedHTMLProps<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>,
  HTMLTextAreaElement
>
export const useInputComposition = <E = HTMLInputElement>(
  props: Pick<
    E extends HTMLInputElement
      ? InputElementAttributes
      : E extends HTMLTextAreaElement
        ? TextareaElementAttributes
        : never,
    'onKeyDown' | 'onCompositionEnd' | 'onCompositionStart' | 'onKeyDownCapture'
  >,
) => {
  const { onKeyDown, onCompositionStart, onCompositionEnd } = props

  const isCompositionRef = useRef(false)
  const currentInputTargetRef = useRef<E | null>(null)

  const handleCompositionStart: CompositionEventHandler<E> = useCallback(
    (e) => {
      currentInputTargetRef.current = e.target as E
      isCompositionRef.current = true
      onCompositionStart?.(e as never)
    },
    [onCompositionStart],
  )

  const handleCompositionEnd: CompositionEventHandler<E> = useCallback(
    (e) => {
      currentInputTargetRef.current = null
      isCompositionRef.current = false
      onCompositionEnd?.(e as never)
    },
    [onCompositionEnd],
  )

  const handleKeyDown: React.KeyboardEventHandler<E> = useCallback(
    (e: React.KeyboardEvent<E> & { currentTarget: HTMLElement }) => {
      // 組字進行中不往外送 keydown
      if (isCompositionRef.current) {
        e.stopPropagation()
        return
      }
      onKeyDown?.(e as never)

      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (!isCompositionRef.current) {
          e.currentTarget.blur()
        }
      }
    },
    [onKeyDown],
  )

  // 全域 capture 監聽，避免 Radix 的 useEscapeKeydown 在輸入時搶走 Esc
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && currentInputTargetRef.current) {
        e.stopPropagation()
        e.preventDefault()
      }
    }
    document.addEventListener('keydown', handleGlobalKeyDown, { capture: true })
    return () => document.removeEventListener('keydown', handleGlobalKeyDown, { capture: true })
  }, [])

  return {
    onCompositionEnd: handleCompositionEnd,
    onCompositionStart: handleCompositionStart,
    onKeyDown: handleKeyDown,
    // 同 Folo：呼叫端自己接管 keydown 時（例如 cmdk 面板的 Esc）要能判斷是否在組字中
    isCompositionRef,
  }
}
