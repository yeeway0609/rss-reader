// 排序切換鈕（簡化版）：點擊在「未讀多到少 ↔ 名稱 A-Z」間切換，圖示交叉淡變
import { useTranslation } from 'react-i18next'
import { cn } from '../../lib/cn'
import { useSettings } from '../../atoms/settings'

export const SortButton = () => {
  const { settings, set } = useSettings()
  const by = settings.sidebarSort
  const { t } = useTranslation()

  return (
    <button
      type="button"
      onClick={() => set('sidebarSort', by === 'unread' ? 'alphabet' : 'unread')}
      className="center relative size-5 text-text-secondary hover:text-text"
      title={by === 'unread'
        ? t('sidebar.sort_by_unread', { defaultValue: '未讀多到少（點擊切換為名稱 A-Z）' })
        : t('sidebar.sort_by_alphabetical', { defaultValue: '名稱 A-Z（點擊切換為未讀多到少）' })}
    >
      <span className={cn('icon-[mingcute--az-sort-ascending-letters-line] absolute size-4 transition-opacity duration-200', by === 'unread' ? 'opacity-0' : 'opacity-100')} />
      <span className={cn('icon-[mingcute--numbers-90-sort-descending-line] absolute size-4 transition-opacity duration-200', by === 'unread' ? 'opacity-100' : 'opacity-0')} />
    </button>
  )
}
