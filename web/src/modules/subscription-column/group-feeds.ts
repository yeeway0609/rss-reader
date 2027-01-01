import { useMemo } from 'react'
import type { Feed } from '@/api'
import { useSettings } from '@/atoms/settings'
import { domainOf } from '@/hooks/biz/useRouteParams'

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
