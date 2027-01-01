export const BATCH_WINDOW_MS = 500
export const RETRY_DELAYS_MS = [2_000, 10_000, 30_000]

export function createReadBatcher(send: (ids: number[]) => Promise<unknown>, onFlush: () => void) {
  const queue = new Set<number>()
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
