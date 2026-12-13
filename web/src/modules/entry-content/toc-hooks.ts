// 目錄用的 hooks：標題掃描、捲動追蹤、閱讀進度與目錄擺法
// 照抄 Folo ui/markdown/components/hooks（ContainerToc.tsx 的顯示元件共用）
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

/* ---- 小工具 ---- */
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

/** 元素相對 scroll 容器內容頂端的位置 */
function elementTopIn(el: HTMLElement, container: HTMLElement) {
  return el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
}

export interface ITocItem {
  depth: number
  title: string
  index: number
  $heading: HTMLHeadingElement
}

/* ---- useTocItems（Folo hooks.tsx） ---- */
/** 被 CSS 藏起來的元素（display: none）沒有 client rect，位置算不出來、也捲不過去 */
const isRendered = (el: Element | null) => !!el && el.getClientRects().length > 0

/* 翻譯後的內文每個標題後面會多一個譯文標題（.fl-translation，見 server/src/translate.js）。
 * 只收畫面上看得到的：雙語對照時用原文標題（譯文那個略過，免得每個標題出現兩次），
 * 只顯示譯文時原文被藏起來，改用譯文標題 */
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
    // 切換「只顯示譯文」只改內文的 class、不重新掛載；串流翻譯會陸續插入譯文標題。兩者都要重新抓標題，
    // 一個 frame 內的多次變動只掃一次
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

/* ---- useScrollTracking（Folo hooks.tsx，追蹤目前標題與該段進度） ---- */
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
    // 圖片載入、程式碼高亮替換、調整字級/內文寬度都會位移標題，內容尺寸一變就重新量測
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
    // scrollIntoView 交給瀏覽器捲動所有可捲祖先，最可靠；偏移用 scroll-margin-top（見內文 prose-headings:scroll-mt-6；header 在捲動區外，只需留一點空隙）
    $el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  return { currentScrollRange, handleScrollTo }
}

/* ---- useReadPercent：閱讀進度百分比（BackTopIndicator 用） ---- */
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

/* ---- 目錄擺法：依內文右側剩餘空間決定 ----
 * wide：>250px，直接列完整標題（Folo TocContainer）
 * line：放得下 100px 寬的橫條目錄（Folo 預設）
 * edge：放不下，改成滑鼠靠近 panel 右緣才浮出（Folo 沒有，Folo 是直接藏起來） */
export type TocLayout = 'edge' | 'line' | 'wide'

export function useTocLayout(scrollEl: HTMLElement | null, contentEl: HTMLElement | null): TocLayout {
  const [layout, setLayout] = useState<TocLayout>('edge')
  useEffect(() => {
    if (!scrollEl || !contentEl) {
      setLayout('edge')
      return
    }
    const measure = () => {
      // 內文外框有 px-4，目錄定位在外框 right-[-130px]，再留 10px 捲軸
      const gap = (scrollEl.clientWidth - contentEl.offsetWidth) / 2
      setLayout(gap > 250 ? 'wide' : gap >= 156 ? 'line' : 'edge')
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(scrollEl)
    ro.observe(contentEl)
    return () => ro.disconnect()
  }, [scrollEl, contentEl])
  return layout
}
