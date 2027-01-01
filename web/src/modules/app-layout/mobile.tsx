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
import { MobileSettingsPage } from '@/lib/lazy'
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
  wideMode: boolean
}) {
  const isSingleSource = selection.feedId != null || !!selection.folder || !!selection.starred
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const settingsParam = searchParams.get('settings')
  const showSettings = settingsParam !== null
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
            {t('words.settings', { ns: 'common' })}
          </button>
        </div>
      </motion.aside>
    </div>
  )
}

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
