import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { invalidateFeedData, isManuallyUnread, sendAutoRead, setEntryState } from './entry-state'

describe('invalidateFeedData', () => {
  it('只讓訂閱源／文章類的快取過期，翻譯、全文、設定不動', async () => {
    const qc = new QueryClient()
    const keys = [['feeds'], ['entries', { view: 'articles' }], ['entry', 1], ['data-stats'],
      ['translation', 1, 'raw', 'zh-TW'], ['readability', 1], ['settings'], ['rsshub-ns', 'github']]
    for (const k of keys) qc.setQueryData(k, 'x')
    await invalidateFeedData(qc)
    const stale = keys.filter((k) => qc.getQueryState(k)?.isInvalidated).map((k) => k[0])
    expect(stale).toEqual(['feeds', 'entries', 'entry', 'data-stats'])
  })
})

describe('已讀／未讀的寫入順序', () => {
  afterEach(() => { vi.restoreAllMocks() })
  const ok = { ok: true }

  it('還沒送出的自動標已讀，不會蓋掉手動標回的未讀', async () => {
    vi.spyOn(api, 'setState').mockResolvedValue(ok)
    const batch = vi.spyOn(api, 'markReadBatch').mockResolvedValue({ ok: true, changed: 1 })
    const unread = setEntryState(new QueryClient(), 101, { read: false })
    await sendAutoRead([101, 102])
    await unread
    expect(batch).toHaveBeenCalledExactlyOnceWith([102])
    await sendAutoRead([101])
    expect(batch).toHaveBeenCalledOnce()
  })

  it('前一個寫入還沒回應時，後一個先等著', async () => {
    let reply!: (value: typeof ok) => void
    const first = new Promise<typeof ok>((resolve) => { reply = resolve })
    const send = vi.spyOn(api, 'setState').mockReturnValueOnce(first).mockResolvedValue(ok)
    const qc = new QueryClient()
    const read = setEntryState(qc, 103, { read: true })
    const unread = setEntryState(qc, 103, { read: false })
    await new Promise((r) => setTimeout(r))
    expect(send).toHaveBeenCalledExactlyOnceWith(103, { read: true })
    reply(ok)
    await Promise.all([read, unread])
    expect(send).toHaveBeenLastCalledWith(103, { read: false })
    expect(isManuallyUnread(103)).toBe(true)
  })

  it('標為未讀失敗時不留記號，自動標已讀照常送，後面的寫入也不會卡住', async () => {
    vi.spyOn(api, 'setState').mockRejectedValue(new Error('offline'))
    const batch = vi.spyOn(api, 'markReadBatch').mockResolvedValue({ ok: true, changed: 1 })
    const unread = setEntryState(new QueryClient(), 104, { read: false })
    const auto = sendAutoRead([104])
    await expect(unread).rejects.toThrow('offline')
    await auto
    expect(isManuallyUnread(104)).toBe(false)
    expect(batch).toHaveBeenCalledExactlyOnceWith([104])
  })
  it('連續標兩次未讀、第一次失敗：第二次存好後，自動標已讀仍不會蓋掉', async () => {
    vi.spyOn(api, 'setState').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(ok)
    const batch = vi.spyOn(api, 'markReadBatch').mockResolvedValue({ ok: true, changed: 1 })
    const qc = new QueryClient()
    const first = setEntryState(qc, 105, { read: false })
    const second = setEntryState(qc, 105, { read: false })
    const auto = sendAutoRead([105])
    await expect(first).rejects.toThrow('offline')
    await Promise.all([second, auto])
    expect(batch).not.toHaveBeenCalled()
  })

  it('連續標兩次未讀都失敗：不留記號', async () => {
    vi.spyOn(api, 'setState').mockRejectedValue(new Error('offline'))
    const qc = new QueryClient()
    await Promise.allSettled([setEntryState(qc, 106, { read: false }), setEntryState(qc, 106, { read: false })])
    expect(isManuallyUnread(106)).toBe(false)
  })
})
