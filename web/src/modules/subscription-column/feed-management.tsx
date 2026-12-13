// 訂閱管理：移動資料夾（改名改成 sidebar 就地編輯；新增跟隨改走 modules/discover/FeedForm 的 FeedFormModal）
// 表單走 Folo 同款 react-hook-form + zod
import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, type Feed } from '@/api'
import { Modal } from '@/components/ui/modal'
import { confirmDialog } from '@/components/ui/modal/confirm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { invalidateFeedData } from '@/lib/entry-state'

const moveSchema = z.object({ value: z.string() })

/* 移動到資料夾的小輸入 modal（可輸入新資料夾名稱） */
export function MoveFeedModal({ feed, feeds, onClose }: {
  feed: Feed
  feeds: Feed[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm<z.infer<typeof moveSchema>>({
    resolver: zodResolver(moveSchema),
    defaultValues: { value: feed.folder ?? '' },
  })
  // render 時讀取才會訂閱 isDirty，關閉前確認要用
  const { isDirty } = form.formState
  const folders = useMemo(
    () => [...new Set(feeds.filter((f) => f.group === feed.group && f.folder).map((f) => f.folder!))],
    [feeds, feed.group],
  )

  const save = useMutation({
    mutationFn: (value: string) => api.updateFeed(feed.id, { folder: value.trim() || null }),
    onSuccess: () => {
      invalidateFeedData(queryClient)
      toast.success(t('lite.sidebar.moved'))
      onClose()
    },
    onError: (err) => toast.error(t('lite.sidebar.save_failed', { error: err.message })),
  })

  return (
    <Modal
      title={t('sidebar.feed_column.context_menu.add_feeds_to_category', { defaultValue: '移動到資料夾' })}
      onClose={onClose}
      onBeforeClose={() => !isDirty || confirmDialog({
        title: t('lite.discover.discard_changes_title'),
        description: t('lite.discover.discard_changes_description'),
        confirmText: t('lite.discover.discard'),
        danger: true,
      })}
    >
      <form className="space-y-3" onSubmit={form.handleSubmit(({ value }) => save.mutate(value))}>
        <Input
          autoFocus
          {...form.register('value')}
          list="move-folder-options"
          placeholder={t('lite.sidebar.folder_placeholder')}
        />
        <datalist id="move-folder-options">
          {folders.map((f) => <option key={f} value={f} />)}
        </datalist>
        <Button type="submit" isLoading={save.isPending} className="w-full">
          {t('words.save', { ns: 'common', defaultValue: '儲存' })}
        </Button>
      </form>
    </Modal>
  )
}

/* 稍後閱讀：貼網址加入（手機走 iOS 捷徑，這個是桌面用的） */
export function AddReadLaterModal({ onClose, onSaved }: {
  onClose: () => void
  /** 存好之後要打開那篇（傳 entry id） */
  onSaved?: (id: number) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm<z.infer<typeof moveSchema>>({ defaultValues: { value: '' } })
  const save = useMutation({
    mutationFn: (url: string) => api.saveReadLater(url),
    onSuccess: ({ id, created }) => {
      queryClient.invalidateQueries({ queryKey: ['entries'] })
      queryClient.invalidateQueries({ queryKey: ['feeds'] })
      toast.success(t(created ? 'lite.read_later.saved' : 'lite.read_later.saved_again'))
      onClose()
      onSaved?.(id)
    },
    onError: (err) => toast.error(t('lite.read_later.save_failed', { error: err.message })),
  })
  return (
    <Modal title={t('lite.read_later.add')} onClose={onClose}>
      <form className="space-y-3" onSubmit={form.handleSubmit(({ value }) => { if (value.trim()) save.mutate(value.trim()) })}>
        <Input autoFocus type="url" {...form.register('value')} placeholder="https://" spellCheck={false} />
        <Button type="submit" isLoading={save.isPending} className="w-full">
          {t('words.save', { ns: 'common', defaultValue: '儲存' })}
        </Button>
      </form>
    </Modal>
  )
}
