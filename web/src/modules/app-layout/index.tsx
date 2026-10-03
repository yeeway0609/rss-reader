// 對應 Folo MainDestopLayout + AIEnhancedTimelineLayout 的三欄組合
// 路由照 Folo：/timeline/:timelineId/:feedId?/:entryId? 與 /discover（見 lib/route.ts）
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type Selection } from '@/api'
import { getView, views, type ViewName } from '@/constants/views'
import { paramsToSelection, selectionToPath } from '@/hooks/biz/useRouteParams'
import { nav } from '@/lib/nav'
import { useSettings } from '@/atoms/settings'
import { SubscriptionColumn } from '@/modules/subscription-column/SubscriptionColumn'
import { EntryColumn } from '@/modules/entry-column/EntryColumn'
import { EntryContent, EntryContentPlaceholder, EntryModal } from '@/modules/entry-content/EntryContent'
import { DiscoverPage } from '@/modules/discover/DiscoverPage'
import { EntryActionsContext } from '@/modules/command/entry-actions'
import { MoveFeedModal } from '@/modules/subscription-column/feed-management'
import { MediaLightbox } from '@/components/ui/media/MediaLightbox'
import { ShortcutsModal } from '@/modules/shortcuts/ShortcutsModal'
import { SearchCmdK } from '@/modules/command/SearchCmdK'
import { ConfirmDialogHost } from '@/components/ui/modal/confirm'
import { Tooltip } from '@/components/ui/tooltip'
import { MotionConfig } from 'motion/react'
import type { EntrySummary, Feed, SearchEntry } from '@/api'

/* Folo defaults.ts：feedColWidth 256（256–300）、entryColWidth 450 */
const FEED_COL_DEFAULT = 256
const ENTRY_COL_DEFAULT = 450
const loadWidth = (key: string, fallback: number) => Number(localStorage.getItem(key)) || fallback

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
  const [feedColWidth, setFeedColWidth] = useState(() => loadWidth('folo-lite:feedColWidth', FEED_COL_DEFAULT))
  const [entryColWidth, setEntryColWidth] = useState(() => loadWidth('folo-lite:entryColWidth', ENTRY_COL_DEFAULT))
  const queryClient = useQueryClient()
  const { settings, set } = useSettings()

  const feedsQuery = useQuery({ queryKey: ['feeds'], queryFn: api.feeds, refetchInterval: 60_000 })

  /* 分頁標題未讀數（對應 Folo showDockBadge 的 web 版） */
  useEffect(() => {
    if (!settings.showUnreadInTitle) {
      document.title = 'Folo Lite'
      return
    }
    const unread = (feedsQuery.data ?? []).reduce((s, f) => s + f.unread, 0)
    document.title = unread > 0 ? `(${unread}) Folo Lite` : 'Folo Lite'
  }, [feedsQuery.data, settings.showUnreadInTitle])

  /* URL → 狀態（對應 Folo useRouteParams） */
  const showDiscover = location.pathname === '/discover'
  const selection = useMemo(
    () => paramsToSelection(params, feedsQuery.data ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [params.timelineId, params.feedId, feedsQuery.data],
  )
  // 僅接受純數字段，避免 /timeline/.../abc 產生 NaN 去打 /api/entries/NaN
  const selectedEntryId = params.entryId && /^\d+$/.test(params.entryId) ? Number.parseInt(params.entryId, 10) : null

  const view = getView(selection.view)
  const wideMode = !!view.wideMode || !!view.gridMode

  const selectEntry = useCallback((id: number) => {
    navigate(selectionToPath(paramsToSelection(params, feedsQuery.data ?? []), id))
    api.setState(id, { read: true }).then(() => {
      // 就地更新列表快取的已讀狀態（不重抓、不跳動），側欄計數重新抓
      queryClient.setQueriesData<{ pages: EntrySummary[][]; pageParams: unknown[] }>(
        { queryKey: ['entries'] },
        (data) => data && {
          ...data,
          pages: data.pages.map((page) => page.map((e) => (e.id === id ? { ...e, read: 1 as const } : e))),
        },
      )
      queryClient.invalidateQueries({ queryKey: ['feeds'] })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, navigate, params.timelineId, params.feedId, feedsQuery.data])

  const changeSelection = useCallback((sel: Selection) => {
    navigate(selectionToPath(sel))
  }, [navigate])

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
    navigate(selectionToPath(selection))
  }, [navigate, selection])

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
            api.setState(entry.id, { read: !entry.read }).then(() => queryClient.invalidateQueries())
          }
          return
        }
        case 's': {
          const entry = nav.entries.find((en) => en.id === nav.selectedId)
          if (entry) {
            api.setState(entry.id, { starred: !entry.starred }).then(() => queryClient.invalidateQueries())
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

  return (
    <MotionConfig reducedMotion={settings.reduceMotion ? 'always' : 'never'}>
    <EntryActionsContext.Provider
      value={{
        feeds: feedsQuery.data ?? [],
        renameFeed,
        openMoveFeed: setMoveFeed,
        openGallery: (entry, index = 0) => setGallery({ entry, index }),
      }}
    >
    <div className="relative z-0 flex h-screen overflow-hidden bg-background text-text">
      <SubscriptionColumn
        feeds={feedsQuery.data ?? []}
        selection={selection}
        onSelect={changeSelection}
        onOpenDiscover={() => navigate('/discover')}
        width={feedColWidth}
        renamingFeedId={renamingFeedId}
        onRenamingFeedIdChange={setRenamingFeedId}
      />
      <Splitter
        onDrag={(dx, start) => setFeedColWidth(Math.min(300, Math.max(220, start + dx)))}
        getStart={() => feedColWidth}
        onEnd={() => localStorage.setItem('folo-lite:feedColWidth', String(feedColWidth))}
        onReset={() => {
          setFeedColWidth(FEED_COL_DEFAULT)
          localStorage.setItem('folo-lite:feedColWidth', String(FEED_COL_DEFAULT))
        }}
      />

      <main className="flex min-w-0 flex-1 bg-background">
        {showDiscover ? (
          <DiscoverPage feeds={feedsQuery.data ?? []} onClose={closeDiscover} />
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
              feeds={feedsQuery.data ?? []}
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

      {moveFeed && (
        <MoveFeedModal
          feed={moveFeed}
          feeds={feedsQuery.data ?? []}
          onClose={() => setMoveFeed(null)}
        />
      )}
      {gallery && (
        <MediaLightbox
          media={gallery.entry.media}
          index={gallery.index}
          title={gallery.entry.title}
          entryUrl={gallery.entry.url}
          onIndexChange={(index) => setGallery({ ...gallery, index })}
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
      <Tooltip label="拖曳調整寬度・雙擊還原預設">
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
