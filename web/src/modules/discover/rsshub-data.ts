// 分類頁的平台清單與路由工具。
// 路由定義改為執行期從自架 RSSHub 的 /api/namespace/:ns 取得（完整、免手工維護），
// 這裡只留平台清單與 Folo 的 path 解析邏輯（packages/internal/utils/src/path-parser.ts 對應物）。

/** 顯示哪些平台（只保留訂閱中使用的網站）；categories 是 common 的 discover.category.* key */
export const NAMESPACES = [
  { namespace: 'twitter', name: 'X (Twitter)', url: 'x.com', categories: ['social-media'] },
  { namespace: 'threads', name: 'Threads', url: 'threads.net', categories: ['social-media'] },
  { namespace: 'pixiv', name: 'Pixiv', url: 'pixiv.net', categories: ['picture'] },
] as const

/** 置頂的路由（依 routePath 比對），其餘維持 RSSHub 回傳的順序 */
export const PINNED_ROUTES: Record<string, string[]> = {
  twitter: ['/media/:id/:routeParams?'],
}

/** RSSHub /api/namespace/:ns 的回應形狀（對應 Folo RSSHubRouteDeclaration） */
export interface RSSHubParameterObject {
  description: string
  default?: string | null
  options?: { label: string; value: string }[]
}
export type RSSHubParameter = string | RSSHubParameterObject
export interface RSSHubRoute {
  path: string | string[]
  name: string
  example: string
  description?: string
  parameters?: Record<string, RSSHubParameter>
  features?: { requireConfig?: boolean | { name: string }[] }
}
export interface RSSHubNamespace {
  name: string
  url?: string
  description?: string
  routes: Record<string, RSSHubRoute>
}

/** Folo parseRegexpPathParams 排除的功能型參數 */
const EXCLUDED_PARAMS = new Set([
  'routeParams', 'functionalFlag', 'fulltext', 'disableEmbed', 'embed', 'date', 'language', 'lang', 'sort',
])

export interface ParsedParam {
  key: string
  optional: boolean
  placeholder: string
  description?: string
  defaultValue?: string | null
  options?: { label: string; value: string }[]
}

export const routePath = (route: RSSHubRoute): string =>
  Array.isArray(route.path) ? route.path[0] : route.path

/** 從 path 抽參數（:key / :key?），placeholder 從 example 對位取得（對應 parseFullPathParams） */
export function parseRouteParams(route: RSSHubRoute, namespace: string): ParsedParam[] {
  const path = routePath(route)
  const pathSegs = path.split('/').filter(Boolean)
  const exampleSegs = (route.example ?? '')
    .replace(new RegExp(`^/${namespace}`), '')
    .split('/')
    .filter(Boolean)

  const params: ParsedParam[] = []
  pathSegs.forEach((seg, i) => {
    if (!seg.startsWith(':')) return
    const optional = seg.endsWith('?')
    const key = seg.slice(1, optional ? -1 : undefined)
    if (EXCLUDED_PARAMS.has(key)) return
    const meta = route.parameters?.[key]
    const metaObj = typeof meta === 'object' && meta !== null ? meta : undefined
    params.push({
      key,
      optional,
      placeholder: exampleSegs[i] ?? metaObj?.default ?? '',
      description: typeof meta === 'string' ? meta : metaObj?.description,
      defaultValue: metaObj?.default ?? null,
      options: metaObj?.options,
    })
  })
  return params
}

/** 把參數帶入 path，回傳 rsshub:// 完整位址（對應 regexpPathToPath 的簡化版） */
export function buildRouteUrl(namespace: string, route: RSSHubRoute, values: Record<string, string>): string {
  let path = routePath(route)
  // 未填的功能型 optional 參數直接移除
  for (const seg of path.split('/').filter((s) => s.startsWith(':'))) {
    const optional = seg.endsWith('?')
    const key = seg.slice(1, optional ? -1 : undefined)
    const v = (values[key] ?? '').trim()
    path = path.replace(seg, v)
  }
  path = path.replace(/\/{2,}/g, '/').replace(/\/+$/, '')
  return `rsshub://${namespace}${path}`
}
