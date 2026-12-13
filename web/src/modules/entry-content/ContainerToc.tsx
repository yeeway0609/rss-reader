// 照抄 Folo entry-content/accessories/ContainerToc + ui/markdown/components/{Toc,TocItem,hooks}
// + packages/components icons/Progress（CircleProgress）
// 差異：無 AI 區塊；scroll 容器與內文元素由 props 傳入（不走 provider）
import * as HoverCard from '@radix-ui/react-hover-card'
import { AnimatePresence, motion } from 'motion/react'
import { memo, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { Spring } from '@/constants/spring'
import { springScrollTo } from '@/lib/scroller'
import { useReadPercent, useScrollTracking, useTocItems, type ITocItem, type TocLayout } from './toc-hooks'

export { useTocLayout, type ITocItem, type TocLayout } from './toc-hooks'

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
