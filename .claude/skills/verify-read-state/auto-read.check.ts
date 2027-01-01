import { expect, it } from 'vitest'
import { RETRY_DELAYS_MS } from '@/lib/read-batcher'
import { explore, story, type Budget } from './explore'

const BUDGETS: Budget[] = [
  { scrollsOfA: 1, scrollsOfOther: 0, manualChanges: 0, disconnects: RETRY_DELAYS_MS.length + 1 },
  { scrollsOfA: 1, scrollsOfOther: 1, manualChanges: 0, disconnects: 2 },
]

it.each(BUDGETS)('R1 自動標的已讀不會弄丟：網路恢復後，畫面上已讀的資料庫也是已讀（最多斷線 $disconnects 次）', async (budget) => {
  const { runs, shortest } = await explore(budget, async (run, atEnd) => {
    if (!atEnd) return null
    await run.recover()
    return run.shownRead() && !run.savedRead() ? 'lost' : null
  })
  console.log(`只有捲動：跑過 ${runs} 種順序`)
  expect(story(shortest.get('lost'), '網路恢復後，畫面是已讀，資料庫還是未讀')).toBeUndefined()
  expect(runs).toBeGreaterThan(10)
})
