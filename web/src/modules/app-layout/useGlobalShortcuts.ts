import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type { Feed, Selection } from '@/api'
import { views } from '@/constants/views'
import { nav } from '@/lib/nav'
import { setEntryState } from '@/lib/entry-state'
import type { useSettings } from '@/atoms/settings'

/* 全域鍵盤快捷鍵（j/k、m、s、e、1~3、⌘K…），由 App 掛在 window 上 */
export function useGlobalShortcuts({
  queryClient,
  set,
  unreadOnly,
  showDiscover,
  closeDiscover,
  closeEntry,
  selectionFeedId,
  setShowSearch,
  setShowShortcuts,
  feedsRef,
  renameFeedRef,
}: {
  queryClient: QueryClient
  set: ReturnType<typeof useSettings>['set']
  unreadOnly: boolean
  showDiscover: boolean
  closeDiscover: () => void
  closeEntry: () => void
  selectionFeedId: Selection['feedId']
  setShowSearch: Dispatch<SetStateAction<boolean>>
  setShowShortcuts: Dispatch<SetStateAction<boolean>>
  feedsRef: RefObject<Feed[] | undefined>
  renameFeedRef: RefObject<(feed: Feed) => void>
}) {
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
          set('unreadOnly', !unreadOnly)
          return
        case 'e': {
          // 重新命名目前文章所屬的 feed；沒開文章時用目前選中的 feed
          const entry = nav.entries.find((en) => en.id === nav.selectedId)
          const feedId = entry?.feedId ?? selectionFeedId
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
  }, [queryClient, set, unreadOnly, showDiscover, closeDiscover, closeEntry, selectionFeedId, setShowSearch, setShowShortcuts, feedsRef, renameFeedRef])
}
