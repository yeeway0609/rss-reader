// 手機版（< 768px）版面零件，參考 Folo 原生 App（apps/mobile）：
// 底部列（main.tsx 的 BottomTabs）在 lite 改成三個視圖的切換，
// 選中的套上視圖色（同 TimelineViewSelector.tsx），不顯示未讀標示
import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams, type To } from 'react-router-dom'
import clsx from 'clsx'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { SettingsIcon } from '@/components/icons'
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
 * （保留捲動位置，上下篇也靠它的清單）；訂閱列表在左上角漢堡選單打開的側欄，設定在側欄底部 */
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
  const [drawerOpen, setDrawerOpen] = useState(false)

  return (
    <>
      <main className="relative flex min-h-0 flex-1 flex-col pt-(--mobile-top-inset)">
        <EntryColumn
          selection={selection}
          feeds={feeds}
          selectedEntryId={selectedEntryId}
          onSelectEntry={onSelectEntry}
          onOpenMenu={() => setDrawerOpen(true)}
        />
      </main>
      {/* 切視圖一律回到該視圖的全部文章（單一 feed 的列表沒有返回鈕，回全部文章也是點這裡） */}
      <MobileViewTabBar active={selection.view} onChange={(v) => onChangeSelection({ view: v })} />

      <AnimatePresence>
        {showSettings && (
          <SlideInPage key="settings" className="bg-sidebar pt-(--mobile-top-inset)">
            <MobileSettingsPage
              tab={settingsParam || null}
              onOpenTab={(tab) => openSettings(tab)}
              onBack={() => goBack(settingsParam ? settingsUrl(location.pathname) : { pathname: location.pathname })}
            />
          </SlideInPage>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {drawerOpen && (
          <MobileSidebar
            key="sidebar"
            onClose={() => setDrawerOpen(false)}
            onOpenSettings={() => { setDrawerOpen(false); openSettings() }}
          >
            <MobileSubscriptionList
              feeds={feeds}
              view={selection.view}
              selection={selection}
              isLoading={isFeedsLoading}
              onSelect={(sel) => {
                setDrawerOpen(false)
                const target = selectionToPath(sel)
                if (target === location.pathname) return
                // 從全部文章點進 feed 是推入新的一頁（返回會回到全部文章）；
                // 已經在某個 feed 時改看別的，就取代掉這筆，返回一樣直接回全部文章
                if (isSingleSource) navigate(target, { replace: true, state: { pushed } })
                else navigate(target, { state: { pushed: true } })
              }}
            />
          </MobileSidebar>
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

/* 從左邊滑出的側欄（對應桌面的訂閱欄），點旁邊的遮罩關閉，設定鈕在底部 */
function MobileSidebar({ onClose, onOpenSettings, children }: {
  onClose: () => void
  onOpenSettings: () => void
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="fixed inset-0 z-20">
      <motion.div
        className="absolute inset-0 bg-black/40"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.aside
        initial={{ x: '-100%' }}
        animate={{ x: 0 }}
        exit={{ x: '-100%' }}
        transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.6, right: 0 }}
        // 往左滑掉一段或甩一下就關
        onDragEnd={(_, info) => { if (info.offset.x < -80 || info.velocity.x < -400) onClose() }}
        className="absolute inset-y-0 left-0 flex w-[82%] max-w-80 flex-col bg-sidebar pt-(--mobile-top-inset) shadow-xl"
      >
        {children}
        <div className="shrink-0 border-t border-border pb-[env(safe-area-inset-bottom)]">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-12 w-full items-center gap-3 px-4 text-left text-[15px] font-medium active:bg-item-hover"
          >
            <SettingsIcon className="size-5 text-text-secondary" />
            {t('words.settings', { ns: 'common', defaultValue: '設定' })}
          </button>
        </div>
      </motion.aside>
    </div>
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
