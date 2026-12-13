import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import type { Selection } from '@/api'
import { getView } from '@/constants/views'
import { useSettings } from '@/atoms/settings'
import { useMobile } from '@/hooks/useMobile'
import { CheckCircleIcon, CheckCircleFillIcon, RefreshIcon, RoundIcon, RoundOutlineIcon } from '@/components/icons'
import { IconSwap } from '@/components/ui/icon-swap'
import { FontZoomIcon } from '@/modules/customize-toolbar/font-zoom-icon'
import { PICTURE_COLUMNS_RANGE, pictureColumnsNow } from './PictureMasonry'
import type { HeaderAction } from './MobileEntryListHeader'

export function useEntryHeaderActions({
  selection, selectMode, setSelectMode, exitSelectMode,
  isRefreshing, onRefresh, markAllArmed, setMarkAllArmed, onMarkAllClick,
}: {
  selection: Selection
  selectMode: boolean
  setSelectMode: (on: boolean) => void
  exitSelectMode: () => void
  isRefreshing: boolean
  onRefresh: () => void
  markAllArmed: boolean
  setMarkAllArmed: (armed: boolean) => void
  onMarkAllClick: () => void
}): HeaderAction[] {
  const { t } = useTranslation()
  const isMobile = useMobile()
  const { settings, set } = useSettings()
  const view = getView(selection.view)
  const unreadOnly = settings.unreadOnly
  const oldestFirst = settings.oldestFirst[selection.view]

  /* header 的按鈕：定義共用，桌面（EntryListHeader）與手機（MobileEntryListHeader）各自排版 */
  return [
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
      icon: <RefreshIcon className={clsx('size-4', isRefreshing && 'animate-spin')} />,
      onClick: onRefresh,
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
}
