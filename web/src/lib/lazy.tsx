// 按需載入的大元件：不在首屏的 modal、頁面、燈箱，還有只有桌面用得到的側欄（拖拉、框選）。
// 主 chunk 只留首屏需要的東西；這些 chunk 在首屏畫完、瀏覽器閒下來時預先抓，
// 真的打開時多半已經在快取裡，不會有等待
import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'

const loaders: (() => Promise<unknown>)[] = []

function lazyComponent<P extends object>(load: () => Promise<ComponentType<P>>, fallback: (props: P) => ReactNode = () => null) {
  let promise: Promise<ComponentType<P>> | null = null
  // 失敗不留著，下次重新載入：預載時剛好斷網，恢復後還是要打得開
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

/** 首屏畫完後趁空檔把上面這些 chunk 都抓下來 */
export function preloadLazyComponents() {
  const run = () => loaders.forEach((load) => void load().catch(() => { /* 真的用到時會再試 */ }))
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
/** 桌面側欄（含 react-selecto、dnd-kit）：手機版完全用不到。載入前先佔住同樣寬度的空側欄，版面不跳 */
export const SubscriptionColumn = lazyComponent(
  () => import('@/modules/subscription-column/SubscriptionColumn').then((m) => m.SubscriptionColumn),
  ({ width }) => <aside style={{ width }} className="h-full shrink-0 border-r border-border bg-sidebar" />,
)
