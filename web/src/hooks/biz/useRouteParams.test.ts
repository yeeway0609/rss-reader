import { describe, expect, it } from 'vitest'
import type { Feed } from '@/api'
import { domainOf, paramsToSelection, parseView, selectionToPath } from './useRouteParams'

const feed = (overrides: Partial<Feed>): Feed => ({
  id: 1, url: 'https://a.example/rss', title: 'A', htmlUrl: null, image: null, group: 'Articles', folder: null,
  lastFetchedAt: null, lastError: null, autoReadability: 0, autoTranslate: 0, kind: 'rss', unread: 0,
  ...overrides,
} as Feed)

describe('parseView', () => {
  it.each([
    [undefined, 'Articles'],
    ['social-media', 'SocialMedia'],
    ['PICTURES', 'Pictures'],
    ['view-1', 'SocialMedia'],
    ['2', 'Pictures'],
    ['view-9', 'Articles'],
    ['nonsense', 'Articles'],
  ])('%s → %s', (input, view) => {
    expect(parseView(input)).toBe(view)
  })
})

describe('selectionToPath ↔ paramsToSelection', () => {
  it.each([
    [{ view: 'Articles' as const }, undefined, '/timeline/articles/all'],
    [{ view: 'Pictures' as const, starred: true }, undefined, '/timeline/pictures/collections'],
    [{ view: 'SocialMedia' as const, feedId: 42 }, 7, '/timeline/social-media/42/7'],
    [{ view: 'Articles' as const, folder: 'A/B 100%' }, undefined, '/timeline/articles/folder-A%2FB%20100%25'],
  ])('%j', (sel, entryId, path) => {
    expect(selectionToPath(sel, entryId)).toBe(path)
  })

  it('資料夾名稱含 % 也不會解碼失敗（useParams 已經解碼過）', () => {
    const feeds = [feed({ folder: '100% 好讀' })]
    expect(paramsToSelection({ timelineId: 'articles', feedId: 'folder-100% 好讀' }, feeds))
      .toEqual({ view: 'Articles', folder: '100% 好讀' })
  })

  it('自動分組（依網域）的資料夾換算成 feed id 清單，只看同一個視圖', () => {
    const feeds = [
      feed({ id: 1, htmlUrl: 'https://www.github.com/a' }),
      feed({ id: 2, url: 'https://blog.github.com/rss' }),
      feed({ id: 3, url: 'https://github.com/rss', group: 'Pictures' }),
      feed({ id: 4, url: 'https://github.com/x', folder: 'Real' }),
    ]
    expect(paramsToSelection({ timelineId: 'articles', feedId: 'folder-github' }, feeds))
      .toEqual({ view: 'Articles', folder: 'github', feedIds: [1, 2] })
  })

  it.each([
    [{ timelineId: 'articles', feedId: 'collections' }, { view: 'Articles', starred: true }],
    [{ timelineId: 'articles', feedId: '12' }, { view: 'Articles', feedId: 12 }],
    [{ timelineId: 'articles', feedId: 'abc' }, { view: 'Articles' }],
    [{ timelineId: 'articles', feedId: '-3' }, { view: 'Articles' }],
    [{}, { view: 'Articles' }],
  ])('%j', (params, sel) => {
    expect(paramsToSelection(params, [])).toEqual(sel)
  })
})

describe('domainOf', () => {
  it.each([
    [{ htmlUrl: 'https://www.github.com' }, 'github'],
    [{ htmlUrl: 'https://blog.example.co' }, 'example'],
    [{ htmlUrl: null, url: 'https://localhost/rss' }, 'localhost'],
    [{ htmlUrl: null, url: 'not a url' }, null],
  ])('%j → %s', (overrides, domain) => {
    expect(domainOf(feed(overrides))).toBe(domain)
  })
})
