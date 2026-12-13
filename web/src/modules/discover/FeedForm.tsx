// 對應 Folo modules/discover/FeedForm.tsx：follow 彈窗（載入 / 錯誤 / 表單三態）
// 結構照原版：FollowSummary + 標題（填充預設）+ 資料夾 + ViewSelectorRadioGroup + 底部按鈕列
import { cloneElement, useCallback, useEffect, useMemo, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, type Feed } from '@/api'
import { cn } from '@/lib/cn'
import { views, type ViewName } from '@/constants/views'
import { CloseIcon } from '@/components/icons'
import { Modal } from '@/components/ui/modal'
import { confirmDialog } from '@/components/ui/modal/confirm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LoadingCircle } from '@/components/ui/loading'
import { RelativeTime } from '@/components/ui/datetime'
import { Autocomplete } from '@/components/ui/auto-completion'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { invalidateFeedData } from '@/lib/entry-state'

type PreviewData = Awaited<ReturnType<typeof api.previewFeed>>

const formSchema = z.object({
  view: z.enum(['Articles', 'SocialMedia', 'Pictures']),
  category: z.string(),
  title: z.string(),
})
type FormValues = z.infer<typeof formSchema>

export function FeedFormModal({ feeds, url, defaultView = 'Articles', onClose }: {
  feeds: Feed[]
  /** feed / 網站 / rsshub:// 網址（後端 preview 會正規化） */
  url: string
  defaultView?: ViewName
  onClose: () => void
}) {
  const { t } = useTranslation()

  // 對應 Folo useFeedQuery：進彈窗即抓 feed 資訊，三態由 query 狀態決定
  const feedQuery = useQuery({
    queryKey: ['feed-preview', url],
    queryFn: () => api.previewFeed(url),
    retry: false,
    staleTime: 30 * 1000,
  })

  const existing = feedQuery.data
    ? feeds.find((f) => f.url === feedQuery.data.feedUrl)
    : undefined

  // 表單在 FeedInnerForm 裡，dirty 狀態用 ref 帶上來給關閉前確認讀
  const isDirtyRef = useRef(false)
  const onDirtyChange = useCallback((dirty: boolean) => { isDirtyRef.current = dirty }, [])

  return (
    <Modal
      wide
      title={existing ? t('feed_form.update_follow') : t('feed_form.add_follow')}
      onClose={onClose}
      onBeforeClose={() => !isDirtyRef.current || confirmDialog({
        title: t('lite.discover.discard_changes_title'),
        description: t('lite.discover.discard_changes_description'),
        confirmText: t('lite.discover.discard'),
        danger: true,
      })}
    >
      <div className="mx-auto flex min-h-[320px] w-full flex-col">
        {feedQuery.data ? (
          <FeedInnerForm
            feed={feedQuery.data}
            sourceUrl={url}
            feeds={feeds}
            existing={existing}
            defaultView={defaultView}
            onClose={onClose}
            onDirtyChange={onDirtyChange}
          />
        ) : feedQuery.isLoading ? (
          <div className="flex flex-1 items-center justify-center">
            <LoadingCircle size="large" />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <CloseIcon className="size-7 text-red-500" />
            <p className="text-sm">{t('feed_form.error_fetching_feed')}</p>
            {feedQuery.error && (
              <p className="max-w-full break-all px-4 text-xs text-text-tertiary">
                {(feedQuery.error as Error).message}
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}

function FeedInnerForm({ feed, sourceUrl, feeds, existing, defaultView, onClose, onDirtyChange }: {
  feed: PreviewData
  sourceUrl: string
  feeds: Feed[]
  existing: Feed | undefined
  defaultView: ViewName
  onClose: () => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const isSubscribed = !!existing

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    // 已跟隨時帶入現有訂閱值（對應 Folo 的 subscription setValue）
    defaultValues: {
      view: existing?.group ?? defaultView,
      category: existing?.folder ?? '',
      title: existing?.title ?? '',
    },
  })

  // isDirty 跟 defaultValues 深比較，改了又改回原值不算變更
  const { isDirty } = form.formState
  useEffect(() => {
    onDirtyChange(isDirty)
    return () => onDirtyChange(false)
  }, [isDirty, onDirtyChange])

  const categories = useMemo(
    () => [...new Set(feeds.filter((f) => f.folder).map((f) => f.folder!))].sort((a, b) => a.localeCompare(b)),
    [feeds],
  )

  const followMutation = useMutation({
    mutationFn: (values: FormValues) => {
      const title = values.title.trim() || feed.title
      const folder = values.category.trim() || null
      return isSubscribed
        ? api.updateFeed(existing!.id, { title, folder, group: values.view })
        : api.addFeed({ url: feed.feedUrl, title, htmlUrl: feed.siteUrl, group: values.view, folder })
    },
    onSuccess: () => {
      invalidateFeedData(queryClient)
      toast.success(isSubscribed ? t('feed_form.updated') : t('feed_form.followed'), { duration: 1500 })
      onClose()
    },
    onError: (err) => toast.error(err.message),
  })

  const titleValue = form.watch('title')

  return (
    <div className="flex flex-1 flex-col gap-y-4">
      <FollowSummary feed={feed} sourceUrl={sourceUrl} />
      <form
        id="feed-form"
        className="flex flex-1 flex-col gap-y-4 px-1"
        onSubmit={form.handleSubmit((values) => followMutation.mutate(values))}
      >
        <div className="space-y-2">
          <div>
            <label className="text-sm font-semibold" htmlFor="feed-form-title">{t('feed_form.title')}</label>
            <p className="text-xs text-text-secondary">{t('feed_form.title_description')}</p>
          </div>
          <div className="flex gap-2">
            <Input id="feed-form-title" placeholder={feed.title || undefined} {...form.register('title')} />
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              disabled={titleValue === feed.title}
              onClick={() => form.setValue('title', feed.title || '', { shouldDirty: true })}
            >
              {t('feed_form.fill_default')}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <div>
            <label className="text-sm font-semibold" htmlFor="feed-form-category">{t('feed_form.category')}</label>
            <p className="text-xs text-text-secondary">{t('feed_form.category_description')}</p>
          </div>
          {/* 對應 Folo 的 Autocomplete：聚焦即展開既有資料夾建議，也可自由輸入新名稱 */}
          <Autocomplete
            id="feed-form-category"
            suggestions={categories.map((c) => ({ name: c, value: c }))}
            value={form.watch('category')}
            onChange={(v) => form.setValue('category', v, { shouldDirty: true })}
            onSuggestionSelected={(s) => { if (s) form.setValue('category', s.value, { shouldDirty: true }) }}
            maxHeight={window.innerHeight < 600 ? 120 : 240}
          />
        </div>

        <div className="mb-4 space-y-2">
          <label className="text-sm font-semibold">{t('feed_form.view', { defaultValue: '視圖' })}</label>
          <ViewSelectorRadioGroup
            register={form.register('view')}
            view={form.watch('view')}
            feed={feed}
            entries={feed.items}
          />
        </div>
      </form>
      <div className="flex items-center justify-end gap-4 pt-2">
        {isSubscribed && (
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('words.cancel', { ns: 'common' })}
          </Button>
        )}
        <Button form="feed-form" type="submit" isLoading={followMutation.isPending}>
          {isSubscribed ? t('feed_form.update') : t('feed_form.follow')}
        </Button>
      </div>
    </div>
  )
}

/* 對應 Folo modules/feed/feed-summary.tsx 的 FollowSummary + FeedSummary 的分析列 */
function FollowSummary({ feed, sourceUrl }: { feed: PreviewData; sourceUrl: string }) {
  const { t } = useTranslation()
  const isRSSHub = sourceUrl.startsWith('rsshub://')
  return (
    <div className="flex select-text flex-col gap-2 text-sm">
      <div className="flex items-center">
        <FeedIcon title={feed.title} siteUrl={feed.siteUrl ?? feed.feedUrl} size={32} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="mb-0.5 flex items-center gap-1.5">
            <span className="truncate text-[15px] font-semibold">{feed.title}</span>
            {isRSSHub && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded bg-orange-500/10 px-1.5 py-0.5 text-xs text-orange-500">
                RSSHub
              </span>
            )}
          </div>
          <div className="truncate text-xs font-normal text-text-secondary">
            {isRSSHub ? sourceUrl : feed.feedUrl}
          </div>
        </div>
      </div>
      {feed.description && (
        <div className="truncate pl-10 text-[13px] font-normal text-text/80">{feed.description}</div>
      )}
      <div className="flex items-center gap-3 pl-10 text-xs text-text-secondary">
        <span>{t('lite.discover.item_count', { count: feed.itemCount })}</span>
        {feed.items[0]?.publishedAt && (
          <span className="flex items-center gap-1">
            {t('lite.discover.last_updated')} <RelativeTime date={feed.items[0].publishedAt} />
          </span>
        )}
      </div>
    </div>
  )
}

/* 對應 Folo modules/shared/ViewSelectorRadioGroup：view radio 卡片 + 前幾篇 entries 預覽 */
const peerCheckedClass: Record<ViewName, string> = {
  Articles: 'peer-checked:text-lime-600 dark:peer-checked:text-lime-500',
  SocialMedia: 'peer-checked:text-sky-600 dark:peer-checked:text-sky-500',
  Pictures: 'peer-checked:text-green-600 dark:peer-checked:text-green-500',
}

function ViewSelectorRadioGroup({ register, view, feed, entries }: {
  register: ReturnType<ReturnType<typeof useForm<FormValues>>['register']>
  view: ViewName
  feed: PreviewData
  entries: PreviewData['items']
}) {
  const { t } = useTranslation('common')
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background/50">
      <div className="flex flex-row justify-around px-2 py-3">
        {views.map((v) => (
          <div key={v.view}>
            <input
              className="peer hidden"
              type="radio"
              id={`feed-form-view-${v.view}`}
              value={v.view}
              {...register}
            />
            <label
              htmlFor={`feed-form-view-${v.view}`}
              className={cn(
                'flex h-10 cursor-pointer flex-col items-center justify-center whitespace-nowrap text-xs leading-none',
                'text-text-secondary opacity-80 duration-200 hover:text-text peer-checked:opacity-100',
                peerCheckedClass[v.view],
              )}
            >
              {cloneElement(v.icon as React.ReactElement<{ className?: string }>, { className: 'size-[18px]' })}
              <span className="mt-1 text-xs">{t(v.i18nKey, { defaultValue: v.label })}</span>
            </label>
          </div>
        ))}
      </div>
      {/* 對應 Folo ViewSelectorRadioGroup 的 CardContent：預覽版型跟著選中的視圖切換，
          gridMode（Pictures）為 grid-cols-3，其餘直列 */}
      {entries.length > 0 && (
        <div
          className={cn(
            'w-full border-t border-border p-3',
            view === 'Pictures' ? 'grid grid-cols-3 gap-2' : 'flex flex-col gap-1',
          )}
        >
          {entries.slice(0, 3).map((entry, i) => (
            <EntryPreviewItem key={entry.url ?? i} entry={entry} view={view} feed={feed} />
          ))}
        </div>
      )}
    </div>
  )
}

/* 對應 Folo modules/entry-column/item-stateless：依視圖切換的預覽項
   （lite 的 preview 資料只有 title/url/image/publishedAt，取各版型的可用子集） */
function EntryPreviewItem({ entry, view, feed }: {
  entry: PreviewData['items'][number]
  view: ViewName
  feed: PreviewData
}) {
  if (view === 'Pictures') {
    // PictureItemStateLess：圖卡；無圖用灰底＋首字
    return (
      <div className="relative w-full select-none overflow-hidden rounded">
        {entry.image ? (
          <img src={entry.image} alt="" loading="lazy" className="aspect-square w-full object-cover" />
        ) : (
          <div className="flex aspect-square w-full items-center justify-center bg-fill text-2xl text-text-tertiary">
            {entry.title?.[0] ?? '🖼'}
          </div>
        )}
        <div className="mt-1 line-clamp-1 text-xs text-text-secondary">{entry.title}</div>
      </div>
    )
  }

  if (view === 'SocialMedia') {
    // SocialMediaItemStateLess：頭像＋作者·時間＋內文＋媒體橫排
    return (
      <div className="relative flex py-2">
        <FeedIcon title={feed.title} siteUrl={feed.siteUrl ?? feed.feedUrl} size={32} className="mt-1" />
        <div className="min-w-0 flex-1 text-sm">
          <div className="flex select-none flex-wrap items-center gap-x-1 leading-6">
            <span className="min-w-0 truncate text-base font-semibold">{feed.title}</span>
            {entry.publishedAt && (
              <>
                <span className="text-text-tertiary">·</span>
                <span className="text-text-tertiary"><RelativeTime date={entry.publishedAt} /></span>
              </>
            )}
          </div>
          <div className="mt-1 truncate text-sm leading-relaxed text-text/90">{entry.title ?? entry.url}</div>
          {entry.image && (
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              <img src={entry.image} alt="" loading="lazy" className="size-28 shrink-0 rounded object-cover" />
            </div>
          )}
        </div>
      </div>
    )
  }

  // ArticleItemStateLess：icon＋feed 名·時間／標題，右側縮圖
  return (
    <div className="group relative flex py-2">
      <FeedIcon title={feed.title} siteUrl={feed.siteUrl ?? feed.feedUrl} size={20} />
      <div className="-mt-0.5 min-w-0 flex-1 text-sm leading-tight">
        <div className="flex gap-1 text-[10px] font-bold text-text-secondary">
          <span className="truncate">{feed.title}</span>
          {entry.publishedAt && (
            <>
              <span>·</span>
              <span className="shrink-0"><RelativeTime date={entry.publishedAt} /></span>
            </>
          )}
        </div>
        <div className="relative my-0.5 truncate break-words font-medium text-text">
          {entry.title ?? entry.url}
        </div>
      </div>
      {entry.image && (
        <img src={entry.image} alt="" loading="lazy" className="ml-2 size-14 shrink-0 rounded object-cover" />
      )}
    </div>
  )
}
