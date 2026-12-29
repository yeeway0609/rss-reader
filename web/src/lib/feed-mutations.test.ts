import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { addFeed, deleteFeeds, updateFeeds } from './feed-mutations'

const setup = () => {
  const qc = new QueryClient()
  qc.setQueryData(['feeds'], [])
  return { qc, stale: () => qc.getQueryState(['feeds'])!.isInvalidated }
}

afterEach(() => vi.restoreAllMocks())

describe('訂閱源的寫入', () => {
  it('updateFeeds 每個都送，成功後重抓', async () => {
    const update = vi.spyOn(api, 'updateFeed').mockResolvedValue({ ok: true })
    const { qc, stale } = setup()
    await updateFeeds(qc, [1, 2], { folder: 'Tech' })
    expect(update.mock.calls).toEqual([[1, { folder: 'Tech' }], [2, { folder: 'Tech' }]])
    expect(stale()).toBe(true)
  })

  it.each([
    ['updateFeed', (qc: QueryClient) => updateFeeds(qc, [1, 2, 3], { folder: 'Tech' })],
    ['deleteFeed', (qc: QueryClient) => deleteFeeds(qc, [1, 2, 3])],
  ] as const)('%s 部分失敗：其餘照送、丟出錯誤，仍然重抓', async (method, run) => {
    const spy = vi.spyOn(api, method).mockImplementation((id: number) =>
      id === 1 ? Promise.reject(new Error('boom')) : Promise.resolve({ ok: true }))
    const { qc, stale } = setup()
    await expect(run(qc)).rejects.toThrow('boom')
    expect(spy).toHaveBeenCalledTimes(3)
    expect(stale()).toBe(true)
  })

  it('addFeed 成功後重抓', async () => {
    vi.spyOn(api, 'addFeed').mockResolvedValue({ ok: true, id: 1 })
    const { qc, stale } = setup()
    await addFeed(qc, { url: 'https://a.example/rss', title: 'A', group: 'Articles' })
    expect(stale()).toBe(true)
  })
})
