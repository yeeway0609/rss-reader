export function scrollRangeIntoView(scrollEl: HTMLElement, start: number, end: number, padding = 8) {
  const top = scrollEl.scrollTop
  const bottom = top + scrollEl.clientHeight
  if (start - padding < top) scrollEl.scrollTo({ top: Math.max(0, start - padding) })
  else if (end + padding > bottom) scrollEl.scrollTo({ top: end + padding - scrollEl.clientHeight })
}

export function scrollElementIntoView(scrollEl: HTMLElement, el: HTMLElement, padding = 8) {
  const start = el.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop
  scrollRangeIntoView(scrollEl, start, start + el.offsetHeight, padding)
}
