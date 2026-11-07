// 桌面版閱讀頁 header（對應 Folo AIEntryHeader，h-top-header = 3.25rem）：
// 左邊關閉＋麵包屑（feed 名，捲動後淡入文章標題），右邊依自訂工具列排的按鈕＋⋯ 選單
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSettings } from '@/atoms/settings'
import { CloseIcon } from '@/components/icons'
import { ActionButton } from '@/components/ui/button/action-button'
import { DropdownMenu, type MenuItem } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { CustomizeToolbarModal } from '@/modules/customize-toolbar/modal'
import { useReaderActions, type ReaderControls } from './reader-actions'

export function EntryHeader({ controls, isAtTop }: { controls: ReaderControls; isAtTop: boolean }) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const resolve = useReaderActions(controls)
  const [showCustomizeToolbar, setShowCustomizeToolbar] = useState(false)
  const { entry, onClose } = controls

  const moreItems: MenuItem[] = [
    ...settings.toolbarMore
      .map(resolve)
      .filter((a) => !!a)
      .map((a): MenuItem => ({ label: a.label, icon: a.icon, shortcut: a.shortcut, danger: a.danger, onClick: a.run })),
    { type: 'separator' },
    {
      label: t('customizeToolbar.title', { ns: 'settings', defaultValue: '自訂工具列' }),
      icon: 'icon-[mingcute--settings-7-line]',
      onClick: () => setShowCustomizeToolbar(true),
    },
  ]

  return (
    <nav className="relative z-10 flex h-[3.25rem] w-full shrink-0 items-center justify-between gap-3 bg-background px-4">
      {/* EntryHeaderBreadcrumb：預設顯示 feed 名，捲動後淡入文章標題 */}
      <div className="flex min-w-0 flex-1 items-center gap-1 truncate leading-tight text-text-secondary">
        <button
          onClick={onClose}
          title={t('lite.reader.close_esc')}
          className="inline-flex shrink-0 items-center rounded-full bg-transparent p-2 text-text-secondary hover:bg-fill hover:text-text"
        >
          <CloseIcon className="size-5" />
        </button>
        {/* 對應 Folo EntryHeaderBreadcrumb（精簡）：feed 段恆常顯示，文章標題段捲動後淡入（恆掛載） */}
        {entry && <>
        <span className="min-w-0 max-w-[40vw] shrink-0 truncate px-1.5 py-0.5 text-sm" title={entry.feedTitle}>
          {entry.feedTitle}
        </span>
        <span
          aria-hidden={isAtTop}
          className={cn('flex min-w-0 items-center gap-1 transition-opacity duration-200', isAtTop ? 'opacity-0' : 'opacity-100')}
        >
          <span className="icon-[mingcute--line-line] size-4 shrink-0 rotate-[-25deg] text-text-tertiary" />
          <span className="min-w-0 truncate px-1.5 py-0.5 text-sm text-text" title={entry.title}>
            {entry.title}
          </span>
        </span>
        </>}
      </div>
      {entry && <div className="relative flex shrink-0 items-center justify-end gap-2">
        {/* 工具欄按鈕依 settings.toolbarMain 排序（A1 自訂工具欄） */}
        {settings.toolbarMain.map((id) => {
          const a = resolve(id)
          if (!a) return null
          return <ActionButton key={id} tooltip={a.tooltip} shortcut={a.shortcut} icon={a.icon} onClick={a.run} />
        })}
        {/* ⋯ 更多選單（照 Folo MoreActions：toolbarMore 項目 + 分隔線 + 自訂工具欄） */}
        <DropdownMenu items={moreItems}>
          <button
            aria-label={t('customizeToolbar.more_actions.title', { ns: 'settings', defaultValue: '更多操作' })}
            className="flex size-8 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover hover:text-text"
          >
            <span className="icon-[mingcute--more-1-line] size-4" />
          </button>
        </DropdownMenu>
      </div>}
      {showCustomizeToolbar && <CustomizeToolbarModal onClose={() => setShowCustomizeToolbar(false)} />}
    </nav>
  )
}
