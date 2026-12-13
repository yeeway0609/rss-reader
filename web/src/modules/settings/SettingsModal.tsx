// 對應 Folo modules/settings/modal/layout.tsx：內部 sidebar 導航的設定彈窗
// （預設尺寸 950×800、左側 bg-sidebar 導航欄、右側內容區）
import { useState } from 'react'
import clsx from 'clsx'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useTranslation } from 'react-i18next'
import { CloseIcon, FoloLogo, PaletteIcon, SettingsGearIcon } from '@/components/icons'
import { useOverlayFlag, useOverlayZIndex } from '@/components/ui/modal'
import { ScrollArea } from '@/components/ui/scroll-area'
import { SettingFeedsTab } from './tabs/feeds'
import { GeneralTab } from './tabs/general'
import { AppearanceTab } from './tabs/appearance'
import { TranslationTab } from './tabs/translation'
import { DataTab } from './tabs/data'

/* label 為 settings ns 的 titles.* key（一般 / 外觀） */
const TABS = [
  { key: 'general', labelKey: 'titles.general', icon: <SettingsGearIcon className="shrink-0 text-[19px] text-accent" /> },
  { key: 'appearance', labelKey: 'titles.appearance', icon: <PaletteIcon className="shrink-0 text-[19px] text-accent" /> },
  { key: 'translation', labelKey: 'titles.translation', icon: <span className="icon-[mingcute--translate-2-line] shrink-0 text-[19px] text-accent" /> },
  { key: 'feeds', labelKey: 'titles.feeds', icon: <span className="icon-[mingcute--rss-line] shrink-0 text-[19px] text-accent" /> },
  { key: 'data', labelKey: 'titles.data_control', icon: <span className="icon-[mingcute--storage-line] shrink-0 text-[19px] text-accent" /> },
] as const

type TabKey = (typeof TABS)[number]['key']

export function SettingsModal({ onClose }: { onClose: () => void }) {
  useOverlayFlag()
  const zIndex = useOverlayZIndex()
  const { t } = useTranslation('settings')
  const [tab, setTab] = useState<TabKey>('general')
  const activeTab = TABS.find((x) => x.key === tab)!

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay style={{ zIndex }} className="dialog-overlay pointer-events-none fixed inset-0 bg-black/40" />
        <DialogPrimitive.Content
          style={{ zIndex: zIndex + 1 }}
          className={clsx(
            'dialog-content fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2',
            'flex h-[800px] max-h-[90vh] w-[950px] max-w-[90vw] overflow-hidden rounded-xl border border-border shadow-2xl',
          )}
        >
          <DialogPrimitive.Title className="sr-only">{t('lite.title')}</DialogPrimitive.Title>
          {/* 左側導航欄（layout.tsx 的 sidebar） */}
          <div className="flex min-h-0 min-w-44 max-w-[20ch] flex-col rounded-l-xl border-r border-r-border bg-sidebar px-2 py-6">
            <div className="mb-4 flex h-8 items-center gap-2 px-2 font-bold">
              <FoloLogo className="mr-1 size-5" />
              <span>{t('lite.title')}</span>
            </div>
            <nav className="flex grow flex-col">
              {TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={clsx(
                    'my-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-0.5 leading-loose text-text',
                    'duration-200 hover:bg-item-hover',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/30',
                    tab === item.key && '!bg-item-active',
                  )}
                >
                  {item.icon}
                  <span className="text-[0.94rem] font-medium">{t(item.labelKey)}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* 右側內容區 */}
          <div className="relative flex h-full min-w-0 flex-1 flex-col bg-background pt-1">
            <DialogPrimitive.Close className="absolute right-4 top-4 z-10 flex size-8 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover">
              <CloseIcon className="size-4" />
            </DialogPrimitive.Close>
            <div className="flex shrink-0 items-center gap-2 px-8 pb-2 pt-6 text-xl font-bold">
              {activeTab.icon}
              {t(activeTab.labelKey)}
            </div>
            {tab === 'feeds' ? <SettingFeedsTab /> : (
              <ScrollArea className="min-h-0 flex-1" viewportClassName="px-8 pb-8">
                <TabContent tab={tab} />
              </ScrollArea>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function TabContent({ tab }: { tab: Exclude<TabKey, 'feeds'> }) {
  return tab === 'general' ? <GeneralTab /> : tab === 'appearance' ? <AppearanceTab /> : tab === 'translation' ? <TranslationTab /> : <DataTab />
}

/* 手機版設定（對應 Folo App 的 SettingsList）：從側欄底部的設定鈕進來，
 * 分類清單點進去推入該分類頁。
 * 目前在哪一頁由網址決定（MobileLayout 的 ?settings=<tab>），這裡只負責畫面 */
export function MobileSettingsPage({ tab, onOpenTab, onBack }: {
  /** 目前的分類頁；null 或不認得的值就是第一層 */
  tab: string | null
  onOpenTab: (tab: TabKey) => void
  /** 左上角返回：在分類頁是回第一層，在第一層是關掉設定 */
  onBack: () => void
}) {
  const { t } = useTranslation('settings')
  const active = TABS.find((x) => x.key === tab)

  if (!active) {
    return (
      <div className="flex h-full flex-col bg-sidebar">
        <div className="flex h-[3.25rem] shrink-0 items-center gap-1 px-1 text-lg font-bold">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('words.back', { ns: 'common' })}
            className="center size-10 shrink-0 rounded-full text-text-secondary active:bg-item-hover"
          >
            <span className="icon-[mingcute--left-line] size-6" />
          </button>
          {t('lite.title')}
        </div>
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="shrink-0 overflow-hidden rounded-xl bg-background">
            {TABS.map((item, i) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onOpenTab(item.key)}
                className={clsx(
                  'flex h-12 w-full items-center gap-3 px-4 text-left text-[15px] font-medium active:bg-item-hover',
                  i > 0 && 'border-t border-border',
                )}
              >
                {item.icon}
                <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
                <span className="icon-[mingcute--right-line] size-4 shrink-0 text-text-tertiary" />
              </button>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex h-[3.25rem] shrink-0 items-center gap-1 border-b border-border px-1 text-lg font-bold">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('words.back', { ns: 'common' })}
          className="center size-10 shrink-0 rounded-full text-text-secondary active:bg-item-hover"
        >
          <span className="icon-[mingcute--left-line] size-6" />
        </button>
        {active.icon}
        <span className="truncate">{t(active.labelKey)}</span>
      </div>
      {active.key === 'feeds' ? <SettingFeedsTab /> : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
          <TabContent tab={active.key} />
        </div>
      )}
    </div>
  )
}
