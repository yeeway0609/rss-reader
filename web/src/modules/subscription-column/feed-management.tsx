// 訂閱管理：新增訂閱（URL → 預覽 → 選分類）、改名、移動資料夾
// 表單走 Folo 同款 react-hook-form + zod
import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, type Feed } from '../../api'
import { views, type ViewName } from '../../constants/views'
import { Modal } from '../../components/ui/modal'
import { Select } from '../../components/ui/select'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'

const urlSchema = z.object({
  url: z.string().min(1, '請輸入網址').refine(
    (v) => /^(https?|rsshub):\/\//.test(v.trim()),
    '必須是 http(s):// 或 rsshub:// 開頭的網址',
  ),
})

const subscribeSchema = z.object({
  title: z.string().min(1, '標題不能為空'),
  group: z.enum(['Articles', 'SocialMedia', 'Pictures']),
  folder: z.string(),
})

export function AddFeedModal({ feeds, defaultView, onClose, initialUrl }: {
  feeds: Feed[]
  defaultView: ViewName
  onClose: () => void
  /** 從 Discover 帶入時自動預覽（支援 rsshub://，後端會正規化） */
  initialUrl?: string
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  const urlForm = useForm<z.infer<typeof urlSchema>>({
    resolver: zodResolver(urlSchema),
    defaultValues: { url: initialUrl ?? '' },
  })

  const subForm = useForm<z.infer<typeof subscribeSchema>>({
    resolver: zodResolver(subscribeSchema),
    defaultValues: { title: '', group: defaultView, folder: '' },
  })

  const preview = useMutation({
    mutationFn: (url: string) => api.previewFeed(url.trim()),
    onSuccess: (data) => subForm.setValue('title', data.title),
  })

  useEffect(() => {
    if (initialUrl) preview.mutate(initialUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const group = subForm.watch('group')
  const folders = useMemo(
    () => [...new Set(feeds.filter((f) => f.group === group && f.folder).map((f) => f.folder!))],
    [feeds, group],
  )

  const subscribe = useMutation({
    mutationFn: (values: z.infer<typeof subscribeSchema>) => api.addFeed({
      url: preview.data!.feedUrl,
      title: values.title.trim(),
      htmlUrl: preview.data!.siteUrl,
      group: values.group,
      folder: values.folder.trim() || null,
    }),
    onSuccess: (_, values) => {
      queryClient.invalidateQueries()
      toast.success(`已訂閱「${values.title}」`)
      onClose()
    },
    onError: (err) => toast.error(`訂閱失敗：${err.message}`),
  })

  return (
    <Modal title={t('feed_form.add_feed')} onClose={onClose}>
      <div className="space-y-3">
        <form className="space-y-1.5" onSubmit={urlForm.handleSubmit(({ url }) => preview.mutate(url))}>
          <div className="flex gap-2">
            <Input
              autoFocus
              {...urlForm.register('url')}
              placeholder="Feed 或網站網址（rsshub:// 路由也可以）"
            />
            <Button type="submit" isLoading={preview.isPending} className="shrink-0">
              {t('discover.preview')}
            </Button>
          </div>
          {urlForm.formState.errors.url && (
            <p className="pl-1 text-xs text-red-500">{urlForm.formState.errors.url.message}</p>
          )}
        </form>

        {preview.isError && (
          <p className="text-xs text-red-500">{(preview.error as Error).message}</p>
        )}

        {preview.data && (
          <form
            className="space-y-3 rounded-md border border-border p-3"
            onSubmit={subForm.handleSubmit((values) => subscribe.mutate(values))}
          >
            <div className="text-sm">
              <div className="font-medium">{preview.data.title}</div>
              <div className="mt-0.5 text-xs text-text-tertiary">
                {preview.data.itemCount} 篇文章
                {preview.data.latest && <> · 最新：{preview.data.latest}</>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-xs text-text-secondary">{t('feed_form.title')}</span>
              <div className="min-w-0 flex-1">
                <Input {...subForm.register('title')} />
                {subForm.formState.errors.title && (
                  <p className="mt-1 text-xs text-red-500">{subForm.formState.errors.title.message}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-xs text-text-secondary">{t('feed_form.view', { defaultValue: '視圖' })}</span>
              <Select
                value={group}
                options={views.map((v) => ({ value: v.view, label: t(v.i18nKey, { ns: 'common', defaultValue: v.label }) }))}
                onChange={(v) => subForm.setValue('group', v as z.infer<typeof subscribeSchema>['group'])}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-xs text-text-secondary">{t('feed_form.category')}</span>
              <Input
                {...subForm.register('folder')}
                list="folder-options"
                placeholder="（可留空）"
              />
              <datalist id="folder-options">
                {folders.map((f) => <option key={f} value={f} />)}
              </datalist>
            </div>
            <Button type="submit" isLoading={subscribe.isPending} className="w-full">
              {t('feed_form.follow', { defaultValue: '訂閱' })}
            </Button>
          </form>
        )}
      </div>
    </Modal>
  )
}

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
