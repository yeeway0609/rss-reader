// 對應 Folo modules/entry-column/index.tsx + list.tsx + layouts/EntryListHeader.tsx
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useEventCallback } from '@/hooks/useEventCallback'
import clsx from 'clsx'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual'
import { api, type EntryCursor, type EntrySummary, type Feed, type Selection } from '@/api'
import { getView, readableContentMaxWidth } from '@/constants/views'
import { nav } from '@/lib/nav'
import { createReadBatcher } from '@/lib/read-batcher'
import { isManuallyUnread, markEntriesRead, patchEntriesCache, setEntryState, invalidateFeedData } from '@/lib/entry-state'
import { scrollRangeIntoView } from './scroll-into-view'
import { useSettings } from '@/atoms/settings'
import {
  CheckCircleIcon, CheckCircleFillIcon, FoloLogo, RefreshIcon, RoundIcon, RoundOutlineIcon,
} from '@/components/icons'
import { ContextMenu } from '@/components/ui/context-menu'
import { useMobile } from '@/hooks/useMobile'
import { Tooltip } from '@/components/ui/tooltip'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { IconSwap } from '@/components/ui/icon-swap'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { toast } from 'sonner'
import { AnimatePresence, motion } from 'motion/react'
import { useEntryActions } from '@/modules/command/entry-actions'
import { useEntryTranslationVersion } from '@/lib/translation'
import { FontZoomIcon } from '@/modules/customize-toolbar/font-zoom-icon'
import { EntryHoverActions } from './EntryHoverActions'
import { SelectionBar } from './SelectionBar'
import { EntryItemSkeleton } from './EntryItemSkeleton'
import { ListItem } from './templates/ListItemTemplate'
import { SocialMediaItem } from './items/SocialMediaItem'
import { PICTURE_COLUMNS_RANGE, PictureMasonry, pictureColumnsNow } from './PictureMasonry'
import { MobileEntryListHeader, type HeaderAction } from './MobileEntryListHeader'

const PAGE_SIZE = 60

/* 捲動位置記憶（對應 Folo list.tsx 的 scroll offset LRU 快取） */
const scrollMemory = new Map<string, number>()

/* 瀏覽器連線狀態。不用 TanStack 的 onlineManager：它開頁時一律當作在線，
 * 離線狀態下開頁、之後恢復連線，它不會發出變化 */
function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

interface Props {
  selection: Selection
  feeds: Feed[]
  selectedEntryId: number | null
  onSelectEntry: (id: number) => void
  /** 手機版：header 左側的漢堡選單，打開訂閱列表側欄 */
  onOpenMenu?: () => void
}

export function EntryColumn({ selection, feeds, selectedEntryId, onSelectEntry, onOpenMenu }: Props) {
  const { t } = useTranslation()
  const isMobile = useMobile()
  const queryClient = useQueryClient()
  const { settings, set } = useSettings()
  const view = getView(selection.view)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  // 捲動容器改用 state：ScrollArea viewport 的 ref 掛在祖先節點，
  // 子元件（虛擬列表/瀑布牆）的掛載 effect 會比祖先 ref 先跑，
  // 用 callback ref 觸發重渲染才能保證拿得到元素
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)
  const setScrollRef = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el
    setScrollEl(el)
  }, [])
  const unreadOnly = settings.unreadOnly
  const oldestFirst = settings.oldestFirst[selection.view]

  const entriesQueryKey = useMemo(
    () => ['entries', selection, unreadOnly, oldestFirst] as const,
    [selection, unreadOnly, oldestFirst],
  )
  const entriesFetchOpts = useMemo(
    () => ({ unreadOnly, oldestFirst, withContent: selection.view === 'SocialMedia', limit: PAGE_SIZE }),
    [unreadOnly, oldestFirst, selection.view],
  )

  const entriesQuery = useInfiniteQuery({
    queryKey: entriesQueryKey,
    queryFn: ({ pageParam }) => api.entries(selection, entriesFetchOpts, pageParam),
    initialPageParam: undefined as EntryCursor | undefined,
    getNextPageParam: (lastPage): EntryCursor | undefined => {
      if (lastPage.length < PAGE_SIZE) return undefined
      const last = lastPage[lastPage.length - 1]
      return oldestFirst
        ? { after: last.publishedAt, afterId: last.id }
        : { before: last.publishedAt, beforeId: last.id }
    },
    // 照 Folo store/entry/hooks.ts:128-131：列表不自動整份重抓。
    // infinite query 的重抓會把已累積的每一頁都重打一次，捲得越深越貴，
    // 而且整批 entry 物件換新會讓卡片重掛、圖片重載。新文章改由下面只補第一頁
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  /* 上面關掉了 refetchOnReconnect，首次載入失敗後就算恢復連線也不會自己重抓。
   * 只補「完全沒資料」的情況；暫停中（fetchStatus paused）的請求 TanStack 會自己續跑 */
  const isOnline = useSyncExternalStore(subscribeOnline, () => navigator.onLine)
  const entriesQueryRef = useRef(entriesQuery)
  entriesQueryRef.current = entriesQuery
  useEffect(() => {
    const onOnline = () => {
      const q = entriesQueryRef.current
      if (q.isError && !q.data) q.refetch()
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [])

  /* 新文章輪詢：只抓第一頁，把「比目前最新一筆更新」的項目補進 page 0 的最前面。
   * Folo 是靠 feedUnreadDirty 判斷該不該重抓整個 query；lite 沒有那套 dirty 追蹤，
   * 改成這個增量版本——成本固定是一次請求，跟已捲多深無關。
   * 只往前補、不改動既有頁面，所以不會和 getNextPageParam 的 cursor 打架產生破洞 */
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.visibilityState !== 'visible') return
      const cached = queryClient.getQueryData<{ pages: EntrySummary[][]; pageParams: unknown[] }>(entriesQueryKey)
      if (oldestFirst) {
        /* 舊到新：新文章排在最尾端。還有下一頁時捲到底自然會抓到；
         * 已經到底（最後一頁不滿）才主動從最後一筆往後補，接在最後一頁後面 */
        const lastPage = cached?.pages.at(-1)
        const tail = lastPage?.at(-1)
        if (!tail || lastPage!.length >= PAGE_SIZE) return
        let fresh: EntrySummary[]
        try {
          fresh = await api.entries(selection, entriesFetchOpts, { after: tail.publishedAt, afterId: tail.id })
        } catch {
          return
        }
        if (!fresh.length) return
        queryClient.setQueryData<{ pages: EntrySummary[][]; pageParams: unknown[] }>(
          entriesQueryKey,
          (data) => {
            if (!data) return data
            // 等待回應期間列表可能已經變了（例如捲到底又抓了一頁），尾端不同就放棄這輪
            if (data.pages.at(-1)?.at(-1)?.id !== tail.id) return data
            return { ...data, pages: [...data.pages.slice(0, -1), [...data.pages.at(-1)!, ...fresh]] }
          },
        )
        return
      }
      const head = cached?.pages[0]?.[0]
      if (!head) return
      let firstPage: EntrySummary[]
      try {
        firstPage = await api.entries(selection, entriesFetchOpts)
      } catch {
        return // 網路暫時不通就等下一輪
      }
      // 後端排序是 published_at DESC, id DESC（db.js:159），用同一組鍵判斷「更新」
      const fresh = firstPage.filter((e) =>
        e.publishedAt > head.publishedAt || (e.publishedAt === head.publishedAt && e.id > head.id))
      if (!fresh.length) return
      queryClient.setQueryData<{ pages: EntrySummary[][]; pageParams: unknown[] }>(
        entriesQueryKey,
        (data) => data && { ...data, pages: [[...fresh, ...data.pages[0]], ...data.pages.slice(1)] },
      )
    }, 120_000)
    return () => clearInterval(timer)
  }, [queryClient, entriesQueryKey, entriesFetchOpts, selection, oldestFirst])

  /* 這次掛載的列表是不是剛從骨架屏換過來（決定進場用 skeleton reveal 還是一般淡入） */
  const revealFromSkeletonRef = useRef(false)
  if (entriesQuery.isLoading) revealFromSkeletonRef.current = true

  const markAllMutation = useMutation({
    mutationFn: () => api.markAllRead(selection),
    onSuccess: () => invalidateFeedData(queryClient),
  })

  /* 「全部標為已讀」按兩下確認：第一下只把按鈕切成待確認（實心圖示），第二下才 mutate。
   * 滑鼠移開或切換 feed / 篩選就回到未確認，避免之後誤觸一下就執行 */
  const [markAllArmed, setMarkAllArmed] = useState(false)
  const onMarkAllClick = () => {
    if (!markAllArmed) {
      setMarkAllArmed(true)
      return
    }
    setMarkAllArmed(false)
    markAllMutation.mutate()
  }
  const refreshMutation = useMutation({
    mutationFn: api.refresh,
    // 後端背景抓取，輪詢進度，完成後刷新列表（原 sidebar 重新獲取鈕的邏輯搬過來）
    onSuccess: () => new Promise<void>((resolve) => {
      const poll = setInterval(async () => {
        try {
          const status = await api.refreshStatus()
          if (!status.running) {
            clearInterval(poll)
            invalidateFeedData(queryClient)
            toast.success(t('lite.entry.refresh_done', { count: status.done }))
            resolve()
          }
        } catch {
          // 查詢失敗就停止輪詢，避免孤兒 interval 每 2 秒打一次到天荒地老
          clearInterval(poll)
          resolve()
        }
      }, 2000)
    }),
  })

  const entries = useMemo(() => entriesQuery.data?.pages.flat() ?? [], [entriesQuery.data])

  /* 鍵盤導航註冊 */
  nav.entries = entries
  useEffect(() => {
    nav.listEl = scrollRef.current
    return () => { nav.listEl = null }
  })

  /* 捲動位置記憶：切換視圖/訂閱源後回來還原位置 */
  const scrollKey = JSON.stringify([selection, unreadOnly, oldestFirst])
  useLayoutEffect(() => {
    if (entriesQuery.isLoading) return
    const el = scrollRef.current
    if (el) el.scrollTop = scrollMemory.get(scrollKey) ?? 0
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollKey, entriesQuery.isLoading, scrollEl])
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      scrollMemory.set(scrollKey, el.scrollTop)
      if (scrollMemory.size > 50) scrollMemory.delete(scrollMemory.keys().next().value!)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [scrollKey, scrollEl])

  /* 滾動即標已讀：只更新快取內的 read 標記，不觸發列表重排 */
  const readBatcher = useMemo(() => createReadBatcher(api.markReadBatch, () => {
    queryClient.invalidateQueries({ queryKey: ['feeds'] })
  }), [queryClient])

  const markScrolledPast = useCallback((scrolledIds: number[]) => {
    const ids = scrolledIds.filter((id) => !isManuallyUnread(id))
    if (!ids.length) return
    readBatcher.add(ids)
    patchEntriesCache(queryClient, ids, { read: true })
  }, [readBatcher, queryClient])

  /* 多選模式（只有圖片視圖有；工具列「選取」鈕開關）。
   * 狀態放這裡而不是 PictureMasonry，因為底部的 SelectionBar 也要用同一份 */
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set())
  const toggleSelect = useCallback((id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])
  const exitSelectMode = useCallback(() => {
    setSelectMode(false)
    setSelectedIds(new Set())
  }, [])
  /* 換訂閱源 / 換視圖就退出選取：留著的選取集合會指向已經不在畫面上的文章 */
  useEffect(() => { exitSelectMode() }, [scrollKey, exitSelectMode])
  useEffect(() => { setMarkAllArmed(false) }, [scrollKey])
  /* Esc 結束選取 */
  useEffect(() => {
    if (!selectMode) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') exitSelectMode() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectMode, exitSelectMode])

  const headerTitle = selection.starred
    ? t('words.starred', { ns: 'common' })
    : selection.feedId
      ? (() => {
          const feed = feeds.find((f) => f.id === selection.feedId)
          return feed?.kind === 'read_later' ? t('lite.read_later.title') : feed?.title ?? ''
        })()
      : selection.folder ?? t(view.i18nKey, { ns: 'common', defaultValue: view.label })

  /* 瀑布牆的無限捲動 */
  useEffect(() => {
    if (!view.gridMode) return
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      if (el.scrollTop + el.clientHeight > el.scrollHeight - 800 &&
          entriesQuery.hasNextPage && !entriesQuery.isFetchingNextPage) {
        entriesQuery.fetchNextPage()
      }
    }
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [view.gridMode, entriesQuery, scrollEl])

  /* 滾動即標已讀的收尾：列表／瀑布牆都是「捲出視野頂端」才標，但尾端沒有留白，
   * 最後一屏永遠捲不出去。沒有下一頁時捲到底，就把剩下的未讀一起標掉 */
  const scrollMarkRead = settings.scrollMarkUnread[selection.view]
  const hasNextPage = entriesQuery.hasNextPage
  useEffect(() => {
    if (!scrollMarkRead || hasNextPage) return
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      // 留 2px 容差：縮放比例下 scrollTop 可能是小數，永遠差一點點碰不到底
      if (el.scrollTop + el.clientHeight < el.scrollHeight - 2) return
      markScrolledPast(entries.filter((e) => !e.read).map((e) => e.id))
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [scrollMarkRead, hasNextPage, entries, markScrolledPast, scrollEl])

  /* 「N 篇新內容」提示（對應 Folo 的 new entries pill）：使用者捲在下方時有新文章抵達 */
  const [newCount, setNewCount] = useState(0)
  const newestIdRef = useRef<number | null>(null)
  useEffect(() => {
    newestIdRef.current = null
    setNewCount(0)
  }, [scrollKey])
  useEffect(() => {
    const first = entries[0]?.id ?? null
    if (newestIdRef.current === null) {
      newestIdRef.current = first
      return
    }
    if (first !== null && first !== newestIdRef.current) {
      const el = scrollRef.current
      if (el && el.scrollTop > 200) {
        const idx = entries.findIndex((e) => e.id === newestIdRef.current)
        setNewCount(idx > 0 ? idx : 0)
      } else {
        newestIdRef.current = first
        setNewCount(0)
      }
    }
  }, [entries, scrollKey])

  /* header 的按鈕：定義共用，桌面（EntryListHeader）與手機（MobileEntryListHeader）各自排版 */
  const headerActions: HeaderAction[] = [
    // 社群媒體在列表內閱讀，字級縮放放這裡（獨立於閱讀面板的 contentFontSize）
    ...(selection.view === 'SocialMedia' ? (['zoomOut', 'zoomIn'] as const).map((id): HeaderAction => ({
      key: id,
      title: t(id === 'zoomIn' ? 'lite.entry.post_zoom_in_size' : 'lite.entry.post_zoom_out_size', { size: settings.socialMediaFontSize }),
      icon: <FontZoomIcon dir={id === 'zoomIn' ? 'in' : 'out'} />,
      onClick: () => set('socialMediaFontSize',
        Math.min(24, Math.max(12, settings.socialMediaFontSize + (id === 'zoomIn' ? 2 : -2)))),
    })) : []),
    // 圖片視圖的放大／縮小：調整瀑布牆欄數（放大＝欄數變少、圖變大）。手機與桌面各存一份
    ...(view.gridMode ? (['zoomOut', 'zoomIn'] as const).map((id): HeaderAction => ({
      key: `picture-${id}`,
      title: t(id === 'zoomIn' ? 'lite.entry.picture_zoom_in' : 'lite.entry.picture_zoom_out'),
      icon: <span className={clsx('size-4', id === 'zoomIn' ? 'icon-[mingcute--zoom-in-line]' : 'icon-[mingcute--zoom-out-line]')} />,
      onClick: () => {
        const delta = id === 'zoomIn' ? -1 : 1
        const [min, max] = PICTURE_COLUMNS_RANGE[isMobile ? 'mobile' : 'desktop']
        const current = isMobile ? settings.pictureViewColumnsMobile
          : settings.pictureViewColumns !== 'auto' ? Number(settings.pictureViewColumns) : pictureColumnsNow.current
        const next = Math.min(max, Math.max(min, (current || (isMobile ? 2 : 4)) + delta))
        if (isMobile) set('pictureViewColumnsMobile', next)
        else set('pictureViewColumns', `${next}`)
      },
    })) : []),
    // 選取：只在圖片視圖出現（其他視圖沒有可挑的圖卡）
    ...(view.gridMode ? [{
      key: 'select',
      title: selectMode
        ? t('entry_list_header.selection.exit')
        : t('entry_list_header.selection.enter'),
      icon: (
        <IconSwap
          swapped={selectMode}
          from={<span className="icon-[mingcute--multiselect-line] size-4" />}
          to={<span className="icon-[mingcute--multiselect-fill] size-4" />}
        />
      ),
      onClick: () => (selectMode ? exitSelectMode() : setSelectMode(true)),
      active: selectMode,
    }] : []),
    {
      key: 'refresh',
      title: t('entry_list_header.refresh'),
      icon: <RefreshIcon className={clsx('size-4', refreshMutation.isPending && 'animate-spin')} />,
      onClick: () => refreshMutation.mutate(),
    },
    {
      key: 'sort',
      title: oldestFirst ? t('entry_list_header.sort_oldest_first') : t('entry_list_header.sort_newest_first'),
      icon: (
        <IconSwap
          swapped={oldestFirst}
          from={<span className="icon-[mingcute--sort-descending-line] size-4" />}
          to={<span className="icon-[mingcute--sort-ascending-line] size-4" />}
        />
      ),
      onClick: () => set('oldestFirst', { ...settings.oldestFirst, [selection.view]: !oldestFirst }),
    },
    {
      key: 'unreadOnly',
      title: unreadOnly ? t('entry_list_header.show_all') : t('entry_list_header.show_unread_only'),
      icon: <IconSwap swapped={unreadOnly} from={<RoundOutlineIcon className="size-4" />} to={<RoundIcon className="size-4" />} />,
      onClick: () => set('unreadOnly', !unreadOnly),
    },
    {
      key: 'markAll',
      title: markAllArmed ? t('mark_all_read_button.confirm_mark_all_info') : t('sidebar.feed_actions.mark_all_as_read'),
      icon: (
        <IconSwap
          swapped={markAllArmed}
          from={<CheckCircleIcon className="size-4" />}
          to={<CheckCircleFillIcon className="size-4 text-amber-500" />}
        />
      ),
      onClick: onMarkAllClick,
      onMouseLeave: () => setMarkAllArmed(false),
      active: markAllArmed,
    },
  ]

  return (
    <div className="@container relative flex h-full flex-1 flex-col">
      {isMobile
        ? <MobileEntryListHeader
            // 單一 feed／資料夾／收藏才顯示名稱；視圖的全部文章看底部列就知道在哪
            title={selection.feedId != null || selection.folder || selection.starred ? headerTitle : null}
            actions={headerActions}
            onOpenMenu={onOpenMenu}
          />
        : <EntryListHeader title={headerTitle} actions={headerActions} view={selection.view} />}

      <AnimatePresence>
        {newCount > 0 && (
          <motion.button
            initial={{ y: -16, opacity: 0, x: '-50%' }}
            animate={{ y: 0, opacity: 1, x: '-50%' }}
            exit={{ y: -16, opacity: 0, x: '-50%' }}
            transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            onClick={() => {
              scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
              newestIdRef.current = entries[0]?.id ?? null
              setNewCount(0)
            }}
            className="absolute left-1/2 top-16 z-10 rounded-full bg-accent px-3 py-1 text-xs font-medium text-white shadow-lg hover:opacity-90"
          >
            ↑ {t('entry_list_header.new_entries_available', { count: newCount })}
          </motion.button>
        )}
      </AnimatePresence>
      {/* 首次載入顯示 10 筆骨架屏（對應 Folo EntryItemSkeleton，依 view 有不同形狀）；
          空狀態不進捲動區，直接在 flex-1 容器置中（空狀態 h-full 在捲動內容裡撐不起來） */}
      {entriesQuery.isLoading ? (
        <div className="flex-1 overflow-hidden">
          <EntryItemSkeleton view={selection.view} count={10} />
        </div>
      ) : entries.length === 0 ? (
        /* 全部已讀（照 Folo list.tsx 的 zero unread 畫面：celebrate icon + entry_list.zero_unread）。
         * 只看伺服器回傳是否為空：這次才讀完的項目還留在列表上，不能一讀完就整片換成空狀態 */
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-text-tertiary">
          {/* 載入失敗 / 離線時 isLoading 已是 false、列表也是空的，不先攔下來會誤顯示成「全部已讀」。
              離線開頁時 TanStack 不知道離線，請求照發、失敗成 error，所以 error 也要看瀏覽器連線狀態 */}
          {entriesQuery.fetchStatus === 'paused' || (entriesQuery.isError && !isOnline) ? (
            <>
              <span className="icon-[mingcute--wifi-off-line] -mt-11 text-3xl" />
              <span className="text-base">{t('entry_list.offline')}</span>
            </>
          ) : entriesQuery.isError ? (
            <>
              <span className="icon-[mingcute--warning-line] -mt-11 text-3xl text-red-500" />
              <span className="text-base">{t('entry_list.load_failed')}</span>
              <span className="text-xs">{entriesQuery.error.message}</span>
              <Button
                variant="outline"
                className="mt-2"
                isLoading={entriesQuery.isFetching}
                onClick={() => entriesQuery.refetch()}
              >
                {t('retry', { ns: 'common' })}
              </Button>
            </>
          ) : unreadOnly ? (
            <>
              <span className="icon-[mingcute--celebrate-line] -mt-11 text-3xl" />
              <span className="text-base">{t('entry_list.zero_unread')}</span>
            </>
          ) : (
            <>
              <FoloLogo className="size-9" />
              <p className="text-sm">{t('lite.entry.empty')}</p>
            </>
          )}
        </div>
      ) : (
      <ScrollArea className="flex-1" viewportRef={setScrollRef}>
        <motion.div
          key={scrollKey}
          {...(revealFromSkeletonRef.current ? {
            // 從骨架屏換成內容：照 transitions.dev skeleton reveal 帶模糊淡入。
            // 結束後拿掉 filter，否則 blur(0) 仍會成為 backdrop root，讓列表裡的 backdrop-blur 失效
            initial: { opacity: 0.01, filter: 'blur(2px)' },
            animate: { opacity: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' } },
            transition: { duration: 0.4, ease: 'easeInOut' },
          } : {
            initial: { opacity: 0.01 },
            animate: { opacity: 1 },
            transition: { duration: 0.15 },
          })}
          onAnimationComplete={() => { revealFromSkeletonRef.current = false }}
        >
        {view.gridMode ? (
          <>
            <PictureMasonry
              entries={entries}
              onOpen={onSelectEntry}
              scrollElement={scrollEl}
              selectedEntryId={selectedEntryId}
              onScrolledPast={settings.scrollMarkUnread[selection.view] ? markScrolledPast : undefined}
              onRendered={settings.renderMarkUnread[selection.view] ? markScrolledPast : undefined}
              selectMode={selectMode}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
            />
            {/* 載入下一頁：清單尾補幾張骨架卡 */}
            {entriesQuery.isFetchingNextPage && <EntryItemSkeleton view={selection.view} count={4} />}
            {entries.length > 0 && <FooterMarkItem view={selection.view} entries={entries} />}
          </>
        ) : (
          <>
            <EntryList
              entries={entries}
              view={selection.view}
              scrollElement={scrollEl}
              selectedEntryId={selectedEntryId}
              onSelectEntry={onSelectEntry}
              hasNextPage={!!entriesQuery.hasNextPage}
              fetchNextPage={() => entriesQuery.fetchNextPage()}
              isFetchingNextPage={entriesQuery.isFetchingNextPage}
              onScrolledPast={settings.scrollMarkUnread[selection.view] ? markScrolledPast : undefined}
              groupByDate={settings.groupByDate}
              hoverMarkUnread={settings.hoverMarkUnread[selection.view]}
            />
            {/* 載入下一頁：清單尾顯示 4 筆骨架屏（對應 Folo isFetchingNextPage 的 EntryItemSkeleton） */}
            {entriesQuery.isFetchingNextPage && <EntryItemSkeleton view={selection.view} count={4} />}
            {entries.length > 0 && <FooterMarkItem view={selection.view} entries={entries} />}
          </>
        )}
        </motion.div>
      </ScrollArea>
      )}

      <AnimatePresence>
        {selectMode && (
          <SelectionBar
            key="selection-bar"
            entries={entries}
            selectedIds={selectedIds}
            onSelectAll={() => setSelectedIds(new Set(entries.map((e) => e.id)))}
            onClear={() => setSelectedIds(new Set())}
            onExit={exitSelectMode}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

/* 照 Folo components/FooterMarkItem.tsx：列表尾端的「標記以上為已讀」+ 結尾分隔線 */
function FooterMarkItem({ view, entries }: { view: string; entries: EntrySummary[] }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  // 常駐 footer：是否可按由目前載入的未讀數推導（標完後又載入新未讀可再按）
  const hasUnread = entries.some((e) => !e.read)

  const markAbove = () => {
    markEntriesRead(queryClient, entries.filter((e) => !e.read).map((e) => e.id))
  }

  const whichText = t('words.which.above', { ns: 'common', defaultValue: '以上' })
  const label = !hasUnread
    ? t('mark_all_read_button.done')
    : t('mark_all_read_button.mark_as_read').replace('<which />', whichText)

  const button = (buttonClassName: string, iconClassName: string) => (
    <button
      type="button"
      disabled={!hasUnread}
      className={clsx(
        'flex items-center text-sm text-text-secondary transition-colors duration-200 hover:bg-item-hover hover:text-text disabled:opacity-60',
        buttonClassName,
      )}
      onClick={markAbove}
    >
      <span className={clsx('icon-[mingcute--check-circle-line]', iconClassName)} />
      <span className="duration-200">{label}</span>
    </button>
  )

  if (view === 'SocialMedia') {
    return (
      <div className="relative flex w-full flex-col items-center">
        {button('mx-auto mb-4 w-full justify-center py-4 pl-4 @[700px]:pl-6', 'mr-1 text-lg')}
        <div aria-hidden className="pointer-events-none h-px w-full max-w-full bg-border/70" />
      </div>
    )
  }
  if (view === 'Pictures') {
    return (
      <div className="relative mt-6 flex w-full flex-col">
        {button('w-full justify-center py-4', 'mr-1 text-base')}
        <div aria-hidden className="pointer-events-none h-px w-full bg-border/70" />
      </div>
    )
  }
  return (
    <div className={clsx('relative mx-auto flex w-full flex-col', readableContentMaxWidth)}>
      {button('w-full justify-start py-4 pl-3 pr-4', 'mr-3 w-7 text-base')}
      <div aria-hidden className="pointer-events-none mx-3 h-px bg-border/70" />
    </div>
  )
}

/* 桌面版列表 header（對應 Folo layouts/EntryListHeader.tsx） */
function EntryListHeader({ title, actions, view }: { title: string; actions: HeaderAction[]; view: string }) {
  return (
    <div className={clsx('flex w-full flex-col border-b border-border pr-2.5 pt-2', 'h-[calc(3.25rem+1px)]',
      view === 'SocialMedia' ? 'px-5' : 'pl-7')}>
      <div className="flex w-full justify-between">
        <div className="flex min-w-0 items-center break-all text-lg font-bold leading-tight">
          <span className="truncate">{title}</span>
        </div>
        <div className="relative z-[1] flex items-center gap-2 self-baseline text-text-secondary">
          {actions.map((a) => (
            <Tooltip key={a.key} label={a.title}>
              <button
                // 只有圖示，tooltip 的文字報讀器讀不到，名稱得另外掛上
                aria-label={a.title}
                onClick={a.onClick}
                onMouseLeave={a.onMouseLeave}
                className={clsx(
                  'flex size-8 items-center justify-center rounded-md hover:bg-item-hover hover:text-text',
                  a.active && 'bg-item-hover text-accent hover:text-accent',
                )}
              >
                {a.icon}
              </button>
            </Tooltip>
          ))}
        </div>
      </div>
    </div>
  )
}

type DisplayRow =
  | { type: 'date'; label: string; key: string }
  | { type: 'entry'; entry: EntrySummary; key: string }

function dateLabel(ts: number): string {
  const d = new Date(ts)
  const today = new Date()
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((startOfDay(today) - startOfDay(d)) / 86400000)
  if (diffDays === 0) return i18next.t('time.today', { ns: 'common' })
  if (diffDays === 1) return i18next.t('time.yesterday', { ns: 'common' })
  return d.toLocaleDateString(i18next.language, { month: 'long', day: 'numeric' })
}

/* 對應 list.tsx：@tanstack/react-virtual 動態高度虛擬列表 */
function EntryList({
  entries, view, scrollElement, selectedEntryId, onSelectEntry,
  hasNextPage, fetchNextPage, isFetchingNextPage, onScrolledPast, groupByDate, hoverMarkUnread,
}: {
  entries: EntrySummary[]
  view: string
  scrollElement: HTMLDivElement | null
  selectedEntryId: number | null
  onSelectEntry: (id: number) => void
  hasNextPage: boolean
  fetchNextPage: () => void
  isFetchingNextPage: boolean
  onScrolledPast?: (ids: number[]) => void
  groupByDate: boolean
  hoverMarkUnread: boolean
}) {
  const rows = useMemo<DisplayRow[]>(() => {
    if (!groupByDate) return entries.map((e) => ({ type: 'entry', entry: e, key: `e-${e.id}` }))
    const out: DisplayRow[] = []
    let lastLabel = ''
    for (const e of entries) {
      const label = dateLabel(e.publishedAt)
      if (label !== lastLabel) {
        out.push({ type: 'date', label, key: `d-${label}` })
        lastLabel = label
      }
      out.push({ type: 'entry', entry: e, key: `e-${e.id}` })
    }
    return out
  }, [entries, groupByDate])

  /* sticky 日期標題（對應 Folo list.tsx 的 rangeExtractor 技巧） */
  const stickyIndexes = useMemo(
    () => rows.map((r, i) => (r.type === 'date' ? i : -1)).filter((i) => i >= 0),
    [rows],
  )
  const activeStickyIndexRef = useRef(-1)

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    estimateSize: (i) => (rows[i]?.type === 'date' ? 36 : 112),
    overscan: 5,
    gap: view === 'SocialMedia' ? 10 : 0,
    rangeExtractor: useCallback((range: Range) => {
      activeStickyIndexRef.current =
        [...stickyIndexes].reverse().find((i) => range.startIndex >= i) ?? -1
      const next = new Set([
        ...(activeStickyIndexRef.current >= 0 ? [activeStickyIndexRef.current] : []),
        ...defaultRangeExtractor(range),
      ])
      return [...next].sort((a, b) => a - b)
    }, [stickyIndexes]),
  })

  const virtualItems = virtualizer.getVirtualItems()

  useEffect(() => {
    const last = virtualItems[virtualItems.length - 1]
    if (last && last.index >= rows.length - 5 && hasNextPage && !isFetchingNextPage) fetchNextPage()
  }, [virtualItems, rows.length, hasNextPage, isFetchingNextPage, fetchNextPage])

  /* 鍵盤切換文章時，把選中列帶進視野（見 scroll-into-view.ts） */
  const prevSelectedRef = useRef<number | null | undefined>(undefined)
  useEffect(() => {
    const prev = prevSelectedRef.current
    prevSelectedRef.current = selectedEntryId
    // 首次掛載不捲：那一刻要留給捲動位置記憶還原
    if (prev === undefined || prev === selectedEntryId || selectedEntryId == null || !scrollElement) return
    const index = rows.findIndex((r) => r.type === 'entry' && r.entry.id === selectedEntryId)
    const m = index >= 0 ? virtualizer.measurementsCache[index] : undefined
    if (!m) return
    // 日期分組時上緣要多留一個 sticky 日期標題的高度，否則會被壓住
    scrollRangeIntoView(scrollElement, m.start, m.end, groupByDate ? 44 : 8)
  }, [selectedEntryId, rows, virtualizer, scrollElement, groupByDate])

  /* 滾動即標已讀：捲出視野頂端的未讀項目 */
  useEffect(() => {
    if (!onScrolledPast) return
    const el = scrollElement
    if (!el) return
    const onScroll = () => {
      const ids: number[] = []
      for (const vi of virtualizer.getVirtualItems()) {
        const row = rows[vi.index]
        if (row?.type === 'entry' && !row.entry.read && vi.end < el.scrollTop) ids.push(row.entry.id)
      }
      onScrolledPast(ids)
    }
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [onScrolledPast, rows, virtualizer, scrollElement])

  const translatable = view === 'SocialMedia'
  const { settings: { toolbarMain } } = useSettings()
  // 社群貼文的 hover 列不放複製連結（收在 ⋯ 裡）；文章列表照閱讀面板的自訂工具列
  const hoverActionIds = useMemo(
    () => (translatable ? toolbarMain.filter((id) => id !== 'copyLink') : undefined),
    [translatable, toolbarMain],
  )
  // 列是 memo 的：傳進去的 callback 身分要穩定
  const selectEntry = useEventCallback(onSelectEntry)
  const scrolledPast = useEventCallback((ids: number[]) => onScrolledPast?.(ids))

  return (
    <div
      className="relative w-full select-none"
      // 對應 Folo list.tsx:80-84：攔下 ArrowUp/ArrowDown 的原生捲動，方向鍵交給自家 j/k 導航
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') e.preventDefault()
      }}
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualItems.map((vi) => {
        const row = rows[vi.index]
        if (!row) return null
        const isActiveSticky = row.type === 'date' && vi.index === activeStickyIndexRef.current
        return (
          <div
            key={row.key}
            data-index={vi.index}
            ref={virtualizer.measureElement}
            className={clsx(isActiveSticky ? 'sticky z-[2]' : 'absolute', 'left-0 top-0 w-full')}
            style={isActiveSticky ? undefined : { transform: `translateY(${vi.start}px)` }}
          >
            {row.type === 'date' ? (
              <div className={clsx(readableContentMaxWidth, 'bg-background pl-4 pr-3')}>
                <div className="flex h-9 items-end pb-1 text-xs font-semibold text-text-secondary">{row.label}</div>
              </div>
            ) : (
              <EntryRow
                entry={row.entry}
                view={view}
                isActive={row.entry.id === selectedEntryId}
                isFirstItem={vi.index === 0}
                onSelect={selectEntry}
                onScrolledPast={onScrolledPast ? scrolledPast : undefined}
                hoverMarkUnread={hoverMarkUnread}
                hoverActionIds={hoverActionIds}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

/* 一列文章。hover 狀態放在列自己裡面：原本放在整個列表上，滑鼠移進任何一列
 * 就讓所有可見列（含 SocialMediaItem 的整段內文）一起重繪 */
const EntryRow = memo(function EntryRow({
  entry, view, isActive, isFirstItem, onSelect, onScrolledPast, hoverMarkUnread, hoverActionIds,
}: {
  entry: EntrySummary
  view: string
  isActive: boolean
  isFirstItem: boolean
  onSelect: (id: number) => void
  onScrolledPast?: (ids: number[]) => void
  hoverMarkUnread: boolean
  hoverActionIds: string[] | undefined
}) {
  const queryClient = useQueryClient()
  const toggleState = useCallback((e: EntrySummary, state: { read?: boolean; starred?: boolean }) =>
    setEntryState(queryClient, e.id, state), [queryClient])
  const { buildEntryMenu } = useEntryActions()
  // 社群貼文的選單有「翻譯／取消翻譯」，開關變動時要重算標籤
  useEntryTranslationVersion()
  const translatable = view === 'SocialMedia'
  // 手機沒有 hover：不掛 hover 工具列（改長按開選單）、不做滑過標已讀、不做雙擊開原文。
  // iOS 在 mouseover 讓畫面內容變化時會把第一下點擊當成 hover 吃掉，工具列一出現點文章就要點兩次
  const isMobile = useMobile()
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (hoverTimer.current) clearTimeout(hoverTimer.current) }, [])
  // 照 Folo EntryItemWrapper 的 showAction：hover 到哪列才「掛載」那列的工具列
  // （不能常駐渲染再用 CSS 藏：幾十列隱形 backdrop-blur/Radix 元件會拖垮 GPU）
  const [hovered, setHovered] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <ContextMenu items={() => buildEntryMenu(entry, { translatable })}>
      <div
        data-entry-id={entry.id}
        data-active={isActive}
        onClick={() => onSelect(entry.id)}
        // 對應 Folo layouts/EntryItemWrapper.tsx:114-125：雙擊列項直接開原文
        onDoubleClick={(e) => {
          if (isMobile) return
          e.preventDefault()
          e.stopPropagation()
          if (entry.url) window.open(entry.url, '_blank', 'noopener,noreferrer')
        }}
        onMouseEnter={() => {
          if (isMobile) return
          setHovered(true)
          if (!hoverMarkUnread || entry.read || isManuallyUnread(entry.id)) return
          hoverTimer.current = setTimeout(() => {
            if (onScrolledPast) onScrolledPast([entry.id])
            else toggleState(entry, { read: true })
          }, 233)
        }}
        onMouseLeave={(e) => {
          if (hoverTimer.current) clearTimeout(hoverTimer.current)
          const { relatedTarget, currentTarget } = e
          if (relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return
          setHovered(false)
        }}
        className={clsx(
          readableContentMaxWidth, 'pl-4 pr-3',
          view === 'SocialMedia' && '@[700px]:pl-6 @[1024px]:pr-4',
          'group/wrapper relative rounded-md duration-200 hover:bg-item-hover data-[active=true]:bg-item-active',
        )}
      >
        {view === 'SocialMedia'
          ? <SocialMediaItem entry={entry} />
          : <ListItem entry={entry} />}
        {/* hover 動作列（對應 EntryItemWrapper 的浮動工具列，hover 才掛載）；
            AnimatePresence 讓進出有 opacity＋位移動畫 */}
        <AnimatePresence>
          {!isMobile && (hovered || menuOpen) && (
            <EntryHoverActions
              key="hover-actions"
              entry={entry}
              toggleState={toggleState}
              actionIds={hoverActionIds}
              moreItems={buildEntryMenu(entry, { translatable })}
              isFirstItem={isFirstItem}
              onMenuOpenChange={setMenuOpen}
              translatable={translatable}
            />
          )}
        </AnimatePresence>
      </div>
    </ContextMenu>
  )
})
