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
    else resolve(window.confirm(`${opts.title}\n\n${opts.description}`))
  })
}

export function ConfirmDialogHost() {
  const { t } = useTranslation('common')
  const [state, setState] = useState<{ opts: ConfirmOptions; resolve: (v: boolean) => void } | null>(null)

  useEffect(() => {
    presenter = (opts, resolve) => {
      setState((prev) => {
        prev?.resolve(false)
        return { opts, resolve }
      })
    }
    return () => { presenter = null }
  }, [])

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
