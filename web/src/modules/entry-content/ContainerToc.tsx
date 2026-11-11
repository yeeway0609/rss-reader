// 照抄 Folo entry-content/accessories/ContainerToc + ui/markdown/components/{Toc,TocItem,hooks}
// + packages/components icons/Progress（CircleProgress）
// 差異：無 AI 區塊；scroll 容器與內文元素由 props 傳入（不走 provider）
import * as HoverCard from '@radix-ui/react-hover-card'
import { AnimatePresence, motion } from 'motion/react'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { Spring } from '@/constants/spring'
import { springScrollTo } from '@/lib/scroller'

/* ---- CircleProgress（Folo packages/internal/components/src/icons/Progress.tsx） ---- */
function CircleProgress({ percent, size = 14, strokeWidth = 2 }: {
  percent: number
  size?: number
  strokeWidth?: number
}) {
  const normalized = Math.min(100, Math.max(0, percent))
  const radius = (size - strokeWidth) / 2
  const circumference = radius * 2 * Math.PI
  const offset = circumference - (normalized / 100) * circumference
  return (
    <svg width={size} height={size}>
      <circle
        cx={size / 2} cy={size / 2} r={radius} strokeLinecap="round" fill="none"
        stroke="var(--c-fill, rgb(120 120 128 / 0.2))" strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2} cy={size / 2} r={radius} strokeLinecap="round" fill="none"
        stroke="currentColor" strokeWidth={strokeWidth}
        strokeDasharray={circumference} strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset 0.3s' }}
      />
    </svg>
  )
}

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

function useTocItems(markdownElement: HTMLElement | null) {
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
function useScrollTracking(toc: ITocItem[], scrollElement: HTMLElement | null, contentEl: HTMLElement | null) {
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

/* ---- TocItem（line 變體：右側橫條；title-line 變體：完整標題文字，照 Folo TocItem.tsx） ---- */
const widthMap: Record<number, number> = { 1: 66, 2: 54, 3: 42, 4: 30, 5: 18, 6: 6 }

const TocItem = memo(({ heading, onClick, isScrollOut, range, variant = 'line', rootDepth = 1 }: {
  heading: ITocItem
  onClick: (i: number, $el: HTMLElement | null) => void
  isScrollOut: boolean
  range: number
  variant?: 'line' | 'title-line'
  rootDepth?: number
}) => {
  const { $heading, depth, index, title } = heading
  const isTitleLine = variant === 'title-line'
  return (
    <button
      type="button"
      data-index={index}
      className={cn('cursor-pointer', isTitleLine && 'relative flex w-full flex-col')}
      style={isTitleLine ? { paddingLeft: `${(depth - rootDepth) * 12}px` } : { lineHeight: '24px' }}
      data-depth={depth}
      onClick={(e) => { e.preventDefault(); onClick(index, $heading) }}
      title={title}
    >
      {isTitleLine && (
        <span
          className={cn(
            'w-full min-w-0 truncate text-left text-xs',
            range
              ? 'text-zinc-900 dark:text-zinc-300'
              : 'text-zinc-500 hover:text-zinc-500 dark:text-zinc-400 dark:hover:text-zinc-300',
          )}
        >
          {title}
        </span>
      )}
      <span
        style={{ width: widthMap[depth] }}
        data-active={!!range}
        className={cn(
          'relative inline-block overflow-hidden rounded-full duration-200',
          'bg-zinc-100 dark:bg-zinc-800/80',
          isScrollOut && 'bg-zinc-400/80 dark:bg-zinc-700',
          !!range && '!bg-zinc-400/50 dark:!bg-zinc-600',
          isTitleLine
            ? cn('my-1 h-1 bg-transparent dark:bg-transparent', range ? 'mb-3' : 'mb-0.5')
            : 'h-1.5 hover:!bg-zinc-400 dark:hover:!bg-zinc-600',
        )}
      >
        <span
          className="absolute inset-y-0 left-0 z-[1] ml-[-12px] rounded-full bg-zinc-600 duration-75 ease-linear dark:bg-zinc-400"
          style={{ width: `calc(${range * 100}% + 12px)` }}
        />
      </span>
    </button>
  )
})

/* ---- 完整標題清單（Folo TocHoverCard 內的 ul 內容；側邊浮出卡片共用） ---- */
function TocTitleList({ toc, rootDepth, activeIndex, onClick }: {
  toc: ITocItem[]
  rootDepth: number
  activeIndex: number
  onClick: (i: number, $el: HTMLElement | null) => void
}) {
  return toc.map((heading, index) => (
    <li
      key={`${heading.title}-${index}`}
      className="flex w-full items-center"
      style={{ paddingLeft: `${(heading.depth - rootDepth) * 12}px` }}
    >
      <button
        type="button"
        className={cn(
          'group flex w-full cursor-pointer justify-between py-1',
          index === activeIndex ? 'text-accent' : '',
        )}
        onClick={() => onClick(index, heading.$heading)}
      >
        <span className="max-w-[50ch] select-none truncate text-left duration-200 group-hover:text-accent/80">
          {heading.title}
        </span>
        <span className="ml-4 select-none text-[8px] opacity-50">H{heading.depth}</span>
      </button>
    </li>
  ))
}

/* ---- Toc：窄空間用 hover 浮出卡片（Folo TocHoverCard）、寬空間直接列標題（Folo TocContainer） ---- */
function Toc({ contentEl, scrollEl, wide, className }: {
  contentEl: HTMLElement | null
  scrollEl: HTMLElement | null
  /** 右側空間夠寬時直接列出完整標題文字（照 Folo Toc.tsx 的 title-line variant） */
  wide?: boolean
  className?: string
}) {
  const { toc, rootDepth } = useTocItems(contentEl)
  const { currentScrollRange, handleScrollTo } = useScrollTracking(toc, scrollEl, contentEl)
  const [hoverShow, setHoverShow] = useState(false)

  if (toc.length === 0) return null

  // 進場動畫（對應 Folo ContainerToc 的 animate-in fade-in-0 slide-in-from-bottom-12）
  const enterMotion = {
    initial: { opacity: 0, y: 48 },
    animate: { opacity: 1, y: 0 },
    transition: Spring.presets.smooth,
  } as const

  if (wide) {
    return (
      <motion.div
        {...enterMotion}
        className={cn(
          'group relative flex w-[200px] flex-col overflow-auto px-2 opacity-60 duration-200 scrollbar-none hover:opacity-100',
          className,
        )}
      >
        {toc.map((heading, index) => (
          <TocItem
            key={`${heading.title}-${index}`}
            variant="title-line"
            rootDepth={rootDepth}
            heading={heading}
            onClick={handleScrollTo}
            isScrollOut={index < currentScrollRange[0]}
            range={index === currentScrollRange[0] ? currentScrollRange[1] : 0}
          />
        ))}
      </motion.div>
    )
  }

  return (
    <motion.div {...enterMotion} className="flex grow flex-col scroll-smooth px-2 scrollbar-none">
      <HoverCard.Root openDelay={100} open={hoverShow} onOpenChange={setHoverShow}>
        <HoverCard.Trigger asChild>
          <div className={cn('group flex flex-col items-end overflow-auto opacity-60 duration-200 scrollbar-none hover:opacity-100', className)}>
            {toc.map((heading, index) => (
              <TocItem
                key={`${heading.title}-${index}`}
                heading={heading}
                onClick={handleScrollTo}
                isScrollOut={index < currentScrollRange[0]}
                range={index === currentScrollRange[0] ? currentScrollRange[1] : 0}
              />
            ))}
          </div>
        </HoverCard.Trigger>
        <HoverCard.Portal forceMount>
          <div>
            <AnimatePresence>
              {hoverShow && (
                <HoverCard.Content side="left" align="start" asChild>
                  <motion.ul
                    initial={{ opacity: 0, x: 110 }}
                    animate={{ opacity: 1, x: 100 }}
                    exit={{ opacity: 0, x: 110, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.5, type: 'spring' }}
                    className={cn(
                      'relative z-10 -mt-1 rounded-xl border border-border',
                      'px-3 py-1 text-xs',
                      'menu-surface backdrop-blur-2xl',
                      'max-h-[calc(100svh-4rem)] overflow-auto scrollbar-none',
                    )}
                  >
                    <TocTitleList
                      toc={toc}
                      rootDepth={rootDepth}
                      activeIndex={currentScrollRange[0]}
                      onClick={handleScrollTo}
                    />
                  </motion.ul>
                </HoverCard.Content>
              )}
            </AnimatePresence>
          </div>
        </HoverCard.Portal>
      </HoverCard.Root>
    </motion.div>
  )
}

/* ---- 閱讀進度 + 回頂部（Folo BackTopIndicator，去掉 Ask AI） ---- */
function useReadPercent(scrollEl: HTMLElement | null) {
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

const BackTopIndicator = memo(({ scrollEl, className }: {
  scrollEl: HTMLElement | null
  className?: string
}) => {
  const { t } = useTranslation()
  const readPercent = useReadPercent(scrollEl)
  return (
    <span className={cn('mt-2 flex grow flex-col px-2 font-sans text-sm text-gray-800 dark:text-neutral-300', className)}>
      <div className="flex items-center gap-2 tabular-nums">
        <CircleProgress percent={readPercent} size={14} strokeWidth={2} />
        <span>{readPercent}%</span>
      </div>
      <button
        type="button"
        // 對應 Folo BackTopIndicator：spring 動畫捲回頂端
        onClick={() => { if (scrollEl) springScrollTo(0, scrollEl) }}
        className={cn(
          'mt-1 flex flex-nowrap items-center gap-2 opacity-50 transition-opacity duration-500 hover:opacity-100',
          readPercent > 10 ? '' : 'pointer-events-none opacity-0',
        )}
      >
        <span className="icon-[mingcute--arrow-up-circle-line] size-4" />
        <span className="whitespace-nowrap">{t('lite.reader.back_to_top')}</span>
      </button>
    </span>
  )
})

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

/* ---- ContainerToc：貼在內文容器右外側，sticky 跟隨捲動 ---- */
export const ContainerToc = memo(({ contentEl, scrollEl, layout }: {
  contentEl: HTMLElement | null
  scrollEl: HTMLElement | null
  layout: TocLayout
}) => {
  if (layout === 'edge') return null
  const wide = layout === 'wide'

  return (
    <div
      className={cn(
        'group absolute top-0 h-full',
        wide ? 'right-[-230px] w-[200px]' : 'right-[-130px] w-[100px]',
      )}
    >
      {/* 對應 Folo accessories/ContainerToc.tsx:115-128：TOC 在上、閱讀進度在下 */}
      <div className="sticky top-10">
        <Toc
          contentEl={contentEl}
          scrollEl={scrollEl}
          wide={wide}
          className="max-h-[calc(100vh-180px)]"
        />
        <BackTopIndicator scrollEl={scrollEl} className="mt-4" />
      </div>
    </div>
  )
})

/* ---- EdgeToc：panel 太窄放不下目錄時，滑鼠移到 panel 右緣 32px 內浮出標題卡 ----
 * 用 window pointermove 判斷位置而不是蓋一層感應區，才不會擋到右緣的捲軸 */
const EDGE_ZONE = 32

export const EdgeToc = memo(({ contentEl, scrollEl }: {
  contentEl: HTMLElement | null
  scrollEl: HTMLElement | null
}) => {
  const { toc, rootDepth } = useTocItems(contentEl)
  const { currentScrollRange, handleScrollTo } = useScrollTracking(toc, scrollEl, contentEl)
  const [inZone, setInZone] = useState(false)
  const [overCard, setOverCard] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!scrollEl || toc.length === 0) return
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const r = scrollEl.getBoundingClientRect()
      setInZone(e.clientX <= r.right && e.clientX >= r.right - EDGE_ZONE && e.clientY >= r.top && e.clientY <= r.bottom)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      setInZone(false)
    }
  }, [scrollEl, toc.length])

  // 開啟即時、關閉延遲一點，從感應區移進卡片的途中不會閃掉
  useEffect(() => {
    if (inZone || overCard) {
      setOpen(true)
      return
    }
    const timer = setTimeout(() => setOpen(false), 200)
    return () => clearTimeout(timer)
  }, [inZone, overCard])

  if (toc.length === 0) return null

  return (
    <AnimatePresence>
      {open && (
        <motion.ul
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 16, transition: { duration: 0.1 } }}
          transition={Spring.presets.smooth}
          onPointerEnter={() => setOverCard(true)}
          onPointerLeave={() => setOverCard(false)}
          className={cn(
            'absolute right-3 top-[calc(3.25rem+1rem)] z-20 w-max min-w-40 max-w-[min(280px,calc(100%-2rem))] rounded-xl border border-border',
            'px-3 py-1 text-xs',
            'menu-surface backdrop-blur-2xl',
            'max-h-[calc(100%-3.25rem-2rem)] overflow-auto scrollbar-none',
          )}
        >
          <TocTitleList
            toc={toc}
            rootDepth={rootDepth}
            activeIndex={currentScrollRange[0]}
            onClick={handleScrollTo}
          />
        </motion.ul>
      )}
    </AnimatePresence>
  )
})
