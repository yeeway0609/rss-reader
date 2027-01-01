import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterAll, beforeAll } from 'vitest'
import { setEntryState } from '@/lib/entry-state'
import { BATCH_WINDOW_MS, RETRY_DELAYS_MS } from '@/lib/read-batcher'
import { useEntriesFeed } from '@/modules/entry-column/useEntriesFeed'

export interface Budget {
  scrollsOfA: number
  scrollsOfOther: number
  manualChanges: number
  disconnects: number
}

const dataDir = mkdtempSync(join(tmpdir(), 'verify-read-state-'))
let app: { request: (url: string, init?: RequestInit) => Promise<Response> }
let db: { prepare: (sql: string) => { run: (...a: unknown[]) => { lastInsertRowid: number }; get: (...a: unknown[]) => Record<string, number> } }
let feedId: number

const realSetTimeout = globalThis.setTimeout
const realClearTimeout = globalThis.clearTimeout
const MAX_BATCH_DELAY = Math.max(BATCH_WINDOW_MS, ...RETRY_DELAYS_MS)
let timers = new Map<number, () => void>()
let timerSeq = 1e9

interface Pending {
  name: string
  ids: number[]
  isChoice: boolean
  handle: () => Promise<Response>
  response?: Response
  resolve: (r: Response) => void
  reject: (e: Error) => void
}
let pending: Pending[] = []

beforeAll(async () => {
  process.env.DATA_DIR = dataDir
  const src = process.env.SERVER_SRC
  ;({ app } = await import(`${src}app.js`))
  ;({ db } = await import(`${src}db.js`))
  db.prepare('PRAGMA synchronous = OFF').run()
  feedId = Number(db.prepare("INSERT INTO feeds (url, title, group_name) VALUES ('https://f.example/rss', 'F', 'Articles')").run().lastInsertRowid)

  globalThis.setTimeout = ((fn: () => void, ms = 0, ...args: unknown[]) => {
    if (ms <= 0) return realSetTimeout(fn, ms, ...args)
    const id = timerSeq++
    if (ms <= MAX_BATCH_DELAY) timers.set(id, fn)
    return id
  }) as unknown as typeof setTimeout
  globalThis.clearTimeout = ((id: number) => {
    if (!timers.delete(id)) realClearTimeout(id)
  }) as unknown as typeof clearTimeout
  globalThis.setInterval = (() => timerSeq++) as unknown as typeof setInterval

  globalThis.fetch = ((url: string, init?: RequestInit) => {
    if (!init?.method || init.method === 'GET') return app.request(url, init)
    return new Promise<Response>((resolve, reject) => {
      const body = JSON.parse(String(init.body)) as { ids?: number[]; read?: boolean }
      const ids = body.ids ?? [Number(url.match(/entries\/(\d+)\/state/)?.[1])]
      const isChoice = !body.ids
      const name = !isChoice ? '批次標已讀' : body.read ? '「標為已讀」' : '「標為未讀」'
      pending.push({ name, isChoice, ids, handle: () => app.request(url, init), resolve, reject })
    })
  }) as typeof fetch
})
afterAll(() => {
  globalThis.setTimeout = realSetTimeout
  rmSync(dataDir, { recursive: true, force: true })
})

const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r)) }

export type Overlap = '沒有重疊' | '跟自動標已讀重疊' | '跟前一次手動變更重疊'
interface Step { label: string; run: () => void | Promise<void> }

async function startRun(budget: Budget) {
  timers = new Map()
  pending = []
  db.prepare('DELETE FROM entries').run()
  const insert = (guid: string, at: number) => Number(db.prepare(
    "INSERT INTO entries (feed_id, guid, title, content, published_at) VALUES (?, ?, ?, '', ?)",
  ).run(feedId, guid, guid, at).lastInsertRowid)
  const a = insert('A', 3000)
  const others = Array.from({ length: budget.scrollsOfOther + 1 }, (_, i) => insert(`other${i}`, 2000 - i))

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let feed!: ReturnType<typeof useEntriesFeed>
  const selection = { view: 'Articles' } as const
  const Probe = () => {
    feed = useEntriesFeed({ selection, unreadOnly: false, oldestFirst: false })
    return null
  }
  const root = createRoot(document.createElement('div'))
  root.render(createElement(QueryClientProvider, { client: queryClient }, createElement(Probe)))
  for (let i = 0; i < 200 && !feed?.entries.length; i++) await settle()
  if (!feed?.entries.length) throw new Error('列表沒有載入：檢查程式本身壞了，不是已讀狀態的 bug')

  const left = { ...budget }
  let choice: { read: boolean; saved: boolean; overlap: Overlap } | null = null
  let autoPending = false
  let unsettledChoices = 0

  const shownRead = () => {
    const [[, data]] = queryClient.getQueriesData<{ pages: { id: number; read: number }[][] }>({ queryKey: ['entries'] })
    return data!.pages.flat().find((e) => e.id === a)!.read === 1
  }
  const savedRead = () => db.prepare('SELECT read FROM entries WHERE id = ?').get(a).read === 1

  const choose = (read: boolean) => () => {
    left.manualChanges--
    const mine = {
      read,
      saved: false,
      overlap: (unsettledChoices ? '跟前一次手動變更重疊'
        : autoPending ? '跟自動標已讀重疊' : '沒有重疊') as Overlap,
    }
    choice = mine
    unsettledChoices++
    setEntryState(queryClient, a, { read })
      .then(() => { mine.saved = true }, () => {})
      .finally(() => { unsettledChoices-- })
  }

  const steps = (): Step[] => {
    const out: Step[] = []
    if (left.scrollsOfA && !shownRead()) out.push({
      label: '文章 A 捲過頂端，畫面自動標成已讀',
      run: () => {
        left.scrollsOfA--
        feed.markScrolledPast([a])
        if (!shownRead()) return
        autoPending = true
        if (choice && !choice.saved && choice.overlap === '沒有重疊') choice.overlap = '跟自動標已讀重疊'
      },
    })
    if (left.scrollsOfOther) out.push({
      label: '另一篇文章捲過頂端',
      run: () => feed.markScrolledPast([others[--left.scrollsOfOther]]),
    })
    if (left.manualChanges) out.push(
      { label: '使用者把 A 標為未讀', run: choose(false) },
      { label: '使用者打開 A（標為已讀）', run: choose(true) },
    )
    for (const [id, fn] of timers) out.push({
      label: '批次計時器到期，送出批次標已讀',
      run: () => { timers.delete(id); fn() },
    })
    for (const p of pending) {
      const drop = () => { pending = pending.filter((x) => x !== p) }
      const fail = () => {
        left.disconnects--
        drop()
        p.reject(new TypeError('Failed to fetch'))
      }
      if (!p.response) {
        out.push({ label: `伺服器處理${p.name}`, run: async () => { p.response = await p.handle() } })
        if (left.disconnects) out.push({ label: `${p.name}斷線，沒到伺服器`, run: fail })
      } else {
        out.push({
          label: `${p.name}的成功回應回到瀏覽器`,
          run: () => {
            drop()
            if (!p.isChoice && p.ids.includes(a)) autoPending = false
            p.resolve(p.response!)
          },
        })
        if (left.disconnects) out.push({ label: `${p.name}的回應在路上斷線`, run: fail })
      }
    }
    return out
  }

  return {
    steps,
    shownRead,
    savedRead,
    choice: () => choice,
    async recover() {
      left.disconnects = 0
      feed.markScrolledPast([others.at(-1)!])
      for (let i = 0; i < 100; i++) {
        const step = steps().find((s) => /計時器|伺服器處理|成功回應/.test(s.label))
        if (!step) return
        await step.run()
        await settle()
      }
      throw new Error('網路恢復後請求一直送不完')
    },
    async stop() {
      while (pending.length) {
        const rest = pending
        pending = []
        for (const p of rest) p.reject(new TypeError('run stopped'))
        await settle()
      }
      root.unmount()
      queryClient.clear()
    },
  }
}
export type Run = Awaited<ReturnType<typeof startRun>>

export async function explore(budget: Budget, check: (run: Run, atEnd: boolean) => string | null | Promise<string | null>) {
  const shortest = new Map<string, string[]>()
  const todo: { pick: number; label: string }[][] = [[]]
  let runs = 0
  while (todo.length) {
    const prefix = todo.pop()!
    const run = await startRun(budget)
    const taken: { pick: number; label: string }[] = []
    const trace: string[] = []
    runs++
    for (;;) {
      const steps = run.steps()
      const violated = await check(run, !steps.length)
      if (violated) {
        if (trace.length < (shortest.get(violated)?.length ?? Infinity)) shortest.set(violated, trace)
        break
      }
      if (!steps.length) break
      const planned = prefix[taken.length]
      const pick = planned?.pick ?? 0
      if (planned && steps[pick]?.label !== planned.label) throw new Error('同一段順序重播的結果不同：檢查程式本身壞了，不是已讀狀態的 bug')
      if (taken.length >= prefix.length) for (let i = 1; i < steps.length; i++) todo.push([...taken, { pick: i, label: steps[i].label }])
      taken.push({ pick, label: steps[pick].label })
      trace.push(steps[pick].label)
      await steps[pick].run()
      await settle()
    }
    await run.stop()
  }
  return { runs, shortest }
}

export const story = (trace: string[] | undefined, end: string) =>
  trace && `\n${trace.map((s, i) => `  ${i + 1}. ${s}`).join('\n')}\n  結果：${end}\n`

export const overlapWhenUnreadWasLost = (run: Run) => {
  const c = run.choice()
  return c && !c.read && c.saved && (run.savedRead() || run.shownRead()) ? c.overlap : null
}
export const UNREAD_LOST = 'App 已確認存成未讀，資料庫或畫面卻是已讀'
