import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { useStableValue } from './useStableValue'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('內容相同的新物件沿用舊參照，內容變了才換', () => {
  const seen: unknown[] = []
  const Probe = ({ value }: { value: object }) => { seen.push(useStableValue(value)); return null }
  const root = createRoot(document.createElement('div'))
  const a = { view: 'Articles', feedId: 1 }
  act(() => root.render(createElement(Probe, { value: a })))
  act(() => root.render(createElement(Probe, { value: { view: 'Articles', feedId: 1 } })))
  const b = { view: 'Articles', feedId: 2 }
  act(() => root.render(createElement(Probe, { value: b })))
  expect(seen[0]).toBe(a)
  expect(seen[1]).toBe(a)
  expect(seen[2]).toBe(b)
  act(() => root.unmount())
})
