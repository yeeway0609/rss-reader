// 文章操作（對應 Folo modules/command/commands/entry.tsx + 截圖的右鍵選單）
// 動作 id 同時用於工具欄自訂（settings.toolbarMain / toolbarMore）
import { createContext, useCallback, useContext } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { api, type EntrySummary, type Feed } from '@/api'
import { nav } from '@/lib/nav'
import { markEntriesRead, setEntryState } from '@/lib/entry-state'
import { updateFeeds } from '@/lib/feed-mutations'
import { MenuItem } from '@/components/ui/context-menu'
import { isEntryTranslationOn, toggleEntryTranslation } from '@/lib/translation'
import { confirmDialog } from '@/components/ui/modal/confirm'

export interface EntryActionsCtx {
  feeds: Feed[]
  openMoveFeed: (feed: Feed) => void
  openGallery: (entry: EntrySummary, index?: number) => void
}

export const EntryActionsContext = createContext<EntryActionsCtx>({
  feeds: [],
  openMoveFeed: () => {},
  openGallery: () => {},
})

export interface ActionDef {
  id: string
  label: string
  icon: string // iconify class
  /** icon 依 entry 狀態切換時提供（優先於 icon；對應 Folo commands/entry.tsx 的 icon(props) 寫法） */
  getIcon?: (entry: EntrySummary) => string
  shortcut?: string
  available?: (entry: EntrySummary) => boolean
  danger?: boolean
  run: (entry: EntrySummary) => void
}

/** 全部可用動作（工具欄與選單共用）。readability 是閱讀面板的本地狀態，由 EntryContent 另行處理 */
export function useEntryActions() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const ctx = useContext(EntryActionsContext)

  const markBatch = useCallback((ids: number[]) => {
    if (!ids.length) {
      toast.info(t('lite.entry.nothing_to_mark'))
      return
    }
    markEntriesRead(queryClient, ids).then(() => {
      toast.success(t('lite.entry.marked_read', { count: ids.length }))
    })
  }, [queryClient, t])

  const copy = useCallback(async (text: string, which: string) => {
    // writeText 會因權限或頁面沒有焦點而失敗，要等結果才知道該報成功還是失敗
    try {
      await navigator.clipboard.writeText(text)
      toast.success(t('entry_actions.copied_notify', { which, defaultValue: `${which}已複製到剪貼簿` }))
    } catch {
      toast.error(t('lite.entry.copy_failed', { which }))
    }
  }, [t])

  const isReadLater = (entry: EntrySummary) => ctx.feeds.find((f) => f.id === entry.feedId)?.kind === 'read_later'

  const actions: ActionDef[] = [
    {
      id: 'star',
      label: t('entry_actions.star'),
      icon: 'icon-[mingcute--star-line]',
      shortcut: 'S',
      run: (entry) => setEntryState(queryClient, entry.id, { starred: !entry.starred }),
    },
    {
      // Folo 桌面版另有 openInBrowser（丟給外部瀏覽器）；web 上兩者相同，只留這個
      id: 'openInNewTab',
      label: t('entry_actions.open_in_new_tab'),
      icon: 'icon-[mingcute--external-link-line]',
      shortcut: 'B',
      available: (entry) => !!entry.url,
      run: (entry) => { if (entry.url) window.open(entry.url, '_blank') },
    },
    {
      id: 'markRead',
      label: t('entry_actions.mark_as_read'),
      icon: 'icon-[mingcute--round-line]',
      // 對應 Folo commands/entry.tsx:290-296 的 isActive 切換：已讀空心、未讀實心
      getIcon: (entry) => (entry.read ? 'icon-[mingcute--round-line]' : 'icon-[mingcute--round-fill]'),
      shortcut: 'M',
      run: (entry) => setEntryState(queryClient, entry.id, { read: !entry.read }),
    },
    {
      id: 'markUnread',
      label: t('entry_actions.mark_as_unread'),
      icon: 'icon-[mingcute--round-line]',
      run: (entry) => setEntryState(queryClient, entry.id, { read: false }),
    },
    {
      id: 'markAboveAsRead',
      label: t('entry_actions.mark_above_as_read'),
      icon: 'icon-[mingcute--align-arrow-up-line]',
      run: (entry) => {
        const idx = nav.entries.findIndex((e) => e.id === entry.id)
        if (idx > 0) markBatch(nav.entries.slice(0, idx).filter((e) => !e.read).map((e) => e.id))
      },
    },
    {
      id: 'markBelowAsRead',
      label: t('entry_actions.mark_below_as_read'),
      icon: 'icon-[mingcute--align-arrow-down-line]',
      run: (entry) => {
        const idx = nav.entries.findIndex((e) => e.id === entry.id)
        if (idx >= 0) markBatch(nav.entries.slice(idx + 1).filter((e) => !e.read).map((e) => e.id))
      },
    },
    {
      id: 'imageGallery',
      label: t('entry_actions.image_gallery'),
      icon: 'icon-[mingcute--pic-line]',
      available: (entry) => entry.media.length > 0,
      run: (entry) => ctx.openGallery(entry, 0),
    },
    {
      id: 'copyLink',
      label: t('entry_actions.copy_link'),
      icon: 'icon-[mingcute--link-line]',
      available: (entry) => !!entry.url,
      run: (entry) => { if (entry.url) copy(entry.url, t('words.link')) },
    },
    {
      id: 'removeReadLater',
      label: t('lite.read_later.remove'),
      icon: 'icon-[mingcute--delete-2-line]',
      danger: true,
      available: isReadLater,
      run: async (entry) => {
        // 稍後閱讀的文章刪了沒有來源可以重抓，已收藏的話會一起從收藏消失，先問一聲
        if (entry.starred && !await confirmDialog({
          title: t('lite.read_later.remove_starred_title'),
          description: t('lite.read_later.remove_starred_description', { title: entry.title }),
          confirmText: t('lite.read_later.remove'),
          danger: true,
        })) return
        // 正在看的這篇被移除，就像刪信一樣跳到下一篇（沒有下一篇就上一篇）
        const idx = nav.entries.findIndex((e) => e.id === entry.id)
        const next = nav.selectedId === entry.id ? (nav.entries[idx + 1] ?? nav.entries[idx - 1]) : undefined
        api.deleteReadLater(entry.id)
          .then(() => {
            if (next) nav.selectEntry(next.id)
            queryClient.invalidateQueries({ queryKey: ['entries'] })
            queryClient.invalidateQueries({ queryKey: ['feeds'] })
            toast.success(t('lite.read_later.removed'))
          })
          .catch((err: Error) => toast.error(err.message))
      },
    },
  ]

  const getAction = (id: string) => actions.find((a) => a.id === id)

  /* 照 Folo useFeedActions 的 add_feeds_to_category 子選單：
   * 該視圖現有分類（目前所屬的打勾，點擊切換加入/移出）＋ 分隔線 ＋ 新增分類（+ icon） */
  const buildMoveToCategorySubmenu = useCallback((feed: Feed): MenuItem => {
    const categories = [...new Set(ctx.feeds.filter((f) => f.group === feed.group && f.folder).map((f) => f.folder!))]
    const setCategory = (folder: string | null, msg: string) =>
      updateFeeds(queryClient, [feed.id], { folder })
        .then(() => toast.success(msg))
        .catch((err: Error) => toast.error(t('lite.sidebar.update_failed', { error: err.message })))
    return {
      label: t('sidebar.feed_column.context_menu.add_feeds_to_category', { defaultValue: '移動到資料夾' }),
      icon: 'icon-[mingcute--folder-line]',
      children: [
        ...categories.map((category): MenuItem => ({
          label: category,
          icon: 'icon-[mingcute--folder-line]',
          checked: feed.folder === category,
          onClick: () => feed.folder === category
            ? setCategory(null, t('lite.entry.removed_from_folder', { folder: category }))
            : setCategory(category, t('lite.entry.moved_to_folder', { folder: category })),
        })),
        ...(categories.length ? [{ type: 'separator' } as MenuItem] : []),
        {
          label: t('sidebar.feed_column.context_menu.create_category', { defaultValue: '新增資料夾' }),
          icon: 'icon-[mingcute--add-line]',
          onClick: () => ctx.openMoveFeed(feed),
        },
      ],
    }
  }, [ctx, queryClient, t])

  /** 右鍵／長按／⋯ 更多選單的項目組合。feed 層級操作（改名、移動、取消跟隨）只放 sidebar。
   * 分四組，組間加分隔線：看內容（翻譯、影像圖庫）→ 這篇的狀態（收藏、已讀）→ 連結 → 批次標已讀。
   * mediaCard：媒體牆卡片精簡版——不放以上/以下標為已讀（牆面無線性順序），
   * 也不放影像圖庫（直接點卡片就是開燈箱）。
   * translatable：社群貼文在列表裡直接翻，選單放翻譯開關（手機沒有 hover 列，只能從這裡翻） */
  const buildEntryMenu = (entry: EntrySummary, { mediaCard = false, translatable = false } = {}): MenuItem[] => {
    const item = (id: string): MenuItem | null => {
      const a = getAction(id)
      if (!a || (a.available && !a.available(entry))) return null
      return { label: a.label, icon: a.getIcon?.(entry) ?? a.icon, shortcut: a.shortcut, danger: a.danger, onClick: () => a.run(entry) }
    }
    const translateOn = isEntryTranslationOn(entry.id)
    const translate: MenuItem | null = translatable ? {
      label: translateOn ? t('lite.reader.translate_off') : t('lite.reader.translate'),
      icon: translateOn ? 'icon-[mingcute--translate-2-fill]' : 'icon-[mingcute--translate-2-line]',
      onClick: () => toggleEntryTranslation(entry.id),
    } : null
    const groups: (MenuItem | null)[][] = [
      [translate, mediaCard ? null : item('imageGallery')],
      [item('star'), item('markRead')],
      [item('openInNewTab'), item('copyLink')],
      [item('removeReadLater')],
      mediaCard ? [] : [item('markAboveAsRead'), item('markBelowAsRead')],
    ]
    return groups
      .map((g) => g.filter(Boolean) as MenuItem[])
      .filter((g) => g.length)
      .flatMap((g, i) => (i ? [{ type: 'separator' } as MenuItem, ...g] : g))
  }

  return { actions, getAction, buildEntryMenu, buildMoveToCategorySubmenu }
}
