import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createReadBatcher } from './read-batcher'

describe('createReadBatcher', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('同一個視窗內的 id 合併成一批，重複的不再送', async () => {
    const send = vi.fn<(ids: number[]) => Promise<unknown>>().mockResolvedValue(undefined)
    const onFlush = vi.fn<() => void>()
    const b = createReadBatcher(send, onFlush)
    b.add([1, 2])
    b.add([2, 3])
    await vi.advanceTimersByTimeAsync(500)
    expect(send).toHaveBeenCalledExactlyOnceWith([1, 2, 3])
    expect(onFlush).toHaveBeenCalledOnce()
    b.add([1, 3])
    await vi.advanceTimersByTimeAsync(5_000)
    expect(send).toHaveBeenCalledOnce()
  })

  it('送出失敗會放回佇列重試，成功後才算數', async () => {
    const send = vi.fn<(ids: number[]) => Promise<unknown>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const onFlush = vi.fn<() => void>()
    const b = createReadBatcher(send, onFlush)
    b.add([7])
    await vi.advanceTimersByTimeAsync(500)
    expect(send).toHaveBeenCalledTimes(1)
    expect(onFlush).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(send).toHaveBeenLastCalledWith([7])
    expect(onFlush).toHaveBeenCalledOnce()
  })

  it('重試用完就停，之後有新的 id 時連同舊的一起送', async () => {
    const send = vi.fn<(ids: number[]) => Promise<unknown>>().mockRejectedValue(new Error('down'))
    const b = createReadBatcher(send, () => {})
    b.add([1])
    await vi.advanceTimersByTimeAsync(60_000)
    const calls = send.mock.calls.length
    expect(calls).toBe(4) // 第一次 + 3 次重試
    await vi.advanceTimersByTimeAsync(600_000)
    expect(send).toHaveBeenCalledTimes(calls)
    send.mockResolvedValue(undefined)
    b.add([2])
    await vi.advanceTimersByTimeAsync(500)
    expect(send).toHaveBeenLastCalledWith([1, 2])
  })
})
