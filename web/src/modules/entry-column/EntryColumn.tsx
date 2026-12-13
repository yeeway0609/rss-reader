// 對應 Folo modules/entry-column/index.tsx + list.tsx + layouts/EntryListHeader.tsx
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import type { Feed, Selection } from '@/api'
import { getView } from '@/constants/views'
import { nav } from '@/lib/nav'
import { useSettings } from '@/atoms/settings'
import { FoloLogo } from '@/components/icons'
import { useMobile } from '@/hooks/useMobile'
import { Tooltip } from '@/components/ui/tooltip'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'motion/react'
import { SelectionBar } from './SelectionBar'
import { EntryItemSkeleton } from './EntryItemSkeleton'
import { PictureMasonry } from './PictureMasonry'
import { MobileEntryListHeader, type HeaderAction } from './MobileEntryListHeader'
import { EntryList } from './EntryList'
import { FooterMarkItem } from './FooterMarkItem'
import { useEntriesFeed } from './useEntriesFeed'
import { useEntryHeaderActions } from './useEntryHeaderActions'

/* 捲動位置記憶（對應 Folo list.tsx 的 scroll offset LRU 快取） */
const scrollMemory = new Map<string, number>()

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
  const { settings } = useSettings()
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

  const {
    entriesQuery, isOnline, entries, markAllArmed, setMarkAllArmed, onMarkAllClick, refreshMutation, markScrolledPast,
  } = useEntriesFeed({ selection, unreadOnly, oldestFirst })

  /* 這次掛載的列表是不是剛從骨架屏換過來（決定進場用 skeleton reveal 還是一般淡入） */
  const revealFromSkeletonRef = useRef(false)
  if (entriesQuery.isLoading) revealFromSkeletonRef.current = true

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
  useEffect(() => { setMarkAllArmed(false) }, [scrollKey, setMarkAllArmed])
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

  const headerActions = useEntryHeaderActions({
    selection,
    selectMode,
    setSelectMode,
    exitSelectMode,
    isRefreshing: refreshMutation.isPending,
    onRefresh: () => refreshMutation.mutate(),
    markAllArmed,
    setMarkAllArmed,
    onMarkAllClick,
  })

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
