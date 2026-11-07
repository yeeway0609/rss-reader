// 手機版文章列表 header：左邊可選的返回鈕、標題，右邊按鈕一字排開，最後一顆是設定。
// 跟桌面 header 的排版、尺寸、互動（沒有 tooltip）都不同，另外寫；按鈕定義由 EntryColumn 共用
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { SettingsIcon } from '@/components/icons'

export interface HeaderAction {
  key: string
  title: string
  icon: ReactNode
  onClick: () => void
  onMouseLeave?: () => void
  active?: boolean
}

/* 視圖的全部文章：左邊設定、右邊按鈕，不顯示標題（看底部列就知道在哪個視圖）。
 * 單一 feed／資料夾／收藏：左邊返回＋名稱（底部列看不出來是哪個 feed）；
 * 返回就是回設定頁的訂閱列表，所以這時不另外放設定鈕 */
export function MobileEntryListHeader({ title, actions, onBack, onOpenSettings }: {
  title: string
  actions: HeaderAction[]
  onBack?: () => void
  onOpenSettings?: () => void
}) {
  const { t } = useTranslation()
  // 「全部標為已讀」在手機上不放：手指一滑就可能誤觸兩下，整個視圖的未讀一次清掉救不回來
  const visible = actions.filter((a) => a.key !== 'markAll')
  const leading = onBack
    ? { label: t('words.back', { ns: 'common' }), icon: <span className="icon-[mingcute--left-line] size-6" />, onClick: onBack }
    : onOpenSettings
      ? { label: t('words.settings', { ns: 'common', defaultValue: '設定' }), icon: <SettingsIcon className="size-5" />, onClick: onOpenSettings }
      : null
  return (
    <div className="flex h-[calc(3.25rem+1px)] w-full shrink-0 items-center gap-1 border-b border-border px-1.5">
      {leading && (
        <button
          type="button"
          onClick={leading.onClick}
          aria-label={leading.label}
          className="center size-10 shrink-0 rounded-full text-text-secondary active:bg-item-hover"
        >
          {leading.icon}
        </button>
      )}
      <span className="min-w-0 flex-1 truncate text-lg font-bold leading-tight">{onBack ? title : null}</span>
      {/* 社群媒體最多 5 顆，36px 在 390px 寬放得下 */}
      <div className="flex shrink-0 items-center text-text-secondary">
        {visible.map((a) => (
          <button
            key={a.key}
            type="button"
            aria-label={a.title}
            onClick={a.onClick}
            className={clsx(
              'center size-9 rounded-md active:bg-item-hover',
              a.active && 'bg-item-hover text-accent',
            )}
          >
            {a.icon}
          </button>
        ))}
      </div>
    </div>
  )
}
