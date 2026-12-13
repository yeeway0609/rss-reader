/**
 * 觸控板手勢一次最多翻一張：embla 放手後選到的 slide 若離起點超過一張，回傳應改去的那張；
 * 沒超過（或方向對不上）回傳 null，維持 embla 的決定。
 * loop 開著，所以沿拖動方向繞環計算距離。forward＝往下一張（內容往左移）。
 */
export function clampToOneStep(start: number, selected: number, count: number, forward: boolean): number | null {
  if (count < 2) return null
  const steps = forward ? (selected - start + count) % count : (start - selected + count) % count
  if (steps <= 1) return null
  return forward ? (start + 1) % count : (start - 1 + count) % count
}
