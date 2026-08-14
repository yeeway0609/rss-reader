// 分類頁的平台資料：只保留目前訂閱有在用的平台（Twitter / Threads / Pixiv）
// 結構仿 Folo 的 RSSHubRouteDeclaration（packages/internal/models/src/rsshub.ts）
export interface RouteParam {
  key: string
  optional?: boolean
  placeholder: string
  description?: string
}

export interface RouteDef {
  path: string
  name: string
  example: string
  params: RouteParam[]
}

export interface PlatformDef {
  namespace: string
  name: string
  url: string
  categories: string[]
  routes: RouteDef[]
}

export const platforms: PlatformDef[] = [
  {
    namespace: 'twitter',
    name: 'X (Twitter)',
    url: 'x.com',
    categories: ['社群媒體'],
    routes: [
      {
        path: '/user/:id',
        name: '用戶時間線',
        example: 'rsshub://twitter/user/DIYgod',
        params: [{ key: 'id', placeholder: 'DIYgod', description: '用戶名（@ 後面的 handle）' }],
      },
      {
        path: '/keyword/:keyword',
        name: '關鍵字搜尋',
        example: 'rsshub://twitter/keyword/rsshub',
        params: [{ key: 'keyword', placeholder: 'rsshub' }],
      },
      {
        path: '/likes/:id',
        name: '用戶喜歡',
        example: 'rsshub://twitter/likes/DIYgod',
        params: [{ key: 'id', placeholder: 'DIYgod', description: '需要實例設定 auth token 才可用' }],
      },
    ],
  },
  {
    namespace: 'threads',
    name: 'Threads',
    url: 'threads.net',
    categories: ['社群媒體'],
    routes: [
      {
        path: '/:user',
        name: '用戶貼文',
        example: 'rsshub://threads/zuck',
        params: [{ key: 'user', placeholder: 'zuck', description: '用戶名（不含 @）' }],
      },
    ],
  },
  {
    namespace: 'pixiv',
    name: 'Pixiv',
    url: 'pixiv.net',
    categories: ['圖片'],
    routes: [
      {
        path: '/user/:id',
        name: '用戶作品',
        example: 'rsshub://pixiv/user/11',
        params: [{ key: 'id', placeholder: '11', description: '用戶 id（個人頁網址 users/ 後的數字）；需實例設定 PIXIV_REFRESHTOKEN' }],
      },
      {
        path: '/user/bookmarks/:id',
        name: '用戶收藏',
        example: 'rsshub://pixiv/user/bookmarks/11',
        params: [{ key: 'id', placeholder: '11' }],
      },
      {
        path: '/ranking/:mode?',
        name: '排行榜',
        example: 'rsshub://pixiv/ranking/day',
        params: [{ key: 'mode', optional: true, placeholder: 'day', description: 'day / week / month，可留空（預設 day）' }],
      },
    ],
  },
]

/** 把路由參數帶入 path，回傳 rsshub:// 完整位址 */
export function buildRouteUrl(platform: PlatformDef, route: RouteDef, values: Record<string, string>): string {
  let path = route.path
  for (const p of route.params) {
    const v = (values[p.key] ?? '').trim()
    path = path.replace(`:${p.key}?`, v).replace(`:${p.key}`, v)
  }
  path = path.replace(/\/+$/, '') // 移除留空 optional 參數殘留的尾斜線
  return `rsshub://${platform.namespace}${path}`
}
