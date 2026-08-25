// 對應 Folo modules/discover/FeedForm.tsx：follow 彈窗（載入 / 錯誤 / 表單三態）
// 結構照原版：FollowSummary + 標題（填充預設）+ 資料夾 + ViewSelectorRadioGroup + 底部按鈕列
import { cloneElement, useMemo } from 'react'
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
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LoadingCircle } from '@/components/ui/loading'
import { RelativeTime } from '@/components/ui/datetime'
import { FeedIcon } from '@/modules/feed/feed-icon'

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

  return (
    <Modal
      wide
      title={existing ? t('feed_form.update_follow') : t('feed_form.add_follow')}
      onClose={onClose}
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

function FeedInnerForm({ feed, sourceUrl, feeds, existing, defaultView, onClose }: {
  feed: PreviewData
  sourceUrl: string
  feeds: Feed[]
  existing: Feed | undefined
  defaultView: ViewName
  onClose: () => void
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
      queryClient.invalidateQueries()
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
              onClick={() => form.setValue('title', feed.title || '')}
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
          <Input id="feed-form-category" list="feed-form-category-options" {...form.register('category')} />
          <datalist id="feed-form-category-options">
            {categories.map((c) => <option key={c} value={c} />)}
          </datalist>
        </div>

        <div className="mb-4 space-y-2">
          <label className="text-sm font-semibold">{t('feed_form.view', { defaultValue: '視圖' })}</label>
          <ViewSelectorRadioGroup register={form.register('view')} entries={feed.items} />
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
        <span>{feed.itemCount} 篇文章</span>
        {feed.items[0]?.publishedAt && (
          <span className="flex items-center gap-1">
            最近更新 <RelativeTime date={feed.items[0].publishedAt} />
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

function ViewSelectorRadioGroup({ register, entries }: {
  register: ReturnType<ReturnType<typeof useForm<FormValues>>['register']>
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
      {entries.length > 0 && (
        <div className="flex w-full flex-col gap-2 border-t border-border p-3">
          {entries.slice(0, 3).map((entry, i) => (
            <div key={i} className="flex min-w-0 items-baseline gap-2 text-sm">
              <span className="truncate">{entry.title ?? entry.url}</span>
              {entry.publishedAt && (
                <span className="shrink-0 text-xs text-text-tertiary"><RelativeTime date={entry.publishedAt} /></span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
