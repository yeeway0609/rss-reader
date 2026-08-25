// 訂閱管理：改名、移動資料夾（新增跟隨改走 modules/discover/FeedForm 的 FeedFormModal）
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
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const editSchema = z.object({ value: z.string() })

/* 改名 / 移動資料夾共用的小輸入 modal */
export function EditFeedModal({ feed, mode, feeds, onClose }: {
  feed: Feed
  mode: 'rename' | 'move'
  feeds: Feed[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm<z.infer<typeof editSchema>>({
    resolver: zodResolver(
      mode === 'rename' ? z.object({ value: z.string().min(1, '標題不能為空') }) : editSchema,
    ),
    defaultValues: { value: mode === 'rename' ? feed.title : feed.folder ?? '' },
  })
  const folders = useMemo(
    () => [...new Set(feeds.filter((f) => f.group === feed.group && f.folder).map((f) => f.folder!))],
    [feeds, feed.group],
  )

  const save = useMutation({
    mutationFn: (value: string) =>
      api.updateFeed(feed.id, mode === 'rename' ? { title: value.trim() } : { folder: value.trim() || null }),
    onSuccess: () => {
      queryClient.invalidateQueries()
      toast.success(mode === 'rename' ? '已更新標題' : '已移動')
      onClose()
    },
    onError: (err) => toast.error(`儲存失敗：${err.message}`),
  })

  return (
    <Modal title={mode === 'rename' ? t('sidebar.feed_actions.edit_feed') : t('sidebar.feed_column.context_menu.add_feeds_to_category', { defaultValue: '移動到資料夾' })} onClose={onClose}>
      <form className="space-y-3" onSubmit={form.handleSubmit(({ value }) => save.mutate(value))}>
        <Input
          autoFocus
          {...form.register('value')}
          list={mode === 'move' ? 'move-folder-options' : undefined}
          placeholder={mode === 'move' ? '留空 = 移出資料夾' : ''}
        />
        {form.formState.errors.value && (
          <p className="text-xs text-red-500">{form.formState.errors.value.message}</p>
        )}
        {mode === 'move' && (
          <datalist id="move-folder-options">
            {folders.map((f) => <option key={f} value={f} />)}
          </datalist>
        )}
        <Button type="submit" isLoading={save.isPending} className="w-full">
          {t('words.save', { ns: 'common', defaultValue: '儲存' })}
        </Button>
      </form>
    </Modal>
  )
}
