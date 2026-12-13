import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { invalidateFeedData } from '@/lib/entry-state'

/* 資料夾／feed 列內就地改名（對應 Folo FeedCategory.tsx 的 RenameCategoryForm）：
 * 掛上後自動 focus 並全選、Enter 送出、Esc 取消；空白或未變更直接結束 */
export function InlineRenameForm({ initialValue, save: saveFn, successMessage, onFinished }: {
  initialValue: string
  save: (name: string) => Promise<unknown>
  successMessage: string
  onFinished: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [value, setValue] = useState(initialValue)
  const inputRef = useRef<HTMLInputElement>(null)
  // 不用 autoFocus：從右鍵選單觸發時，Radix 選單關閉的那次 commit 裡 focus trap 還在，
  // 會把 focus 拉回選單；延到下一個 tick（trap 已解除）再 focus
  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
    return () => clearTimeout(timer)
  }, [])
  const save = useMutation({
    mutationFn: saveFn,
    onSuccess: () => {
      invalidateFeedData(queryClient)
      toast.success(successMessage)
      onFinished()
    },
    onError: (err) => toast.error(t('lite.sidebar.save_failed', { error: err.message })),
  })
  return (
    <form
      className="flex w-full min-w-0 grow items-center"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault()
        const name = value.trim()
        if (!name || name === initialValue) {
          onFinished()
          return
        }
        save.mutate(name)
      }}
    >
      <input
        ref={inputRef}
        value={value}
        disabled={save.isPending}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onFinished()
          }
        }}
        className="w-full min-w-0 grow bg-transparent outline-none"
      />
    </form>
  )
}
