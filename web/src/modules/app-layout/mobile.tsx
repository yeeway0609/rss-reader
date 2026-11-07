// 手機版（< 768px）版面零件，參考 Folo 原生 App（apps/mobile）：
// 底部列（main.tsx 的 BottomTabs）在 lite 改成三個視圖的切換，
// 選中的套上視圖色（同 TimelineViewSelector.tsx），不顯示未讀標示
import { useLocation, useNavigate, useSearchParams, type To } from 'react-router-dom'
import clsx from 'clsx'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import type { Feed, Selection } from '@/api'
import { views, type ViewName } from '@/constants/views'
import { selectionToPath } from '@/hooks/biz/useRouteParams'
import { EntryColumn } from '@/modules/entry-column/EntryColumn'
import { EntryContent } from '@/modules/entry-content/EntryContent'
import { MobileSettingsPage } from '@/modules/settings/SettingsModal'
import { MobileSubscriptionList } from '@/modules/subscription-column/MobileSubscriptionList'

export function MobileViewTabBar({ active, onChange }: {
  active: ViewName
  onChange: (view: ViewName) => void
}) {
  const { t } = useTranslation()
  return (
    <nav className="flex shrink-0 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      {views.map((v) => {
        const isActive = v.view === active
        return (
          <button
            key={v.view}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChange(v.view)}
            className={clsx(
              'flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium',
              isActive ? v.className : 'text-text-secondary',
            )}
          >
            <span className="flex text-[1.375rem]">{v.icon}</span>
            {t(v.i18nKey, { ns: 'common', defaultValue: v.label })}
          </button>
        )
      })}
    </nav>
  )
}

/* 手機版主版面（對應 Folo App）：跟桌面三欄差太多，整個另外寫。
 * 文章列表＋底部三個視圖的切換列；點文章時閱讀頁整片蓋上來，列表留在底下不卸載
 * （保留捲動位置，上下篇也靠它的清單）；設定（含訂閱列表）從列表 header 的齒輪打開 */
export function MobileLayout({
  feeds, isFeedsLoading, selection, onChangeSelection, selectedEntryId, onSelectEntry, onCloseEntry, wideMode,
}: {
  feeds: Feed[]
  isFeedsLoading: boolean
  selection: Selection
  onChangeSelection: (sel: Selection) => void
  selectedEntryId: number | null
  onSelectEntry: (id: number) => void
  onCloseEntry: () => void
  /** 社群媒體／圖片：內容本來就短，不提示抓全文 */
  wideMode: boolean
}) {
  const isSingleSource = selection.feedId != null || !!selection.folder || !!selection.starred
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  /* 設定頁走網址的 ?settings（子頁是 ?settings=appearance 這樣），留在原本的列表路徑上：
   * 底下的列表不受影響，iOS 邊緣滑動返回／瀏覽器返回鍵也能關掉設定、退回上一層 */
  const settingsParam = searchParams.get('settings')
  const showSettings = settingsParam !== null
  /* 從 app 裡點進去的頁面帶 pushed 標記：返回鍵就用上一頁，跟系統返回手勢走同一條歷史紀錄；
   * 直接開網址或重新整理進來的沒有上一頁可退，改成就地換掉網址 */
  const pushed = !!(location.state as { pushed?: boolean } | null)?.pushed
  const goBack = (fallback: To) => {
    if (pushed) navigate(-1)
    else navigate(fallback, { replace: true })
  }
  const settingsUrl = (pathname: string, tab?: string) => ({ pathname, search: tab ? `?settings=${tab}` : '?settings' })
  const openSettings = (tab?: string) => navigate(settingsUrl(location.pathname, tab), { state: { pushed: true } })

  return (
    <>
      <main className="relative flex min-h-0 flex-1 flex-col pt-(--mobile-top-inset)">
        <EntryColumn
          selection={selection}
          feeds={feeds}
          selectedEntryId={selectedEntryId}
          onSelectEntry={onSelectEntry}
          onOpenSettings={() => openSettings()}
          // 單一 feed／資料夾／收藏的列表：返回回到該視圖的全部文章（不回設定頁）
          onBack={isSingleSource
            ? () => goBack({ pathname: selectionToPath({ view: selection.view }) })
            : undefined}
        />
      </main>
      {/* 切視圖一律回到該視圖的全部文章 */}
      <MobileViewTabBar active={selection.view} onChange={(v) => onChangeSelection({ view: v })} />

      <AnimatePresence>
        {showSettings && (
          <SlideInPage key="settings" className="bg-sidebar pt-(--mobile-top-inset)">
            <MobileSettingsPage
              tab={settingsParam || null}
              onOpenTab={(tab) => openSettings(tab)}
              onBack={() => goBack(settingsParam ? settingsUrl(location.pathname) : { pathname: location.pathname })}
              subscriptions={(
                <MobileSubscriptionList
                  feeds={feeds}
                  view={selection.view}
                  selection={selection}
                  isLoading={isFeedsLoading}
                  // 換成那個 feed 的列表，並且「取代」掉設定頁這筆歷史紀錄：
                  // 之後不論按返回鍵或用系統返回手勢，都直接回到打開設定前的全部文章，不會先繞回設定頁。
                  // pushed 標記沿用設定頁的（設定頁是直接開網址進來的話，前面就沒有上一頁可退）
                  onSelect={(sel) => navigate(selectionToPath(sel), { replace: true, state: { pushed } })}
                />
              )}
            />
          </SlideInPage>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedEntryId != null && (
          <SlideInPage key="reader" className="bg-background">
            <EntryContent entryId={selectedEntryId} onClose={onCloseEntry} detectShortContent={!wideMode} />
          </SlideInPage>
        )}
      </AnimatePresence>
    </>
  )
}

/* 從右邊滑入、蓋滿整個畫面的頁面（閱讀頁、設定頁） */
function SlideInPage({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
      className={clsx('fixed inset-0 z-30 flex flex-col', className)}
    >
      {children}
    </motion.div>
  )
}
