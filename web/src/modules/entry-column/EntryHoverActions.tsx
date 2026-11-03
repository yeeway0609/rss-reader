// 對應 Folo EntryItemWrapper 的浮動 ActionBar：hover 出現的迷你工具列
// （收藏 / 已讀 / 原網站 / ⋯ 更多操作）。列表與圖片瀑布牆共用。
// 按鈕組成依 settings.toolbarMain 排序渲染（對應 Folo 的自訂工具欄）；
// 進出動畫用 motion/react（宿主需以 AnimatePresence 包住條件渲染才有退場動畫）。
// 外層容器需掛 group/wrapper class 才會觸發顯示。
import { useTranslation } from 'react-i18next'
import { motion } from 'motion/react'
import type { EntrySummary } from '@/api'
import { ExternalLinkIcon, RoundIcon, RoundOutlineIcon, StarIcon, StarOutlineIcon } from '@/components/icons'
import { DropdownMenu, type MenuItem } from '@/components/ui/context-menu'
import { Tooltip } from '@/components/ui/tooltip'
import { IconSwap } from '@/components/ui/icon-swap'
import { cn } from '@/lib/cn'
import { useSettings } from '@/atoms/settings'
import { useEntryActions } from '@/modules/command/entry-actions'
import { toggleEntryTranslation, useEntryTranslationOn } from '@/lib/translation'

export function EntryHoverActions({ entry, toggleState, actionIds, moreItems, isFirstItem, onMenuOpenChange, translatable, className }: {
  entry: EntrySummary
  toggleState: (entry: EntrySummary, state: { read?: boolean; starred?: boolean }) => void
  /** 要顯示的按鈕；未提供則依 settings.toolbarMain */
  actionIds?: string[]
  /** ⋯ 更多操作選單（buildEntryMenu 的結果）；未提供則不顯示 ⋯ 鈕 */
  moreItems?: MenuItem[]
  /** 第一列往下收進容器內（Folo 同款），避免被捲動容器上緣裁掉 */
  isFirstItem?: boolean
  /** ⋯ 選單開闔通知：宿主用來在滑鼠離開時保住工具列不被卸載 */
  onMenuOpenChange?: (open: boolean) => void
  /** 顯示翻譯鈕（社群貼文直接在列表裡翻；文章要到閱讀面板翻） */
  translatable?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const translationOn = useEntryTranslationOn(entry.id)
  const { settings } = useSettings()
  const { getAction } = useEntryActions()

  /* 依 settings.toolbarMain 排序組出按鈕。
   * star / 已讀切換 / 開原網站有 hover 列專屬的切換視覺（實心星、已讀圈），特別處理；
   * markRead 與 markUnread 都是同一顆已讀切換鈕，去重只渲染一次；
   * 其餘 id 走 entry-actions.tsx 的 ActionDef（readability / zoom 等閱讀面板專屬 id
   * 沒有對應 ActionDef，自然被略過——它們本來就放不進列項 hover 列） */
  const rendered = new Set<string>()
  const buttons = (actionIds ?? settings.toolbarMain).map((id) => {
    switch (id) {
      case 'star': {
        if (rendered.has('star')) return null
        rendered.add('star')
        return (
          <MiniAction
            key={id}
            title={entry.starred ? t('entry_actions.unstar', { defaultValue: '取消收藏' }) : t('entry_actions.star')}
            onClick={(e) => { e.stopPropagation(); toggleState(entry, { starred: !entry.starred }) }}
          >
            <IconSwap
              swapped={!!entry.starred}
              from={<StarOutlineIcon className="size-3.5" />}
              to={<StarIcon className="size-3.5 text-amber-500" />}
            />
          </MiniAction>
        )
      }
      case 'markRead':
      case 'markUnread': {
        if (rendered.has('read')) return null
        rendered.add('read')
        return (
          <MiniAction
            key={id}
            title={t('entry_actions.mark_as_read')}
            onClick={(e) => { e.stopPropagation(); toggleState(entry, { read: !entry.read }) }}
          >
            <IconSwap
              swapped={!!entry.read}
              from={<RoundIcon className="size-3.5" />}
              to={<RoundOutlineIcon className="size-3.5" />}
            />
          </MiniAction>
        )
      }
      case 'openInNewTab': {
        if (!entry.url || rendered.has('open')) return null
        rendered.add('open')
        return (
          <MiniAction
            key={id}
            title={t('entry_actions.open_in_new_tab', { defaultValue: '在新分頁中開啟' })}
            onClick={(e) => { e.stopPropagation(); window.open(entry.url!, '_blank') }}
          >
            <ExternalLinkIcon className="size-3.5" />
          </MiniAction>
        )
      }
      case 'translate': {
        if (!translatable) return null
        return (
          <MiniAction
            key={id}
            title={translationOn ? t('lite.reader.translate_off') : t('lite.reader.translate')}
            onClick={(e) => { e.stopPropagation(); toggleEntryTranslation(entry.id) }}
          >
            <span className={cn('size-3.5', translationOn ? 'icon-[mingcute--translate-2-fill] text-accent' : 'icon-[mingcute--translate-2-line]')} />
          </MiniAction>
        )
      }
      default: {
        const action = getAction(id)
        if (!action || (action.available && !action.available(entry))) return null
        if (rendered.has(action.id)) return null
        rendered.add(action.id)
        return (
          <MiniAction
            key={id}
            title={action.label}
            onClick={(e) => { e.stopPropagation(); action.run(entry) }}
          >
            <span className={cn(action.icon, 'size-3.5')} />
          </MiniAction>
        )
      }
    }
  }).filter(Boolean)

  // 照 Folo EntryItemWrapper 的 ActionBar：本元件由宿主「hover 才掛載」（showAction state），
  // 平時 DOM 裡完全不存在。切勿改回常駐＋CSS 隱藏——幾十個隱形 backdrop-blur 層會把 GPU 撐爆（整頁黑屏）
  // 定位放外層 div（motion 會覆寫 inline transform，-translate-y-1/2 不能跟動畫同層）
  return (
    <div
      className={cn(
        'absolute -right-2 top-0 z-[2] -translate-y-1/2',
        isFirstItem && 'top-4 translate-y-0',
        className,
      )}
      onClick={(e) => { e.stopPropagation(); e.preventDefault() }}
    >
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
        className={cn(
          'rounded-lg border border-gray-200 bg-white/90 p-1 shadow-sm backdrop-blur-sm dark:border-neutral-900 dark:bg-neutral-900',
          'flex items-center gap-0.5',
        )}
      >
        {buttons}
        {/* 放不進 hover 列的動作固定收在「⋯」（保持既有行為） */}
        {moreItems && moreItems.length > 0 && (
          <DropdownMenu items={moreItems} onOpenChange={onMenuOpenChange}>
            <button
              onClick={(e) => e.stopPropagation()}
              title={t('entry_actions.more', { defaultValue: '更多操作' })}
              className="flex size-6 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover hover:text-text"
            >
              <span className="icon-[mingcute--more-1-fill] size-3.5" />
            </button>
          </DropdownMenu>
        )}
      </motion.div>
    </div>
  )
}

function MiniAction({ title, onClick, children }: {
  title: string
  onClick: (e: React.MouseEvent) => void
  children: React.ReactNode
}) {
  return (
    <Tooltip label={title}>
      <button
        onClick={onClick}
        className="flex size-6 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover hover:text-text"
      >
        {children}
      </button>
    </Tooltip>
  )
}
