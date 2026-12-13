import { describe, expect, it } from 'vitest'
import { buildRouteUrl, parseRouteParams, type RSSHubRoute } from './rsshub-data'

const route: RSSHubRoute = {
  path: '/user/:id/:type?/:routeParams?',
  name: 'User',
  example: '/twitter/user/elonmusk/media',
  parameters: {
    id: 'Username',
    type: { description: 'Type', default: 'all', options: [{ label: 'Media', value: 'media' }] },
    routeParams: 'extra',
  },
}

describe('parseRouteParams', () => {
  it('抽出參數、對位取得範例值，排除功能型參數', () => {
    expect(parseRouteParams(route, 'twitter')).toEqual([
      { key: 'id', optional: false, placeholder: 'elonmusk', description: 'Username', defaultValue: null, options: undefined },
      { key: 'type', optional: true, placeholder: 'media', description: 'Type', defaultValue: 'all', options: [{ label: 'Media', value: 'media' }] },
    ])
  })

  it('path 是陣列時用第一個', () => {
    expect(parseRouteParams({ ...route, path: ['/a/:x', '/b/:y'], example: '/twitter/a/1' }, 'twitter').map((p) => p.key)).toEqual(['x'])
  })
})

describe('buildRouteUrl', () => {
  it('帶入參數，沒填的 optional 段落拿掉', () => {
    expect(buildRouteUrl('twitter', route, { id: ' jack ' })).toBe('rsshub://twitter/user/jack')
    expect(buildRouteUrl('twitter', route, { id: 'jack', type: 'media' })).toBe('rsshub://twitter/user/jack/media')
  })
})
