import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { Spring } from '@/constants/spring'
import { views, type ViewName } from '@/constants/views'
import { DropdownMenu } from '@/components/ui/context-menu'
import { confirmDialog } from '@/components/ui/modal/confirm'

/* 底部批次操作列（照 Folo 的 accent 玻璃浮條，absolute inset-x-0 bottom-3）：
   portal 到設定視窗的 Radix Content，固定貼在視窗可視範圍底部而不隨內容捲動；
   拿不到容器時退回 fixed 置中 */
export function FeedsBatchBar({ selectedCount, dialogEl, onClear, onMoveToView, onUnsubscribe }: {
  selectedCount: number
  dialogEl: HTMLElement | null
  onClear: () => void
  onMoveToView: (view: ViewName) => void
  onUnsubscribe: () => void
}) {
  const { t } = useTranslation('settings')
  const batchBar = (
    <AnimatePresence>
      {selectedCount > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={Spring.presets.smooth}
          className={cn(
            'z-10 flex justify-center px-3',
            dialogEl ? 'absolute inset-x-0 bottom-3' : 'fixed inset-x-0 bottom-6',
            // 手機版要浮在底部 tab bar 上面
            !dialogEl && 'max-md:bottom-[calc(4.5rem+env(safe-area-inset-bottom))]',
          )}
        >
          <div
            className="relative overflow-hidden rounded-2xl border backdrop-blur-2xl"
            style={{
              backgroundImage:
                'linear-gradient(to bottom right, color-mix(in srgb, var(--c-background) 98%, transparent), color-mix(in srgb, var(--c-background) 95%, transparent))',
              borderColor: 'color-mix(in srgb, var(--accent, #ff5c00) 20%, transparent)',
              boxShadow:
                '0 8px 32px color-mix(in srgb, var(--accent, #ff5c00) 8%, transparent), 0 4px 16px color-mix(in srgb, var(--accent, #ff5c00) 6%, transparent), 0 2px 8px rgba(0,0,0,0.1)',
            }}
          >
            <div
              className="absolute inset-0 rounded-2xl"
              style={{
                background:
                  'linear-gradient(to bottom right, color-mix(in srgb, var(--accent, #ff5c00) 5%, transparent), transparent, color-mix(in srgb, var(--accent, #ff5c00) 5%, transparent))',
              }}
            />
            <div className="relative flex items-center justify-between gap-4 px-5 py-3">
              <span className="text-sm text-text-secondary">
                {t('feeds.tableSelected.item', { count: selectedCount })}
              </span>
              <div className="flex items-center gap-3">
                <button
                  className="text-xs text-accent transition-colors hover:text-accent/80"
                  type="button"
                  onClick={onClear}
                >
                  {t('feeds.tableSelected.clear')}
                </button>
                <div
                  className="h-4 w-px"
                  style={{ background: 'linear-gradient(to bottom, transparent, color-mix(in srgb, var(--accent, #ff5c00) 20%, transparent), transparent)' }}
                />
                {/* 移動到視圖：選單帶視圖 icon，點下先二次確認（照 Folo ViewSelector 的 ask） */}
                <DropdownMenu
                  items={views.map((v) => {
                    const viewLabel = t(v.i18nKey, { ns: 'common', defaultValue: v.label })
                    return {
                      label: viewLabel,
                      icon: v.icon,
                      onClick: async () => {
                        if (await confirmDialog({
                          title: t('feeds.tableSelected.moveToView.confirmTitle', { defaultValue: '移動到視圖' }),
                          description: t('feeds.tableSelected.moveToView.confirm', {
                            view: viewLabel,
                            defaultValue: `確定要將選取的 ${selectedCount} 個 Feed 移動到「${viewLabel}」視圖嗎？`,
                          }),
                        })) onMoveToView(v.view)
                      },
                    }
                  })}
                >
                  <button className="text-xs text-accent transition-colors hover:text-accent/80" type="button">
                    {t('feeds.tableSelected.moveToView.action')}
                  </button>
                </DropdownMenu>
                <button
                  className="text-xs text-red-500 transition-colors hover:text-red-500/80"
                  type="button"
                  onClick={async () => {
                    if (await confirmDialog({
                      title: t('feeds.tableSelected.unsubscribe', { defaultValue: '取消訂閱' }),
                      description: t('lite.feeds.unsubscribe_confirm', { count: selectedCount }),
                      confirmText: t('feeds.tableSelected.unsubscribe', { defaultValue: '取消訂閱' }),
                      danger: true,
                    })) onUnsubscribe()
                  }}
                >
                  {t('feeds.tableSelected.unsubscribe', { defaultValue: '取消訂閱' })}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
  return dialogEl ? createPortal(batchBar, dialogEl) : batchBar
}
