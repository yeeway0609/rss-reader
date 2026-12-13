import { describe, expect, it } from 'vitest'
import { clampToOneStep } from './swipe-step'

describe('clampToOneStep', () => {
  it('翻一張以內維持原決定', () => {
    expect(clampToOneStep(0, 0, 5, true)).toBeNull()
    expect(clampToOneStep(0, 1, 5, true)).toBeNull()
    expect(clampToOneStep(2, 1, 5, false)).toBeNull()
  })

  it('往後跳多張時只前進一張', () => {
    expect(clampToOneStep(0, 3, 5, true)).toBe(1)
  })

  it('往前跳多張時只後退一張', () => {
    expect(clampToOneStep(3, 0, 5, false)).toBe(2)
  })

  it('loop 繞環', () => {
    expect(clampToOneStep(4, 1, 5, true)).toBe(0)
    expect(clampToOneStep(0, 3, 5, false)).toBe(4)
    expect(clampToOneStep(4, 0, 5, true)).toBeNull()
  })

  it('少於兩張不處理', () => {
    expect(clampToOneStep(0, 0, 1, true)).toBeNull()
  })
})
