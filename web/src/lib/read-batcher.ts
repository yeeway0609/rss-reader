// 滾動即標已讀的批次器（Folo batchMarkRead + READ_MARK_BATCH_WINDOW）：
// 短時間內捲過的文章湊成一批送出。送出失敗會把這批放回佇列，之後再試；
// 不然畫面上已經標成已讀（快取先改了），伺服器卻沒存，而且永遠不會重送

export const BATCH_WINDOW_MS = 500
export const RETRY_DELAYS_MS = [2_000, 10_000, 30_000]

export function createReadBatcher(send: (ids: number[]) => Promise<unknown>, onFlush: () => void) {
  const queue = new Set<number>()
  /** 已經排進佇列或送出成功的，避免重複送 */
  const sent = new Set<number>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let failures = 0

  const schedule = (delay: number) => {
    if (timer || !queue.size) return
    timer = setTimeout(flush, delay)
  }
  function flush() {
    timer = null
    const batch = [...queue]
    queue.clear()
    send(batch).then(
      () => {
        failures = 0
        onFlush()
        schedule(BATCH_WINDOW_MS)
      },
      () => {
        for (const id of batch) queue.add(id)
        // 退避重試；用完次數就停，留在佇列裡等下一次有新文章捲過時一起送
        const delay = RETRY_DELAYS_MS[failures++]
        if (delay !== undefined) schedule(delay)
      },
    )
  }

  return {
    add(ids: number[]) {
      for (const id of ids) if (!sent.has(id)) { queue.add(id); sent.add(id) }
      if (queue.size) schedule(BATCH_WINDOW_MS)
    },
  }
}
