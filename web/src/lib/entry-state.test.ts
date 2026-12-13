import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { invalidateFeedData } from './entry-state'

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
