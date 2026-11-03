// 選取模式的浮動工具列：停在列表底部中央，顯示已選篇數並提供複製原始貼文連結。
// 複製出來的是一行一個 URL 的純文字，給 opencli 那條流程直接吃。
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import type { EntrySummary } from '@/api'
import { cn } from '@/lib/cn'

/** 複製到剪貼簿。navigator.clipboard 需要安全內容（https 或 localhost），
 * 反向代理走純 http 的情況下不存在，退回 execCommand 才不會整個功能失效 */
async function writeClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try {
    if (!document.execCommand('copy')) throw new Error(i18next.t('lite.entry.exec_copy_failed'))
  } finally {
    document.body.removeChild(ta)
  }
}

export function SelectionBar({ entries, selectedIds, onSelectAll, onClear, onExit }: {
  /** 目前列表的全部文章，依顯示順序；用來決定全選範圍與複製順序 */
  entries: EntrySummary[]
  selectedIds: Set<number>
  onSelectAll: () => void
  onClear: () => void
  onExit: () => void
}) {
  const { t } = useTranslation()
  const count = selectedIds.size
  const allSelected = entries.length > 0 && entries.every((e) => selectedIds.has(e.id))

  const copyLinks = async () => {
    // 依列表順序取，不是依點選順序——貼到別處時和畫面上看到的一致
    const picked = entries.filter((e) => selectedIds.has(e.id))
    const urls = picked.map((e) => e.url).filter((u): u is string => !!u)
    if (!urls.length) {
      toast.error(t('entry_list_header.selection.no_links', { defaultValue: '選取的條目都沒有原始連結' }))
      return
    }
    try {
      await writeClipboard(urls.join('\n'))
    } catch (err) {
      toast.error(String((err as Error).message ?? err))
      return
    }
    const missing = picked.length - urls.length
    toast.success(
      t('entry_list_header.selection.copied', { count: urls.length, defaultValue: `已複製 ${urls.length} 個連結` }) +
      (missing ? t('lite.entry.selection_skipped', { count: missing }) : ''),
    )
  }

  return (
    <motion.div
      initial={{ y: 24, opacity: 0, x: '-50%' }}
      animate={{ y: 0, opacity: 1, x: '-50%' }}
      exit={{ y: 24, opacity: 0, x: '-50%' }}
      transition={{ type: 'spring', stiffness: 500, damping: 35 }}
      className={cn(
        'absolute bottom-6 left-1/2 z-20 flex items-center gap-1 rounded-full py-1.5 pl-4 pr-1.5',
        'border border-border bg-white/90 shadow-lg backdrop-blur-md dark:bg-neutral-900/90',
      )}
    >
      <span className="mr-1 text-sm font-medium tabular-nums">
        {t('entry_list_header.selection.count', { count, defaultValue: `已選 ${count} 個條目` })}
      </span>

      <BarButton onClick={allSelected ? onClear : onSelectAll}>
        {allSelected
          ? t('entry_list_header.selection.clear', { defaultValue: '取消全選' })
          : t('entry_list_header.selection.select_all', { defaultValue: '全選' })}
      </BarButton>

      <BarButton onClick={copyLinks} disabled={count === 0} primary>
        <span className="icon-[mingcute--link-line] size-4" />
        {t('entry_list_header.selection.copy_links', { defaultValue: '複製連結' })}
      </BarButton>

      <button
        type="button"
        onClick={onExit}
        title={t('entry_list_header.selection.exit', { defaultValue: '結束選取（Esc）' })}
        className="ml-0.5 flex size-8 items-center justify-center rounded-full text-text-secondary hover:bg-item-hover hover:text-text"
      >
        <span className="icon-[mingcute--close-line] size-4" />
      </button>
    </motion.div>
  )
}

function BarButton({ onClick, disabled, primary, children }: {
  onClick: () => void
  disabled?: boolean
  primary?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-40',
        primary
          ? 'bg-accent text-white hover:opacity-90 disabled:hover:opacity-40'
          : 'text-text-secondary hover:bg-item-hover hover:text-text',
      )}
    >
      {children}
    </button>
  )
}
