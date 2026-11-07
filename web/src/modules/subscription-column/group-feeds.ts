// 訂閱源的分組與排序：桌面側欄（SubscriptionColumn）與手機版訂閱列表（MobileSubscriptionList）共用
import { useMemo } from 'react'
import type { Feed } from '@/api'
import { useSettings } from '@/atoms/settings'

/** autoGroup：無資料夾的訂閱源依網域自動聚合（≥2 個同網域才成組），對應 Folo general.autoGroup */
function domainOf(feed: Feed): string | null {
  try {
    const host = new URL(feed.htmlUrl ?? feed.url).host.replace(/^www\./, '')
    const parts = host.split('.')
    return parts.length > 2 ? parts.slice(-2)[0] : parts[0]
  } catch {
    return null
  }
}

/** 依資料夾（含 autoGroup 的網域組）分組，資料夾與訂閱源依設定排序（未讀多到少／名稱 A-Z） */
export function useGroupedFeeds(feeds: Feed[]) {
  const { settings } = useSettings()
  return useMemo(() => {
    const folders = new Map<string, Feed[]>()
    let noFolder: Feed[] = []
    for (const f of feeds) {
      if (f.folder) {
        if (!folders.has(f.folder)) folders.set(f.folder, [])
        folders.get(f.folder)!.push(f)
      } else noFolder.push(f)
    }
    if (settings.autoGroup) {
      const byDomain = new Map<string, Feed[]>()
      for (const f of noFolder) {
        const d = domainOf(f)
        if (d) {
          if (!byDomain.has(d)) byDomain.set(d, [])
          byDomain.get(d)!.push(f)
        }
      }
      for (const [domain, group] of byDomain) {
        if (group.length >= 2 && !folders.has(domain)) {
          folders.set(domain, group)
          noFolder = noFolder.filter((f) => !group.includes(f))
        }
      }
    }
    const sortFeeds = (list: Feed[]) =>
      [...list].sort((a, b) =>
        settings.sidebarSort === 'unread' ? b.unread - a.unread : a.title.localeCompare(b.title))
    const sortedFolders = new Map(
      [...folders.entries()]
        .map(([name, list]) => [name, sortFeeds(list)] as const)
        .sort((a, b) => settings.sidebarSort === 'unread'
          ? b[1].reduce((s, f) => s + f.unread, 0) - a[1].reduce((s, f) => s + f.unread, 0)
          : a[0].localeCompare(b[0])),
    )
    return { folders: sortedFolders, noFolder: sortFeeds(noFolder) }
  }, [feeds, settings.autoGroup, settings.sidebarSort])
}
