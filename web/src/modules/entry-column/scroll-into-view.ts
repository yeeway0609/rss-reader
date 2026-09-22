/* 用鍵盤（←/→、j/k）切換文章時，把選中的項目帶進視野。
 * 對應 Folo list.tsx 在 navigateEntry 後呼叫 virtualizer.scrollToIndex 的行為。
 *
 * 只在項目「沒完整露出」時才捲：滑鼠點選的項目本來就看得見，所以不會造成畫面跳動。 */

/** start/end 是項目上下緣在捲動容器內容座標中的位置 */
export function scrollRangeIntoView(scrollEl: HTMLElement, start: number, end: number, padding = 8) {
  const top = scrollEl.scrollTop
  const bottom = top + scrollEl.clientHeight
  if (start - padding < top) scrollEl.scrollTo({ top: Math.max(0, start - padding) })
  else if (end + padding > bottom) scrollEl.scrollTo({ top: end + padding - scrollEl.clientHeight })
}

/** 已掛載的節點版本：量 rect 換算成內容座標，不必知道容器有幾層 padding／offsetParent 是誰 */
export function scrollElementIntoView(scrollEl: HTMLElement, el: HTMLElement, padding = 8) {
  const start = el.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop
  scrollRangeIntoView(scrollEl, start, start + el.offsetHeight, padding)
}
