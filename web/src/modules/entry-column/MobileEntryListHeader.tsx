// 手機版文章列表 header：左邊漢堡選單、標題，右邊按鈕一字排開。
// 跟桌面 header 的排版、尺寸、互動（沒有 tooltip）都不同，另外寫；按鈕定義共用 useEntryHeaderActions
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

export interface HeaderAction {
  key: string
  title: string
  icon: ReactNode
  onClick: () => void
  onMouseLeave?: () => void
  active?: boolean
}

/* 左邊一律是漢堡選單（打開訂閱列表側欄）；沒有返回鈕，回視圖的全部文章點底部列。
 * title 只在單一 feed／資料夾／收藏時給（底部列看不出來是哪個 feed），視圖的全部文章是 null */
export function MobileEntryListHeader({ title, actions, onOpenMenu }: {
  title: string | null
  actions: HeaderAction[]
  onOpenMenu?: () => void
}) {
  const { t } = useTranslation()
  // 「全部標為已讀」在手機上不放：手指一滑就可能誤觸兩下，整個視圖的未讀一次清掉救不回來
  const visible = actions.filter((a) => a.key !== 'markAll')
  return (
    <div className="flex h-[calc(3.25rem+1px)] w-full shrink-0 items-center gap-1 border-b border-border px-1.5">
      {onOpenMenu && (
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={t('lite.sidebar.open_menu')}
          className="center size-10 shrink-0 rounded-full text-text-secondary active:bg-item-hover"
        >
          <span className="icon-[mingcute--menu-line] size-6" />
        </button>
      )}
      <span className="min-w-0 flex-1 truncate text-lg font-bold leading-tight">{title}</span>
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
