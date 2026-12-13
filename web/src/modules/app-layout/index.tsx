// 對應 Folo MainDestopLayout + AIEnhancedTimelineLayout 的三欄組合
// 路由照 Folo：/timeline/:timelineId/:feedId?/:entryId? 與 /discover（見 lib/route.ts）
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type Selection } from '@/api'
import { getView, views, type ViewName } from '@/constants/views'
import { paramsToSelection, selectionToPath } from '@/hooks/biz/useRouteParams'
import { nav } from '@/lib/nav'
import { setEntryState } from '@/lib/entry-state'
import { useSettings } from '@/atoms/settings'
import { EntryColumn } from '@/modules/entry-column/EntryColumn'
import { EntryContent, EntryContentPlaceholder, EntryModal } from '@/modules/entry-content/EntryContent'
import { EntryActionsContext } from '@/modules/command/entry-actions'
import { DiscoverPage, MediaLightbox, MoveFeedModal, SearchCmdK, ShortcutsModal, SubscriptionColumn } from '@/lib/lazy'
import { ConfirmDialogHost } from '@/components/ui/modal/confirm'
import { Tooltip } from '@/components/ui/tooltip'
import { useTranslation } from 'react-i18next'
import { MotionConfig } from 'motion/react'
import { useMobile } from '@/hooks/useMobile'
import { useStableValue } from '@/hooks/useStableValue'
import { useEventCallback } from '@/hooks/useEventCallback'
import { MobileLayout } from './mobile'
import type { EntrySummary, Feed, SearchEntry } from '@/api'

/* Folo defaults.ts：entryColWidth 450；sidebar 固定寬度，不提供拖曳 */
const FEED_COL_WIDTH = 200
const ENTRY_COL_DEFAULT = 450
const loadWidth = (key: string, fallback: number) => Number(localStorage.getItem(key)) || fallback

const NO_FEEDS: Feed[] = []

export default function App() {
  const params = useParams<{ timelineId?: string; feedId?: string; entryId?: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [showSearch, setShowSearch] = useState(false)
  const [moveFeed, setMoveFeed] = useState<Feed | null>(null)
  // sidebar 就地改名中的 feed（sidebar 右鍵、文章選單、E 快捷鍵共用）
  const [renamingFeedId, setRenamingFeedId] = useState<number | null>(null)
  const [gallery, setGallery] = useState<{ entry: EntrySummary; index: number } | null>(null)
  const [entryColWidth, setEntryColWidth] = useState(() => loadWidth('folo-lite:entryColWidth', ENTRY_COL_DEFAULT))
  const queryClient = useQueryClient()
  const { settings, set } = useSettings()
  const isMobile = useMobile()

  const feedsQuery = useQuery({ queryKey: ['feeds'], queryFn: api.feeds, refetchInterval: 60_000 })

  /* 分頁標題未讀數（對應 Folo showDockBadge 的 web 版） */
  useEffect(() => {
    const unread = (feedsQuery.data ?? []).reduce((s, f) => s + f.unread, 0)
    document.title = unread > 0 ? `(${unread}) Folo Lite` : 'Folo Lite'
  }, [feedsQuery.data])

  /* URL → 狀態（對應 Folo useRouteParams） */
  const showDiscover = location.pathname === '/discover'
  // 內容沒變就沿用同一個物件：feeds 每分鐘重抓、讀一篇未讀數就變，selection 若跟著換新，
  // 列表的 query key 與新文章輪詢的 interval 會一直被重設（每 2 分鐘內讀一篇，輪詢就永遠跑不到）
  const selection = useStableValue(useMemo(
    () => paramsToSelection(params, feedsQuery.data ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [params.timelineId, params.feedId, feedsQuery.data],
  ))
  // 僅接受純數字段，避免 /timeline/.../abc 產生 NaN 去打 /api/entries/NaN
  const selectedEntryId = params.entryId && /^\d+$/.test(params.entryId) ? Number.parseInt(params.entryId, 10) : null

  const view = getView(selection.view)
  const wideMode = !!view.wideMode || !!view.gridMode

  /* 手機版：從列表點進文章時記一下，關閉時用上一頁回列表，瀏覽器／系統的返回手勢才對得上；
   * 閱讀頁裡切上下篇用 replace，不然一路累積的歷史紀錄要按好幾次返回才回得了列表 */
  const entryPushedRef = useRef(false)
  const selectEntry = useCallback((id: number) => {
    const path = selectionToPath(paramsToSelection(params, feedsQuery.data ?? []), id)
    if (isMobile && selectedEntryId != null) navigate(path, { replace: true })
    else {
      if (isMobile) entryPushedRef.current = true
      navigate(path)
    }
    // 就地更新列表快取的已讀狀態（不重抓、不跳動），側欄計數重新抓
    setEntryState(queryClient, id, { read: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, navigate, params.timelineId, params.feedId, feedsQuery.data, isMobile, selectedEntryId])

  const changeSelection = useEventCallback((sel: Selection) => {
    navigate(selectionToPath(sel))
  })
  const openDiscover = useEventCallback(() => navigate('/discover'))

  /* 搜尋結果跳轉：目標文章不一定在目前的視圖／訂閱源，改用它自己的 group + feedId 組路由 */
  const openSearchEntry = useCallback((entry: SearchEntry) => {
    setShowSearch(false)
    navigate(selectionToPath({ view: entry.group, feedId: entry.feedId }, entry.id))
    api.setState(entry.id, { read: true }).then(() => {
      queryClient.invalidateQueries({ queryKey: ['entries'] })
      queryClient.invalidateQueries({ queryKey: ['feeds'] })
    })
  }, [navigate, queryClient])

  const openSearchFeed = useCallback((feed: Feed) => {
    setShowSearch(false)
    navigate(selectionToPath({ view: feed.group, feedId: feed.id }))
  }, [navigate])

  /* 在 sidebar 就地改名：feed 不在目前視圖就先切過去（sidebar 只渲染目前視圖） */
  const renameFeed = useCallback((feed: Feed) => {
    if (feed.group !== selection.view) changeSelection({ view: feed.group })
    setRenamingFeedId(feed.id)
  }, [selection.view, changeSelection])
  const renameFeedRef = useRef(renameFeed)
  renameFeedRef.current = renameFeed
  const feedsRef = useRef(feedsQuery.data)
  feedsRef.current = feedsQuery.data

  const closeEntry = useCallback(() => {
    if (isMobile && entryPushedRef.current) {
      entryPushedRef.current = false
      navigate(-1)
      return
    }
    navigate(selectionToPath(selection), isMobile ? { replace: true } : undefined)
  }, [navigate, selection, isMobile])

  /* 手機版：用系統返回手勢離開閱讀頁時，上面的旗標也要跟著清掉 */
  useEffect(() => {
    if (selectedEntryId == null) entryPushedRef.current = false
  }, [selectedEntryId])

  /* 手機版沒有「發現」頁，直接開 /discover 的話導回時間軸 */
  useEffect(() => {
    if (isMobile && showDiscover) navigate('/timeline/articles/all', { replace: true })
  }, [isMobile, showDiscover, navigate])

  const closeDiscover = useCallback(() => {
    if (location.key !== 'default') navigate(-1)
    else navigate('/timeline/articles/all')
  }, [navigate, location.key])

  /* 鍵盤導航註冊 */
  nav.selectedId = selectedEntryId
  nav.selectEntry = selectEntry
  nav.setView = useCallback((v: ViewName) => changeSelection({ view: v }), [changeSelection])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // ⌘K／Ctrl+K 要在輸入框裡也能用，所以擺在下面的守衛之前（含搜尋面板本身，可再按一次關閉）
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setShowSearch((v) => !v)
        return
      }

      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      switch (e.key) {
        case 'Escape':
          // 有 modal/燈箱開著時交給 Radix 關閉，不要同時退出目前文章
          if (nav.overlayOpen) return
          if (showDiscover) closeDiscover()
          else closeEntry()
          return
        case '?':
          setShowShortcuts((v) => !v)
          return
        case 'b': {
          const entry = nav.entries.find((en) => en.id === nav.selectedId)
          if (entry?.url) window.open(entry.url, '_blank')
          return
        }
        case 'ArrowRight':
        case 'j': {
          if (nav.overlayOpen) return
          e.preventDefault()
          const idx = nav.entries.findIndex((en) => en.id === nav.selectedId)
          const next = nav.entries[idx + 1] ?? nav.entries[0]
          if (next) nav.selectEntry(next.id)
          return
        }
        case 'ArrowLeft':
        case 'k': {
          if (nav.overlayOpen) return
          e.preventDefault()
          const idx = nav.entries.findIndex((en) => en.id === nav.selectedId)
          const prev = idx > 0 ? nav.entries[idx - 1] : null
          if (prev) nav.selectEntry(prev.id)
          return
        }
        case 'ArrowDown':
        case 'ArrowUp': {
          if (nav.overlayOpen) return
          const delta = e.key === 'ArrowDown' ? 240 : -240
          const el = nav.readerEl ?? nav.listEl
          if (el) {
            e.preventDefault()
            el.scrollBy({ top: delta, behavior: 'smooth' })
          }
          return
        }
        case 'm': {
          const entry = nav.entries.find((en) => en.id === nav.selectedId)
          if (entry) {
            setEntryState(queryClient, entry.id, { read: !entry.read })
          }
          return
        }
        case 's': {
          const entry = nav.entries.find((en) => en.id === nav.selectedId)
          if (entry) {
            setEntryState(queryClient, entry.id, { starred: !entry.starred })
          }
          return
        }
        case 'v':
        case 'o': {
          const entry = nav.entries.find((en) => en.id === nav.selectedId)
          if (entry?.url) window.open(entry.url, '_blank')
          return
        }
        case 'u':
          set('unreadOnly', !settings.unreadOnly)
          return
        case 'e': {
          // 重新命名目前文章所屬的 feed；沒開文章時用目前選中的 feed
          const entry = nav.entries.find((en) => en.id === nav.selectedId)
          const feedId = entry?.feedId ?? selection.feedId
          const feed = feedsRef.current?.find((f) => f.id === feedId)
          if (feed) {
            e.preventDefault() // 不然 e 會被打進剛 focus 的改名輸入框
            renameFeedRef.current(feed)
          }
          return
        }
        case '1':
        case '2':
        case '3': {
          const v = views[Number(e.key) - 1]
          if (v) nav.setView(v.view)
          return
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [queryClient, set, settings.unreadOnly, showDiscover, closeDiscover, closeEntry, selection.feedId])

  const showRightColumn = !wideMode

  // 下面這些都會傳進 memo 的側欄／context：身分要穩定，不然每點一篇文章整片重繪
  const feeds = feedsQuery.data ?? NO_FEEDS
  const entryActionsValue = useMemo(() => ({
    feeds,
    openMoveFeed: setMoveFeed,
    openGallery: (entry: EntrySummary, index = 0) => setGallery({ entry, index }),
  }), [feeds])
  // 已有資料時背景重抓失敗就沿用舊資料，只有完全沒資料才算載入失敗
  const loadFailed = feedsQuery.isError && !feedsQuery.data
  const refetchFeeds = feedsQuery.refetch
  const feedsLoadError = useMemo(
    () => (loadFailed ? { isRetrying: feedsQuery.isFetching, onRetry: () => void refetchFeeds() } : undefined),
    [loadFailed, feedsQuery.isFetching, refetchFeeds],
  )

  return (
    <MotionConfig reducedMotion="user">
    <EntryActionsContext.Provider value={entryActionsValue}>
    <div className={'relative z-0 flex h-dvh overflow-hidden bg-background text-text' + (isMobile ? ' flex-col' : '')}>
      {isMobile ? (
        <MobileLayout
          feeds={feeds}
          isFeedsLoading={feedsQuery.isPending}
          selection={selection}
          onChangeSelection={changeSelection}
          selectedEntryId={selectedEntryId}
          onSelectEntry={selectEntry}
          onCloseEntry={closeEntry}
          wideMode={wideMode}
        />
      ) : (
      <>
      <SubscriptionColumn
        feeds={feeds}
        selection={selection}
        onSelect={changeSelection}
        onOpenDiscover={openDiscover}
        width={FEED_COL_WIDTH}
        renamingFeedId={renamingFeedId}
        onRenamingFeedIdChange={setRenamingFeedId}
        isFeedsLoading={feedsQuery.isPending}
        feedsLoadError={feedsLoadError}
      />

      <main className="flex min-w-0 flex-1 bg-background">
        {showDiscover ? (
          <DiscoverPage feeds={feeds} onClose={closeDiscover} />
        ) : (
        <div className="flex h-full min-w-0 flex-1">
          {/* 第二欄：entry list（非寬模式時固定 450px，第三欄常駐） */}
          <div
            className={
              showRightColumn
                ? 'relative flex h-full flex-none flex-col overflow-hidden'
                : 'relative flex h-full min-w-0 flex-1 flex-col overflow-hidden'
            }
            style={showRightColumn ? { flexBasis: entryColWidth, minWidth: 300 } : undefined}
          >
            <EntryColumn
              selection={selection}
              feeds={feeds}
              selectedEntryId={selectedEntryId}
              onSelectEntry={selectEntry}
            />
          </div>

          {/* 第三欄：entry content（非寬模式常駐；未選文章顯示 placeholder，同 Folo） */}
          {showRightColumn && (
            <>
              <Splitter
                onDrag={(dx, start) => setEntryColWidth(Math.min(Math.max(600, window.innerWidth / 2), Math.max(300, start + dx)))}
                getStart={() => entryColWidth}
                onEnd={() => localStorage.setItem('folo-lite:entryColWidth', String(entryColWidth))}
                onReset={() => {
                  setEntryColWidth(ENTRY_COL_DEFAULT)
                  localStorage.setItem('folo-lite:entryColWidth', String(ENTRY_COL_DEFAULT))
                }}
              />
              <div className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden border-l border-border bg-background">
                {selectedEntryId != null ? (
                  <EntryContent entryId={selectedEntryId} onClose={closeEntry} />
                ) : (
                  <EntryContentPlaceholder />
                )}
              </div>
            </>
          )}
        </div>
        )}
      </main>

      {/* 寬模式：覆蓋層閱讀器 */}
      {wideMode && selectedEntryId != null && (
        <EntryModal entryId={selectedEntryId} onClose={closeEntry} />
      )}
      </>
      )}

      {moveFeed && (
        <MoveFeedModal
          feed={moveFeed}
          feeds={feeds}
          onClose={() => setMoveFeed(null)}
        />
      )}
      {gallery && (
        <MediaLightbox
          media={gallery.entry.media}
          initialIndex={gallery.index}
          title={gallery.entry.title}
          entryUrl={gallery.entry.url}
          onClose={() => setGallery(null)}
        />
      )}
      {showSearch && (
        <SearchCmdK
          onClose={() => setShowSearch(false)}
          onSelectEntry={openSearchEntry}
          onSelectFeed={openSearchFeed}
        />
      )}
      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
      <ConfirmDialogHost />
    </div>
    </EntryActionsContext.Provider>
    </MotionConfig>
  )
}

/* 對應 Folo PanelSplitter：w-0 + 絕對定位 2px 把手
 * hover 顯示 Tooltip、雙擊還原預設寬、拖曳期間全域強制 ew-resize 游標 */
function Splitter({ onDrag, getStart, onEnd, onReset }: {
  onDrag: (dx: number, startWidth: number) => void
  getStart: () => number
  onEnd: () => void
  /** 雙擊還原預設寬度（對應 Folo PanelSplitter 的 onDoubleClick 用法） */
  onReset: () => void
}) {
  const { t } = useTranslation()
  const [dragging, setDragging] = useState(false)
  const state = useRef({ startX: 0, startWidth: 0 })
  // onEnd 走 ref：pointerdown 當下捕的 closure 抓的是拖拉前的寬度 state，
  // 直接呼叫會把「拖拉前」的寬度存進 localStorage
  const onEndRef = useRef(onEnd)
  onEndRef.current = onEnd

  // 拖曳期間對 document 注入全域 cursor style（照 Folo PanelSplitter），
  // 避免游標掃過其他元素時樣式亂跳
  useEffect(() => {
    if (!dragging) return
    const $css = document.createElement('style')
    $css.innerHTML = `
      * {
        cursor: ew-resize !important;
      }
    `
    document.head.append($css)
    return () => $css.remove()
  }, [dragging])

  const onPointerDown = (e: React.PointerEvent) => {
    state.current = { startX: e.clientX, startWidth: getStart() }
    setDragging(true)
    const onMove = (ev: PointerEvent) => onDrag(ev.clientX - state.current.startX, state.current.startWidth)
    const onUp = () => {
      setDragging(false)
      onEndRef.current()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  return (
    <div className="relative h-full w-0 shrink-0">
      <Tooltip label={t('lite.layout.splitter_hint')}>
        <div
          tabIndex={-1}
          onPointerDown={onPointerDown}
          onDoubleClick={onReset}
          className={
            'absolute inset-y-0 z-[3] w-[2px] -translate-x-1/2 cursor-ew-resize bg-transparent hover:bg-gray-400 dark:hover:bg-neutral-500' +
            (dragging ? ' !bg-accent' : '')
          }
        />
      </Tooltip>
    </div>
  )
}
