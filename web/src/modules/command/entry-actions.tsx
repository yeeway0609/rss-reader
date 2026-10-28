// 文章操作（對應 Folo modules/command/commands/entry.tsx + 截圖的右鍵選單）
// 動作 id 同時用於工具欄自訂（settings.toolbarMain / toolbarMore）
import { createContext, useCallback, useContext } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { api, type EntrySummary, type Feed } from '@/api'
import { nav } from '@/lib/nav'
import { markEntriesRead, setEntryState } from '@/lib/entry-state'
import { MenuItem } from '@/components/ui/context-menu'
import { confirmDialog } from '@/components/ui/modal/confirm'

export interface EntryActionsCtx {
  feeds: Feed[]
  /** 在 sidebar 就地重新命名 feed */
  renameFeed: (feed: Feed) => void
  openMoveFeed: (feed: Feed) => void
  openGallery: (entry: EntrySummary, index?: number) => void
}

export const EntryActionsContext = createContext<EntryActionsCtx>({
  feeds: [],
  renameFeed: () => {},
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

  const invalidate = useCallback(() => queryClient.invalidateQueries(), [queryClient])

  const markBatch = useCallback((ids: number[]) => {
    if (!ids.length) {
      toast.info('沒有可標記的未讀文章')
      return
    }
    markEntriesRead(queryClient, ids).then(() => {
      toast.success(`已將 ${ids.length} 篇標記為已讀`)
    })
  }, [queryClient])

  const copy = useCallback(async (text: string, which: string) => {
    // writeText 會因權限或頁面沒有焦點而失敗，要等結果才知道該報成功還是失敗
    try {
      await navigator.clipboard.writeText(text)
      toast.success(t('entry_actions.copied_notify', { which, defaultValue: `${which}已複製到剪貼簿` }))
    } catch {
      toast.error(`${which}複製失敗`)
    }
  }, [t])

  const findFeed = useCallback(
    (entry: EntrySummary) => ctx.feeds.find((f) => f.id === entry.feedId),
    [ctx.feeds],
  )

  const which = t('words.browser', { ns: 'common', defaultValue: '瀏覽器' })

  const actions: ActionDef[] = [
    {
      id: 'star',
      label: t('entry_actions.star'),
      icon: 'icon-[mingcute--star-line]',
      shortcut: 'S',
      run: (entry) => setEntryState(queryClient, entry.id, { starred: !entry.starred }),
    },
    {
      id: 'openInNewTab',
      label: t('entry_actions.open_in_new_tab', { defaultValue: '在新分頁中打開' }),
      icon: 'icon-[mingcute--external-link-line]',
      shortcut: 'B',
      available: (entry) => !!entry.url,
      run: (entry) => { if (entry.url) window.open(entry.url, '_blank') },
    },
    {
      id: 'openInBrowser',
      label: t('entry_actions.open_in_browser', { which }),
      icon: 'icon-[mingcute--world-2-line]',
      shortcut: 'V',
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
      run: (entry) => { if (entry.url) copy(entry.url, '連結') },
    },
    {
      id: 'copyTitle',
      label: t('entry_actions.copy_title'),
      icon: 'icon-[mingcute--copy-line]',
      run: (entry) => copy(entry.title, '標題'),
    },
    {
      id: 'copyEntryId',
      label: t('entry_actions.copy_entry_id', { defaultValue: '複製條目 ID' }),
      icon: 'icon-[mingcute--hashtag-line]',
      run: (entry) => copy(String(entry.id), '條目 ID'),
    },
    {
      // id 沿用 editFeed：已存進使用者的工具欄設定（settings.toolbarMore）
      id: 'editFeed',
      label: t('sidebar.feed_actions.rename_feed'),
      icon: 'icon-[mingcute--edit-line]',
      shortcut: 'E',
      run: (entry) => {
        const feed = findFeed(entry)
        if (feed) ctx.renameFeed(feed)
      },
    },
    {
      id: 'moveToCategory',
      label: t('sidebar.feed_column.context_menu.add_feeds_to_category', { defaultValue: '移動到資料夾' }),
      icon: 'icon-[mingcute--transfer-line]',
      run: (entry) => {
        const feed = findFeed(entry)
        if (feed) ctx.openMoveFeed(feed)
      },
    },
    {
      id: 'unfollow',
      label: t('sidebar.feed_actions.unfollow_feed'),
      icon: 'icon-[mingcute--unlink-line]',
      danger: true,
      run: async (entry) => {
        const feed = findFeed(entry)
        if (!feed) return
        if (await confirmDialog({
          title: t('sidebar.feed_actions.unfollow_feed'),
          description: `確定要取消跟隨「${feed.title}」？已抓取的文章會一併刪除。`,
          confirmText: t('sidebar.feed_actions.unfollow'),
          danger: true,
        })) {
          api.deleteFeed(feed.id).then(() => {
            invalidate()
            toast.success(`已取消跟隨「${feed.title}」`)
          })
        }
      },
    },
  ]

  const getAction = (id: string) => actions.find((a) => a.id === id)

  /* 照 Folo useFeedActions 的 add_feeds_to_category 子選單：
   * 該視圖現有分類（目前所屬的打勾，點擊切換加入/移出）＋ 分隔線 ＋ 新增分類（+ icon） */
  const buildMoveToCategorySubmenu = useCallback((feed: Feed): MenuItem => {
    const categories = [...new Set(ctx.feeds.filter((f) => f.group === feed.group && f.folder).map((f) => f.folder!))]
    const setCategory = (folder: string | null, msg: string) =>
      api.updateFeed(feed.id, { folder }).then(() => {
        invalidate()
        toast.success(msg)
      })
    return {
      label: t('sidebar.feed_column.context_menu.add_feeds_to_category', { defaultValue: '移動到資料夾' }),
      children: [
        ...categories.map((category): MenuItem => ({
          label: category,
          checked: feed.folder === category,
          onClick: () => feed.folder === category
            ? setCategory(null, `已從「${category}」移出`)
            : setCategory(category, `已移動到「${category}」`),
        })),
        ...(categories.length ? [{ type: 'separator' } as MenuItem] : []),
        {
          label: t('sidebar.feed_column.context_menu.create_category', { defaultValue: '新增資料夾' }),
          icon: 'icon-[mingcute--add-line]',
          onClick: () => ctx.openMoveFeed(feed),
        },
      ],
    }
  }, [ctx, invalidate, t])

  /** 截圖那個右鍵/更多選單的項目組合。
   * mediaCard：媒體牆卡片精簡版——不放 feed 層級操作、以上/以下標為已讀（牆面無線性順序），
   * 也不放影像圖庫（直接點卡片就是開燈箱） */
  const buildEntryMenu = (entry: EntrySummary, { mediaCard = false } = {}): MenuItem[] => {
    const item = (id: string): MenuItem | null => {
      const a = getAction(id)
      if (!a || (a.available && !a.available(entry))) return null
      return { label: a.label, shortcut: a.shortcut, danger: a.danger, onClick: () => a.run(entry) }
    }
    const sep: MenuItem = { type: 'separator' }
    const compact = (list: (MenuItem | null)[]) => list.filter(Boolean) as MenuItem[]
    const feed = mediaCard ? undefined : findFeed(entry)
    return compact([
      item('star'),
      item('openInNewTab'),
      item('markRead'),
      ...(mediaCard ? [] : [
        item('markAboveAsRead'),
        item('markBelowAsRead'),
        item('imageGallery'),
      ]),
      sep,
      ...(mediaCard ? [] : [
        item('editFeed'),
        item('unfollow'),
        feed ? buildMoveToCategorySubmenu(feed) : null,
        sep,
      ]),
      item('copyLink'),
      item('copyTitle'),
      item('copyEntryId'),
    ])
  }

  return { actions, getAction, buildEntryMenu, buildMoveToCategorySubmenu }
}
