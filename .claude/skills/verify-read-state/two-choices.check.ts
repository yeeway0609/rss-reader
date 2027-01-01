import { beforeAll, describe, expect, it } from 'vitest'
import { explore, story, overlapWhenUnreadWasLost, UNREAD_LOST, type Overlap } from './explore'

const BUDGET = { scrollsOfA: 2, scrollsOfOther: 0, manualChanges: 2, disconnects: 1 }

describe('手動改兩次，最多斷線一次', () => {
  let result: Awaited<ReturnType<typeof explore>>
  beforeAll(async () => {
    result = await explore(BUDGET, overlapWhenUnreadWasLost)
    console.log(`手動改兩次：跑過 ${result.runs} 種順序`)
  })
  const counterexample = (overlap: Overlap) => story(result.shortest.get(overlap), UNREAD_LOST)

  it('有跑到足夠多的順序', () => {
    expect(result.runs).toBeGreaterThan(100)
  })
  it('U1 標回未讀後維持未讀：沒有其他變更跟它重疊', () => {
    expect(counterexample('沒有重疊')).toBeUndefined()
  })
  it('U2 標回未讀後維持未讀：同一篇的自動標已讀還沒結束', () => {
    expect(counterexample('跟自動標已讀重疊')).toBeUndefined()
  })
  it('U3 標回未讀後維持未讀：同一篇的前一次手動變更還沒結束', () => {
    expect(counterexample('跟前一次手動變更重疊')).toBeUndefined()
  })
})
