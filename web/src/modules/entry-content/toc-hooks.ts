import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

function throttle<T extends (...args: never[]) => void>(fn: T, wait: number) {
  let last = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  const wrapped = (...args: Parameters<T>) => {
    const now = Date.now()
    const remaining = wait - (now - last)
    if (remaining <= 0) {
      last = now
      fn(...args)
    } else if (!timer) {
      timer = setTimeout(() => {
        last = Date.now()
        timer = null
        fn(...args)
      }, remaining)
    }
  }
  wrapped.cancel = () => { if (timer) { clearTimeout(timer); timer = null } }
  return wrapped
}

function elementTopIn(el: HTMLElement, container: HTMLElement) {
  return el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
}

export interface ITocItem {
  depth: number
  title: string
  index: number
  $heading: HTMLHeadingElement
}

const isRendered = (el: Element | null) => !!el && el.getClientRects().length > 0

function visibleHeadings(root: HTMLElement): HTMLHeadingElement[] {
  return Array.from(root.querySelectorAll<HTMLHeadingElement>('h1, h2, h3, h4, h5, h6')).filter((el) => {
    if (!isRendered(el)) return false
    if (!el.hasAttribute('data-fl-translation')) return true
    const original = el.previousElementSibling
    return !(original?.hasAttribute('data-fl-original') && isRendered(original))
  })
}

export function useTocItems(markdownElement: HTMLElement | null) {
  const [$headings, setHeadings] = useState<HTMLHeadingElement[]>([])

  useEffect(() => {
    if (!markdownElement) {
      setHeadings([])
      return
    }
    const scan = () => setHeadings(visibleHeadings(markdownElement))
    scan()
    let frame = 0
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; scan() })
    })
    observer.observe(markdownElement, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [markdownElement])

  const toc: ITocItem[] = useMemo(
    () => $headings.map((el, idx) => ({
      depth: +el.tagName.slice(1),
      index: idx,
      title: el.textContent ?? '',
      $heading: el,
    })).filter((item) => item.title.trim()),
    [$headings],
  )

  const rootDepth = useMemo(
    () => (toc.length ? toc.reduce((d, cur) => Math.min(d, cur.depth), toc[0].depth) : 0),
    [toc],
  )

  return { toc, rootDepth }
}

export function useScrollTracking(toc: ITocItem[], scrollElement: HTMLElement | null, contentEl: HTMLElement | null) {
  const [currentScrollRange, setCurrentScrollRange] = useState<[number, number]>([-1, 0])
  const headingTopsRef = useRef<number[]>([])
  const [headingTopsVersion, setHeadingTopsVersion] = useState(0)
  const throttleRef = useRef<(ReturnType<typeof throttle>) | null>(null)

  useLayoutEffect(() => {
    if (!scrollElement || toc.length === 0) {
      headingTopsRef.current = []
      setHeadingTopsVersion((v) => v + 1)
      return
    }
    const measure = () => {
      headingTopsRef.current = toc.map(({ $heading }) => elementTopIn($heading, scrollElement))
      setHeadingTopsVersion((v) => v + 1)
    }
    measure()
    const ro = contentEl ? new ResizeObserver(measure) : null
    if (contentEl) ro!.observe(contentEl)
    return () => ro?.disconnect()
  }, [toc, scrollElement, contentEl])

  useEffect(() => {
    if (!scrollElement || toc.length === 0) return

    const handler = throttle(() => {
      const headingTops = headingTopsRef.current
      if (headingTops.length === 0) return
      const { scrollTop, scrollHeight, clientHeight } = scrollElement
      const activationLine = scrollTop + clientHeight / 3

      let activeIndex = -1
      for (let i = headingTops.length - 1; i >= 0; i--) {
        if (activationLine >= headingTops[i]) { activeIndex = i; break }
      }

      if (activeIndex === -1) {
        setCurrentScrollRange([-1, 0])
      } else if (activeIndex === headingTops.length - 1) {
        const total = scrollHeight - headingTops[activeIndex]
        const current = activationLine - headingTops[activeIndex]
        setCurrentScrollRange([activeIndex, Math.min(1, Math.max(0, total > 0 ? current / total : 0))])
      } else {
        const total = headingTops[activeIndex + 1] - headingTops[activeIndex]
        const current = activationLine - headingTops[activeIndex]
        setCurrentScrollRange([activeIndex, Math.min(1, Math.max(0, total > 0 ? current / total : 0))])
      }
    }, 100)

    throttleRef.current = handler
    handler()
    scrollElement.addEventListener('scroll', handler, { passive: true })
    return () => {
      scrollElement.removeEventListener('scroll', handler)
      handler.cancel()
    }
  }, [scrollElement, toc, headingTopsVersion])

  const handleScrollTo = useCallback((_i: number, $el: HTMLElement | null) => {
    $el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  return { currentScrollRange, handleScrollTo }
}

export function useReadPercent(scrollEl: HTMLElement | null) {
  const [scrollTop, setScrollTop] = useState(0)

  useEffect(() => {
    if (!scrollEl) return
    const handler = () => setScrollTop(scrollEl.scrollTop)
    handler()
    scrollEl.addEventListener('scroll', handler, { passive: true })
    return () => scrollEl.removeEventListener('scroll', handler)
  }, [scrollEl])

  return useMemo(() => {
    if (!scrollEl) return 0
    const scrollable = scrollEl.scrollHeight - scrollEl.clientHeight
    if (scrollable <= 0) return 100
    return Math.floor(Math.min(Math.max(0, (scrollTop / scrollable) * 100), 100)) || 0
  }, [scrollEl, scrollTop])
}

const MIN_GAP_FOR_FULL_TITLES = 250
const MIN_GAP_FOR_LINES = 156

export type TocLayout = 'edge' | 'line' | 'wide'

export function useTocLayout(scrollEl: HTMLElement | null, contentEl: HTMLElement | null): TocLayout {
  const [layout, setLayout] = useState<TocLayout>('edge')
  useEffect(() => {
    if (!scrollEl || !contentEl) {
      setLayout('edge')
      return
    }
    const measure = () => {
      const gap = (scrollEl.clientWidth - contentEl.offsetWidth) / 2
      setLayout(gap > MIN_GAP_FOR_FULL_TITLES ? 'wide' : gap >= MIN_GAP_FOR_LINES ? 'line' : 'edge')
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(scrollEl)
    ro.observe(contentEl)
    return () => ro.disconnect()
  }, [scrollEl, contentEl])
  return layout
}
