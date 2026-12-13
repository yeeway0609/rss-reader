import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { api, type Feed } from '@/api'
import { views, type ViewName } from '@/constants/views'
import type { MenuItem } from '@/components/ui/context-menu'
import { confirmDialog } from '@/components/ui/modal/confirm'
import { useEntryActions } from '@/modules/command/entry-actions'
import { invalidateFeedData } from '@/lib/entry-state'
import { setFeedFlag, updateFeeds } from '@/lib/feed-mutations'

/* 側欄 feed／資料夾的右鍵選單，以及拖放與選單共用的批次搬移 */
export function useFeedMenus({ selectionView, onRenamingFeedIdChange, setRenamingFolder }: {
  selectionView: ViewName
  onRenamingFeedIdChange: (id: number | null) => void
  setRenamingFolder: (name: string | null) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { buildMoveToCategorySubmenu } = useEntryActions()

  const copyText = (text: string, what: string) => {
    navigator.clipboard.writeText(text)
    toast.success(t('entry_actions.copied_notify', { which: what }))
  }

  /* 批次搬移（拖放共用）：逐一呼叫既有的 updateFeed，完成後 invalidate＋toast */
  const moveFeedsBatch = useCallback(async (ids: number[], data: { folder?: string | null; group?: ViewName }, done: string) => {
    try {
      await updateFeeds(queryClient, ids, data)
      toast.success(done)
    } catch (err) {
      toast.error(t('lite.sidebar.batch_partial_failed', { error: String((err as Error).message ?? err) }))
    }
  }, [queryClient, t])

  /* 照 Folo useFeedActions 的 feed 選單（選項/順序/樣式一致；列表功能為雲端限定故略過）：
   * 全部標記為已讀 ／ --- ／ 重新命名 (E)、取消跟隨 (⌘⌫) ／ --- ／ 移動到資料夾 ▸ ／ --- ／
   * 在新分頁開啟 Feed、在新分頁開啟網站、複製 Feed ID (⌘⇧C) */
  const buildFeedMenu = (feed: Feed): MenuItem[] => {
    const whichTab = t('words.newTab', { ns: 'common' })
    return [
      { label: t('sidebar.feed_actions.mark_all_as_read'), icon: 'icon-[mingcute--check-circle-line]', onClick: () => api.markAllRead({ view: feed.group, feedId: feed.id }).then(() => invalidateFeedData(queryClient)) },
      { type: 'separator' },
      // lite 的 feed 只能改標題，「編輯」改成「重新命名」並比照資料夾就地編輯
      { label: t('sidebar.feed_actions.rename'), icon: 'icon-[mingcute--edit-line]', shortcut: 'E', onClick: () => onRenamingFeedIdChange(feed.id) },
      {
        label: t('sidebar.feed_actions.unfollow'),
        icon: 'icon-[mingcute--delete-2-line]',
        shortcut: '⌘⌫',
        onClick: async () => {
          if (await confirmDialog({
            title: t('sidebar.feed_actions.unfollow_feed'),
            description: t('lite.sidebar.unfollow_confirm', { title: feed.title }),
            confirmText: t('sidebar.feed_actions.unfollow'),
            danger: true,
          })) {
            api.deleteFeed(feed.id).then(() => {
              invalidateFeedData(queryClient)
              toast.success(t('lite.sidebar.unfollowed', { title: feed.title }))
            })
          }
        },
      },
      { type: 'separator' },
      buildMoveToCategorySubmenu(feed),
      {
        label: feed.autoReadability ? t('lite.sidebar.auto_readability_off') : t('lite.sidebar.auto_readability_on'),
        icon: feed.autoReadability ? 'icon-[mingcute--document-fill]' : 'icon-[mingcute--document-line]',
        onClick: () => {
          const next = !feed.autoReadability
          setFeedFlag(queryClient, feed.id, 'autoReadability', next)
            .then(() => toast.success(t(next ? 'lite.sidebar.auto_readability_enabled' : 'lite.sidebar.auto_readability_disabled', { title: feed.title })))
            .catch((err: Error) => toast.error(t('lite.sidebar.update_failed', { error: err.message })))
        },
      },
      {
        label: feed.autoTranslate ? t('lite.sidebar.auto_translate_off') : t('lite.sidebar.auto_translate_on'),
        icon: feed.autoTranslate ? 'icon-[mingcute--translate-2-fill]' : 'icon-[mingcute--translate-2-line]',
        onClick: () => {
          const next = !feed.autoTranslate
          setFeedFlag(queryClient, feed.id, 'autoTranslate', next)
            .then(() => toast.success(t(next ? 'lite.sidebar.auto_translate_enabled' : 'lite.sidebar.auto_translate_disabled', { title: feed.title })))
            .catch((err: Error) => toast.error(t('lite.sidebar.update_failed', { error: err.message })))
        },
      },
      { type: 'separator' },
      { label: t('sidebar.feed_actions.open_feed_in_browser', { which: whichTab }), icon: 'icon-[mingcute--rss-line]', onClick: () => window.open(feed.url, '_blank') },
      { label: t('sidebar.feed_actions.open_site_in_browser', { which: whichTab }), icon: 'icon-[mingcute--external-link-line]', onClick: () => { if (feed.htmlUrl) window.open(feed.htmlUrl, '_blank') } },
      { label: t('sidebar.feed_actions.copy_feed_id'), icon: 'icon-[mingcute--copy-line]', shortcut: '⌘⇧C', onClick: () => copyText(String(feed.id), 'Feed ID') },
    ]
  }

  /* 資料夾選單（照 Folo FeedCategory 的 context menu：標已讀/改名/更改視圖/取消分組/全部退訂） */
  const buildFolderMenu = (folderName: string, folderFeeds: Feed[]): MenuItem[] => {
    const isAutoGroup = !folderFeeds.some((f) => f.folder === folderName)
    const batch = async (fn: (f: Feed) => Promise<unknown>, done: string) => {
      try {
        await Promise.all(folderFeeds.map(fn))
        toast.success(done)
      } catch (err) {
        toast.error(t('lite.sidebar.batch_partial_failed', { error: String((err as Error).message ?? err) }))
      } finally {
        invalidateFeedData(queryClient) // 部分成功也要刷新，讓 UI 反映實際狀態
      }
    }
    return [
      {
        label: t('sidebar.feed_actions.mark_all_as_read'),
        icon: 'icon-[mingcute--check-circle-line]',
        onClick: () => api.markAllRead({ view: folderFeeds[0]?.group ?? selectionView, feedIds: folderFeeds.map((f) => f.id) })
          .then(() => invalidateFeedData(queryClient)),
      },
      ...(!isAutoGroup ? [{
        label: t('sidebar.feed_column.context_menu.rename_category', { defaultValue: '重新命名資料夾' }),
        icon: 'icon-[mingcute--edit-line]',
        // 就地編輯（照 Folo FeedCategory.tsx 的 setIsCategoryEditing），不再開 modal
        onClick: () => setRenamingFolder(folderName),
      } as MenuItem] : []),
      {
        label: t('sidebar.feed_column.context_menu.change_to_other_view', { defaultValue: '更改視圖' }),
        icon: 'icon-[mingcute--switch-line]',
        children: views.map((v) => ({
          label: t(v.i18nKey, { ns: 'common', defaultValue: v.label }),
          icon: v.icon,
          onClick: () => moveFeedsBatch(folderFeeds.map((f) => f.id), { group: v.view }, t('lite.sidebar.moved_to_view', { count: folderFeeds.length, view: t(v.i18nKey, { ns: 'common', defaultValue: v.label }) })),
        })),
      },
      ...(!isAutoGroup ? [{
        label: t('sidebar.category_remove_dialog.title'),
        icon: 'icon-[mingcute--folder-minus-line]',
        onClick: async () => {
          if (await confirmDialog({
            title: t('sidebar.category_remove_dialog.title'),
            description: t('sidebar.category_remove_dialog.description'),
            confirmText: t('sidebar.category_remove_dialog.continue'),
            cancelText: t('sidebar.category_remove_dialog.cancel'),
          })) {
            moveFeedsBatch(folderFeeds.map((f) => f.id), { folder: null }, t('sidebar.category_remove_dialog.success'))
          }
        },
      } as MenuItem] : []),
      { type: 'separator' },
      {
        label: t('sidebar.category_unsubscribe_dialog.confirm', { count: folderFeeds.length, defaultValue: `取消訂閱 ${folderFeeds.length} 個 Feed` }),
        icon: 'icon-[mingcute--delete-2-line]',
        danger: true,
        onClick: async () => {
          if (await confirmDialog({
            title: t('sidebar.category_unsubscribe_dialog.title', { defaultValue: '取消訂閱資料夾' }),
            description: t('sidebar.category_unsubscribe_dialog.description', { category: folderName, count: folderFeeds.length, defaultValue: `此操作將取消訂閱「${folderName}」中的 ${folderFeeds.length} 個 Feed，且無法復原。` }),
            confirmText: t('sidebar.category_unsubscribe_dialog.confirm', { count: folderFeeds.length, defaultValue: `取消訂閱 ${folderFeeds.length} 個 Feed` }),
            cancelText: t('sidebar.category_unsubscribe_dialog.cancel'),
            danger: true,
          })) {
            batch((f) => api.deleteFeed(f.id), t('lite.sidebar.unfollowed_count', { count: folderFeeds.length }))
          }
        },
      },
    ]
  }

  return { moveFeedsBatch, buildFeedMenu, buildFolderMenu }
}
