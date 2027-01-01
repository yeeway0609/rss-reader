import { createContext, useCallback, useContext } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { api, type EntrySummary, type Feed } from '@/api'
import { nav } from '@/lib/nav'
import { markEntriesRead, removeFromEntriesCache, setEntryState } from '@/lib/entry-state'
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
  icon: string
  getIcon?: (entry: EntrySummary) => string
  shortcut?: string
  available?: (entry: EntrySummary) => boolean
  danger?: boolean
  run: (entry: EntrySummary) => void
}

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
      available: (entry) => entry.media.some((m) => m.type === 'photo'),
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
        if (entry.starred && !await confirmDialog({
          title: t('lite.read_later.remove_starred_title'),
          description: t('lite.read_later.remove_starred_description', { title: entry.title }),
          confirmText: t('lite.read_later.remove'),
          danger: true,
        })) return
        api.deleteReadLater(entry.id)
          .then(() => {
            if (nav.selectedId === entry.id) nav.closeEntry()
            removeFromEntriesCache(queryClient, entry.id)
            toast.success(t('lite.read_later.removed'))
          })
          .catch((err: Error) => toast.error(err.message))
      },
    },
  ]

  const getAction = (id: string) => actions.find((a) => a.id === id)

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
