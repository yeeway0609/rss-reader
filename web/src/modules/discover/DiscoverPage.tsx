// 對應 Folo pages/(main)/(layer)/(subview)/discover：hero 搜尋卡 + 分類面板（趨勢已按需求移除）
import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, type Feed } from '@/api'
import { cn } from '@/lib/cn'
import { CloseIcon } from '@/components/icons'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { RelativeTime } from '@/components/ui/datetime'
import { Modal } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { FeedFormModal } from './FeedForm'
import { useQuery } from '@tanstack/react-query'
import {
  buildRouteUrl, parseRouteParams, routePath, NAMESPACES, PINNED_ROUTES,
  type RSSHubNamespace, type RSSHubRoute,
} from './rsshub-data'
import { invalidateFeedData } from '@/lib/entry-state'

/* UnifiedDiscoverForm 的輸入類型自動偵測 */
function detectInputType(value: string): 'rss' | 'rsshub' | 'search' {
  const trimmed = value.trim()
  if (trimmed.startsWith('rsshub://')) return 'rsshub'
  if (/^https?:\/\//.test(trimmed)) return 'rss'
  return 'search'
}

interface Props {
  feeds: Feed[]
  onClose: () => void
}

export function DiscoverPage({ feeds, onClose }: Props) {
  const { t } = useTranslation()
  const [keyword, setKeyword] = useState('')
  const [subscribeUrl, setSubscribeUrl] = useState<string | null>(null)
  const [activeRoute, setActiveRoute] = useState<{ namespace: string; nsName: string; route: RSSHubRoute } | null>(null)
  const [showImport, setShowImport] = useState(false)
  const detectedType = detectInputType(keyword)

  const preview = useMutation({ mutationFn: (url: string) => api.previewFeed(url) })

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const value = keyword.trim()
    if (!value || detectedType === 'search') return
    preview.mutate(value)
  }

  return (
    <div className="relative flex size-full flex-col overflow-y-auto p-6">
      <button
        onClick={onClose}
        title={t('lite.discover.close')}
        className="absolute right-4 top-4 z-10 flex size-8 items-center justify-center rounded-full text-text-secondary hover:bg-fill hover:text-text"
      >
        <CloseIcon className="size-5" />
      </button>

      {/* Hero（rounded-[28px] 卡片 + 標題 + 統一輸入框） */}
      <section className="mx-auto mb-8 w-full max-w-5xl">
        <div className="rounded-[28px] border border-border bg-material-medium px-6 py-8 shadow-sm">
          <div className="text-center">
            <h1 className="mb-2 text-3xl font-bold text-text">{t('words.discover', { ns: 'common' })}</h1>
            <p className="text-sm text-text-secondary">{t('discover.tips.search_keyword')}</p>
          </div>
          <div className="mt-6 flex flex-col items-center">
            <form onSubmit={onSubmit} className="w-full max-w-2xl">
              <div className="rounded-2xl border border-border bg-background/70 p-4 shadow-sm">
                <label className="mb-2 block text-[13px] font-bold text-text">{t('discover.any_url_or_keyword')}</label>
                <Input
                  autoFocus
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={t('lite.discover.input_placeholder')}
                  className="h-12 text-base"
                />
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-tertiary">
                  <span>💡 {t('discover.tips.auto_detect')}</span>
                  <span>•</span>
                  {detectedType === 'search' && <span>{t('lite.discover.search_unsupported')}</span>}
                  {detectedType === 'rss' && <span>{t('lite.discover.rss_autodetect')}</span>}
                  {detectedType === 'rsshub' && (
                    <a
                      href="https://rsshub-doc.pages.dev/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-accent px-2 py-px text-accent hover:bg-accent/10"
                    >
                      RSSHub Docs
                    </a>
                  )}
                </div>
                <div className="mt-4 flex flex-col items-center gap-3">
                  <Button
                    type="submit"
                    disabled={!keyword.trim() || detectedType === 'search'}
                    isLoading={preview.isPending}
                    className="px-6 py-2"
                  >
                    {t('discover.preview')}
                  </Button>
                  <div className="mt-2 flex items-center justify-center gap-3 text-xs">
                    <ToolLink icon="icon-[mingcute--file-upload-line]" label={t('discover.tools.import')} onClick={() => setShowImport(true)} />
                    <ToolLink
                      icon="icon-[mingcute--file-download-line]"
                      label={t('discover.tools.export')}
                      onClick={() => window.open('/api/export-opml', '_blank')}
                    />
                  </div>
                </div>
              </div>
            </form>

            {preview.isError && (
              <p className="mt-4 text-xs text-red-500">{(preview.error as Error).message}</p>
            )}
            {preview.data && (
              <div className="mt-8 w-full max-w-2xl">
                <div className="mb-4 flex items-center gap-2 text-sm text-text-secondary">
                  {t('discover.search.results', { count: 1 })}
                  <button className="hover:text-accent" onClick={() => preview.reset()}>
                    <CloseIcon className="size-3.5" />
                  </button>
                </div>
                <FeedResultCard
                  data={preview.data}
                  isSubscribed={feeds.some((f) => f.url === preview.data!.feedUrl)}
                  onSubscribe={() => setSubscribeUrl(preview.data!.feedUrl)}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 分類面板（趨勢已移除；只保留訂閱中有在用的平台） */}
      {!preview.data && (
        <section className="mx-auto w-full max-w-5xl">
          <div className="relative mx-auto w-full max-w-[880px] space-y-5">
            <div className="flex items-center gap-1.5 text-sm font-medium text-text-secondary">
              <span className="icon-[mingcute--grid-line] size-4" />
              <span>{t('words.categories', { ns: 'common' })}</span>
            </div>
            <div className="min-h-[400px] space-y-4 rounded-2xl border border-border bg-background/70 p-4 shadow-sm">
              {NAMESPACES.map((meta) => (
                <PlatformCard
                  key={meta.namespace}
                  meta={meta}
                  onRouteClick={(route, nsName) =>
                    setActiveRoute({ namespace: meta.namespace, nsName, route })}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {activeRoute && (
        <RouteFormModal
          namespace={activeRoute.namespace}
          nsName={activeRoute.nsName}
          route={activeRoute.route}
          onClose={() => setActiveRoute(null)}
          onPreview={(url) => { setActiveRoute(null); setSubscribeUrl(url) }}
        />
      )}
      {subscribeUrl && (
        <FeedFormModal feeds={feeds} url={subscribeUrl} onClose={() => setSubscribeUrl(null)} />
      )}
      {showImport && <ImportOpmlModal onClose={() => setShowImport(false)} />}
    </div>
  )
}

function ToolLink({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors',
        'text-text-secondary hover:bg-fill hover:text-text',
      )}
    >
      <span className={cn(icon, 'size-3.5 shrink-0')} />
      <span>{label}</span>
    </button>
  )
}

type PreviewData = Awaited<ReturnType<typeof api.previewFeed>>

// getBackgroundGradient 的簡化版（同 feed-icon 的 hash 概念）：由標題雜湊出 145° 雙色漸層
function thumbGradientFor(text: string): string {
  let hash = 0
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  const hue = Math.abs(hash) % 360
  return `linear-gradient(145deg, hsl(${hue} 33% 65%), hsl(${hue} 33% 85%))`
}

/* 對應 DiscoverFeedCard 的 FeedCardMediaThumbnail：有圖疊漸層、無圖用標題色塊 */
function EntryThumbnail({ title, image }: { title: string | null | undefined; image: string | null | undefined }) {
  if (image) {
    return (
      <div className="relative size-full bg-fill">
        <img src={image} alt="" loading="lazy" className="size-full object-cover" />
        {/* hover 時由下而上疊一層暗色漸層（照 Folo :220） */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
      </div>
    )
  }
  return (
    <div className="relative size-full bg-fill">
      <div
        className="absolute inset-0 transition-transform duration-200 group-hover:scale-[1.01]"
        style={{ background: thumbGradientFor(title || 'Untitled') }}
      />
      <div className="absolute inset-0 flex items-center justify-center">
        {title ? (
          <div className="text-base font-medium text-white/90">{title.slice(0, 1).toUpperCase()}</div>
        ) : (
          <span className="icon-[mingcute--news-line] text-xl text-white/80" />
        )}
      </div>
      <div className="absolute inset-0 bg-black/0 transition-colors duration-200 group-hover:bg-black/5" />
    </div>
  )
}

/* 對應 DiscoverFeedCard + FollowSummary + SearchResultContent */
function FeedResultCard({ data, isSubscribed, onSubscribe }: {
  data: PreviewData
  isSubscribed: boolean
  onSubscribe: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="select-text overflow-hidden rounded-lg border border-border bg-background/80 backdrop-blur-xl">
      <div className="p-4 pb-2">
        <div className="flex select-text flex-col gap-2 text-sm">
          <div className="flex items-center">
            <FeedIcon title={data.title} siteUrl={data.siteUrl ?? data.feedUrl} size={32} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="mb-0.5 text-[15px] font-semibold">{data.title}</div>
              <div className="truncate text-xs font-normal text-text-secondary">{data.feedUrl}</div>
            </div>
          </div>
          {data.description && (
            <div className="truncate pl-10 text-[13px] font-normal text-text/80">{data.description}</div>
          )}
        </div>
      </div>
      <div className="px-4 pb-4">
        {data.items.length > 0 && (
          <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
            {data.items.map((entry, i) => (
              <a
                key={i}
                href={entry.url ?? '#'}
                target="_blank"
                rel="noreferrer"
                className="group relative flex flex-col overflow-hidden rounded-lg bg-material-medium transition-[translate,box-shadow] duration-200 hover:-translate-y-px hover:shadow-md"
              >
                <div className="aspect-[3/2] w-full overflow-hidden">
                  <EntryThumbnail title={entry.title} image={entry.image} />
                </div>
                <div className="flex flex-1 flex-col justify-between p-3">
                  {/* hover 標題變色（對應 Folo group-hover:text-black/white，這裡用 accent） */}
                  <div className="line-clamp-2 text-xs font-medium leading-4 transition-colors group-hover:text-accent">{entry.title ?? entry.url}</div>
                  {entry.publishedAt && (
                    <div className="mt-1 text-xs text-text-tertiary"><RelativeTime date={entry.publishedAt} /></div>
                  )}
                </div>
              </a>
            ))}
          </div>
        )}
        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="text-sm text-text-secondary">{t('lite.discover.item_count', { count: data.itemCount })}</div>
          <div className="flex items-center gap-2">
            {/* 對應 Folo FeedCardActions 的預覽鈕：lite 沒有 feed 內頁路由，改開新分頁 */}
            {!isSubscribed && (
              <Button
                variant="ghost"
                onClick={() => window.open(data.siteUrl ?? data.feedUrl, '_blank', 'noopener')}
              >
                {t('discover.preview')}
              </Button>
            )}
            {/* 已跟隨也可再開表單更新（對應 Folo DiscoverFeedCard 的 Followed 按鈕） */}
            <Button variant={isSubscribed ? 'outline' : 'primary'} onClick={onSubscribe}>
              {isSubscribed ? t('lite.discover.subscribed') : t('feed_form.follow')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* 對應 category/[category].tsx 的 RecommendationListItem：路由清單從 RSSHub API 動態取得 */
function PlatformCard({ meta, onRouteClick }: {
  meta: (typeof NAMESPACES)[number]
  onRouteClick: (route: RSSHubRoute, nsName: string) => void
}) {
  const { t } = useTranslation()
  const nsQuery = useQuery<RSSHubNamespace>({
    queryKey: ['rsshub-ns', meta.namespace],
    queryFn: () => api.rsshubNamespace(meta.namespace),
    staleTime: 24 * 60 * 60 * 1000,
    retry: 1,
  })
  const pinned = PINNED_ROUTES[meta.namespace] ?? []
  const routes = Object.values(nsQuery.data?.routes ?? {}).sort((a, b) => {
    const rank = (r: RSSHubRoute) => {
      const i = pinned.indexOf(routePath(r))
      return i === -1 ? pinned.length : i
    }
    return rank(a) - rank(b)
  })
  const nsName = nsQuery.data?.name ?? meta.name

  return (
    <div className="overflow-hidden rounded-lg border border-border transition-shadow duration-200 hover:shadow-md">
      <div className="flex items-center gap-3 border-b border-border p-4">
        <div className="size-8 overflow-hidden rounded-full bg-background">
          <FeedIcon title={meta.name} siteUrl={`https://${meta.url}`} size={32} noMargin />
        </div>
        <div className="flex w-full flex-1 items-center justify-between">
          <h3 className="line-clamp-1 text-base font-medium">
            <a href={`https://${meta.url}`} target="_blank" rel="noreferrer" className="hover:underline">
              {meta.name}
            </a>
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {!nsQuery.isLoading && !nsQuery.isError && (
              <span className="text-text-tertiary">{t('lite.discover.route_count', { count: routes.length })}</span>
            )}
            {meta.categories.map((c) => (
              <span key={c} className="rounded-full bg-accent/10 px-2 py-0.5 leading-5 text-accent">{t(`discover.category.${c}`, { ns: 'common' })}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="p-4 pt-2">
        {nsQuery.isLoading && <p className="py-2 text-sm text-text-tertiary">{t('lite.discover.loading_routes')}</p>}
        {nsQuery.isError && (
          <p className="py-2 text-sm text-red-500">
            {t('lite.discover.routes_load_failed', { error: (nsQuery.error as Error).message })}
          </p>
        )}
        <ul className="text-text">
          {routes.map((route) => (
            <li
              key={routePath(route)}
              role="button"
              onClick={() => onRouteClick(route, nsName)}
              className="-mx-4 cursor-pointer rounded p-3 px-5 transition-colors hover:bg-material-medium"
            >
              <div className="flex w-full items-center gap-2">
                <div className="mr-2 size-1.5 shrink-0 rounded-full bg-accent" />
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="shrink-0 text-[15px] font-medium">{route.name}</span>
                  <span className="truncate text-xs text-text-secondary">
                    {`rsshub://${meta.namespace}${routePath(route)}`}
                  </span>
                </div>
                {route.features && (route.features.requireConfig === true ||
                  (Array.isArray(route.features.requireConfig) && route.features.requireConfig.length > 0)) && (
                  <span title={t('lite.discover.requires_config_tooltip')} className="shrink-0 text-xs text-amber-500">{t('lite.discover.requires_config')}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/* 對應 DiscoverFeedForm：路由參數表單由 RSSHub metadata 自動生成 + 即時預覽 */
function RouteFormModal({ namespace, nsName, route, onClose, onPreview }: {
  namespace: string
  nsName: string
  route: RSSHubRoute
  onClose: () => void
  onPreview: (url: string) => void
}) {
  const { t } = useTranslation()
  const params = useMemo(() => parseRouteParams(route, namespace), [route, namespace])
  const defaults = useMemo(
    () => Object.fromEntries(params.filter((p) => p.defaultValue).map((p) => [p.key, p.defaultValue!])),
    [params],
  )
  const [values, setValues] = useState<Record<string, string>>(defaults)
  const [copied, setCopied] = useState(false)
  const builtUrl = useMemo(() => buildRouteUrl(namespace, route, values), [namespace, route, values])
  const isMissing = (p: (typeof params)[number]) => !p.optional && !(values[p.key] ?? '').trim()
  const valid = !params.some(isMissing)
  // 必填提示等使用者動過該欄位或按過預覽才出現，不在剛打開時就整排標紅
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [triedPreview, setTriedPreview] = useState(false)
  // 對應 Folo 的 setClickOutSideToDismiss(!form.formState.isDirty)
  const isDirty = useMemo(
    () => params.some((p) => (values[p.key] ?? '') !== (defaults[p.key] ?? '')),
    [params, values, defaults],
  )

  const copyUrl = () => {
    navigator.clipboard.writeText(builtUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Modal title={`${nsName} - ${route.name}`} onClose={onClose} clickOutsideToDismiss={!isDirty}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onPreview(builtUrl)
          else setTriedPreview(true)
        }}
      >
        {/* 預覽 URL 置頂 + hover 複製鈕（對應 Folo DiscoverFeedForm 的 PreviewUrl） */}
        <div className="group relative">
          <pre className="w-full whitespace-pre-line break-words rounded bg-material-medium p-2 pr-8 text-xs text-text-secondary">
            {builtUrl}
          </pre>
          <button
            type="button"
            onClick={copyUrl}
            title={t('words.copy', { ns: 'common' })}
            className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded text-text-tertiary opacity-0 transition-opacity hover:bg-fill hover:text-text group-hover:opacity-100"
          >
            <span className={cn('size-3.5', copied ? 'icon-[mingcute--check-line] text-green-500' : 'icon-[mingcute--copy-2-line]')} />
          </button>
        </div>
        {route.description && (
          <p className="whitespace-pre-line text-xs text-text-secondary">{route.description}</p>
        )}
        {params.length === 0 && (
          <p className="text-sm text-text-tertiary">{t('lite.discover.no_params')}</p>
        )}
        {params.map((p, i) => {
          const showRequired = isMissing(p) && (triedPreview || touched[p.key])
          return (
            <div key={p.key} className="flex flex-col space-y-2">
              <label htmlFor={`route-param-${p.key}`} className="pl-3 text-[13px] font-bold capitalize text-text">
                {p.key}
                {!p.optional && <sup className="ml-1 align-sub text-red-500">*</sup>}
              </label>
              {p.options?.length ? (
                /* 自家 Select 對齊 Folo DiscoverFeedForm（Radix 的 SelectItem 不接受空字串 value，用 sentinel 表示預設） */
                <Select
                  value={(values[p.key] ?? p.defaultValue) || '__default__'}
                  options={[
                    ...(p.optional ? [{ value: '__default__', label: t('discover.default_option') }] : []),
                    ...p.options.map((o) => ({ value: o.value, label: o.label })),
                  ]}
                  onChange={(v) => {
                    setValues((s) => ({ ...s, [p.key]: v === '__default__' ? '' : v }))
                    setTouched((s) => ({ ...s, [p.key]: true }))
                  }}
                />
              ) : (
                <Input
                  id={`route-param-${p.key}`}
                  value={values[p.key] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [p.key]: e.target.value }))}
                  onBlur={() => setTouched((s) => ({ ...s, [p.key]: true }))}
                  placeholder={p.placeholder ? `e.g. ${p.placeholder}` : undefined}
                  autoFocus={i === 0}
                  aria-invalid={showRequired || undefined}
                  aria-describedby={showRequired ? `route-param-${p.key}-error` : undefined}
                />
              )}
              {showRequired && (
                <p id={`route-param-${p.key}-error`} className="pl-3 text-xs text-red-500">{t('lite.discover.required')}</p>
              )}
              {p.description && (
                <p className="w-full break-all pl-3 text-xs text-text-secondary">{p.description}</p>
              )}
            </div>
          )
        })}
        {/* 不 disable：按下去才能告訴使用者還缺哪個參數 */}
        <Button type="submit" className="w-full">
          {t('discover.preview')}
        </Button>
      </form>
    </Modal>
  )
}

/* 對應 DiscoverImport（簡化：直接上傳 → 匯入） */
function ImportOpmlModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [fileName, setFileName] = useState<string | null>(null)
  const [xml, setXml] = useState<string | null>(null)

  const importMutation = useMutation({
    mutationFn: (content: string) => api.importOpml(content),
    onSuccess: () => invalidateFeedData(queryClient),
  })

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setFileName(file.name)
    setXml(await file.text())
    importMutation.reset()
  }

  return (
    <Modal title={t('discover.tools.import')} onClose={onClose}>
      <div className="space-y-4">
        <label
          className={cn(
            'flex h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border',
            'text-text-tertiary transition-colors hover:border-accent/50 hover:text-text-secondary',
          )}
        >
          <span className="icon-[mingcute--file-upload-line] size-8" />
          <span className="text-sm">{fileName ?? t('discover.import.click_to_upload')}</span>
          <input
            type="file"
            accept=".opml,.xml"
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </label>
        {importMutation.isSuccess && (
          <p className="text-sm text-green-600">
            {t('lite.discover.import_done', { count: importMutation.data.added })}
            {importMutation.data.existing > 0 && t('lite.discover.import_existing', { count: importMutation.data.existing })}
            {importMutation.data.added > 0 ? t('lite.discover.import_fetching') : t('lite.discover.import_end')}
          </p>
        )}
        {importMutation.isError && (
          <p className="text-sm text-red-500">{(importMutation.error as Error).message}</p>
        )}
        <Button
          onClick={() => xml && importMutation.mutate(xml)}
          disabled={!xml}
          isLoading={importMutation.isPending}
          className="w-full"
        >
          {t('words.import')}
        </Button>
      </div>
    </Modal>
  )
}
