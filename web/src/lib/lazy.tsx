import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'

const loaders: (() => Promise<unknown>)[] = []

function lazyComponent<P extends object>(load: () => Promise<ComponentType<P>>, fallback: (props: P) => ReactNode = () => null) {
  let promise: Promise<ComponentType<P>> | null = null
  const loadOnce = () => (promise ??= load().catch((err: unknown) => {
    promise = null
    throw err
  }))
  loaders.push(loadOnce)
  const Lazy = lazy(() => loadOnce().then((Component) => ({ default: Component })))
  const Wrapped = (props: P) => (
    <Suspense fallback={fallback(props)}>
      <Lazy {...props} />
    </Suspense>
  )
  return Wrapped
}

export function preloadLazyComponents() {
  const run = () => loaders.forEach((load) => void load().catch(() => {}))
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 5000 })
  else setTimeout(run, 2000)
}

export const SettingsModal = lazyComponent(() => import('@/modules/settings/SettingsModal').then((m) => m.SettingsModal))
export const MobileSettingsPage = lazyComponent(() => import('@/modules/settings/SettingsModal').then((m) => m.MobileSettingsPage))
export const DiscoverPage = lazyComponent(() => import('@/modules/discover/DiscoverPage').then((m) => m.DiscoverPage))
export const MoveFeedModal = lazyComponent(() => import('@/modules/subscription-column/feed-management').then((m) => m.MoveFeedModal))
export const AddReadLaterModal = lazyComponent(() => import('@/modules/subscription-column/feed-management').then((m) => m.AddReadLaterModal))
export const MediaLightbox = lazyComponent(() => import('@/components/ui/media/MediaLightbox').then((m) => m.MediaLightbox))
export const ShortcutsModal = lazyComponent(() => import('@/modules/shortcuts/ShortcutsModal').then((m) => m.ShortcutsModal))
export const SearchCmdK = lazyComponent(() => import('@/modules/command/SearchCmdK').then((m) => m.SearchCmdK))
export const CustomizeToolbarModal = lazyComponent(() => import('@/modules/customize-toolbar/modal').then((m) => m.CustomizeToolbarModal))
export const SubscriptionColumn = lazyComponent(
  () => import('@/modules/subscription-column/SubscriptionColumn').then((m) => m.SubscriptionColumn),
  ({ width }) => <aside style={{ width }} className="h-full shrink-0 border-r border-border bg-sidebar" />,
)
