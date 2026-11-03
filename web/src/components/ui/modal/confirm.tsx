// 照 Folo 的確認彈窗（CategoryUnsubscribeDialogContent 的版型）：
// w-[45ch] 描述 + 右對齊「outline 取消 / primary 確認」按鈕列。
// confirmDialog() 可在任何地方呼叫（Promise<boolean>），由 ConfirmDialogHost 呈現。
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from './index'
import { Button } from '@/components/ui/button'

export interface ConfirmOptions {
  title: string
  description: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
}

type Presenter = (opts: ConfirmOptions, resolve: (v: boolean) => void) => void
let presenter: Presenter | null = null

export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (presenter) presenter(opts, resolve)
    // host 尚未掛載時退回原生（理論上不會發生）
    else resolve(window.confirm(`${opts.title}\n\n${opts.description}`))
  })
}

export function ConfirmDialogHost() {
  const { t } = useTranslation('common')
  const [state, setState] = useState<{ opts: ConfirmOptions; resolve: (v: boolean) => void } | null>(null)

  useEffect(() => {
    presenter = (opts, resolve) => {
      // 已有開啟中的對話框時，先把前一個以 false 結案，避免呼叫端 await 永遠不返回
      setState((prev) => {
        prev?.resolve(false)
        return { opts, resolve }
      })
    }
    return () => { presenter = null }
  }, [])

  // host 卸載時把未結案的 promise 以 false 結案
  useEffect(() => () => { state?.resolve(false) }, [state])

  if (!state) return null
  const close = (v: boolean) => {
    state.resolve(v)
    setState(null)
  }

  return (
    <Modal title={state.opts.title} onClose={() => close(false)}>
      <div className="flex w-[45ch] max-w-full flex-col gap-4">
        <p className="text-sm text-text">{state.opts.description}</p>
        <div className="flex items-center justify-end gap-3">
          <Button variant="outline" onClick={() => close(false)}>
            {state.opts.cancelText ?? t('words.cancel')}
          </Button>
          <Button
            onClick={() => close(true)}
            className={state.opts.danger ? 'bg-red-500 hover:opacity-90' : undefined}
          >
            {state.opts.confirmText ?? t('words.confirm')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
