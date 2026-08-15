// 路由規劃照 Folo：/timeline/:timelineId/:feedId?/:entryId? 與 /discover
// timelineId 用 slug（articles / social-media / pictures），相容 view-N 與數字
// feedId 段：all｜collections（收藏）｜folder-<名稱>｜<feed id>
// （對應 Folo hooks/biz/useRouteParams.ts 的 parseView 與路由常數）
import type { Feed, Selection } from '../../api'
import { views, type ViewName } from '../../constants/views'

export const ROUTE_FEED_IN_FOLDER = 'folder-'
export const FEED_COLLECTION_LIST = 'collections'

const VIEW_SLUGS: Record<ViewName, string> = {
  Articles: 'articles',
  SocialMedia: 'social-media',
  Pictures: 'pictures',
}

export function parseView(input: string | undefined): ViewName {
  if (!input) return 'Articles'
  const normalized = input.toLowerCase()
  for (const [view, slug] of Object.entries(VIEW_SLUGS)) {
    if (normalized === slug) return view as ViewName
  }
  // 相容 Folo 的 view-N 與純數字（Articles=0, SocialMedia=1, Pictures=2）
  const n = normalized.startsWith('view-')
    ? Number.parseInt(normalized.slice(5), 10)
    : Number.parseInt(normalized, 10)
  if (Number.isInteger(n) && views[n]) return views[n].view
  return 'Articles'
}

/** autoGroup 的網域推導（sidebar 與路由解析共用） */
export function domainOf(feed: Feed): string | null {
  try {
    const host = new URL(feed.htmlUrl ?? feed.url).host.replace(/^www\./, '')
    const parts = host.split('.')
    return parts.length > 2 ? parts.slice(-2)[0] : parts[0]
  } catch {
    return null
  }
}

/** Selection → URL path */
export function selectionToPath(sel: Selection, entryId?: number | null): string {
  let feedSeg = 'all'
  if (sel.starred) feedSeg = FEED_COLLECTION_LIST
  else if (sel.feedId) feedSeg = String(sel.feedId)
  else if (sel.folder) feedSeg = ROUTE_FEED_IN_FOLDER + encodeURIComponent(sel.folder)
  const base = `/timeline/${VIEW_SLUGS[sel.view]}/${feedSeg}`
  return entryId != null ? `${base}/${entryId}` : base
}

/** URL 參數 → Selection（autoGroup 資料夾在 DB 沒有 folder 欄位，用 feeds 資料換算成 feedIds） */
export function paramsToSelection(
  params: { timelineId?: string; feedId?: string },
  feeds: Feed[],
): Selection {
  const view = parseView(params.timelineId)
  const seg = params.feedId ?? 'all'
  if (seg === FEED_COLLECTION_LIST) return { view, starred: true }
  if (seg.startsWith(ROUTE_FEED_IN_FOLDER)) {
    // useParams 已經解碼過，不能再 decodeURIComponent（名稱含 % 會 URIError 白屏、含合法轉義會解錯）
    const folder = seg.slice(ROUTE_FEED_IN_FOLDER.length)
    const viewFeeds = feeds.filter((f) => f.group === view)
    const isRealFolder = viewFeeds.some((f) => f.folder === folder)
    if (isRealFolder) return { view, folder }
    // autoGroup 組：換算成該網域下的 feed id 清單
    const groupFeeds = viewFeeds.filter((f) => !f.folder && domainOf(f) === folder)
    return { view, folder, feedIds: groupFeeds.map((f) => f.id) }
  }
  const numeric = Number.parseInt(seg, 10)
  if (Number.isInteger(numeric) && numeric > 0) return { view, feedId: numeric }
  return { view }
}
