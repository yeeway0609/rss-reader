// 照抄 Folo ui/marquee/index.tsx（hover 才捲動的標題跑馬燈）
import type { PropsWithChildren } from 'react'
import { useCallback, useRef, useState } from 'react'
import type { MarqueeProps } from 'react-fast-marquee'
import MarqueeImport from 'react-fast-marquee'

// react-fast-marquee 只有 CJS 版本。web 是 "type": "module"，Vite 8（Rolldown）照 Node 的規則
// 處理 CJS 的 default import，拿到的是整個 module.exports（{ default: Marquee }）而不是元件
const Marquee = (MarqueeImport as unknown as { default?: typeof MarqueeImport }).default ?? MarqueeImport

export const TitleMarquee = ({
  children,
  speed = 30,
  className,
  // 解構掉 play 避免外部覆蓋 hover 行為（同 Folo）
  play: _,
  ...rest
}: PropsWithChildren &
  MarqueeProps & {
    className?: string
  }) => {
  const [hovered, setHovered] = useState(false)
  const [pause, setPause] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const $wrapper = useRef<HTMLDivElement>(null)

  return (
    <div
      className={className}
      ref={$wrapper}
      onMouseEnter={useCallback(() => {
        const $container = ref.current
        if (!$container) return
        const $child = $container.querySelector('.rfm-child')
        if (!$child) return
        const canScroll = $child.clientWidth > $container.clientWidth
        if (!canScroll) return
        setHovered(true)
      }, [])}
      onMouseLeave={useCallback(() => {
        setHovered(false)
        const $container = ref.current
        if (!$container) return
        const marqueeChildren = Array.from($container.children) as HTMLElement[]
        // Force a reflow on marquee child nodes to reset animation
        marqueeChildren.forEach((marquee: HTMLElement) => {
          marquee.style.animation = 'none'
          void marquee.offsetHeight
          marquee.style.animation = ''
        })
      }, [])}
    >
      <Marquee
        className="overflow-hidden"
        play={hovered && !pause}
        ref={ref}
        speed={speed}
        gradient={false}
        {...rest}
        onCycleComplete={useCallback(() => {
          setPause(true)
          setTimeout(() => setPause(false), 1000)
        }, [])}
      >
        {children}
        {'    '}
      </Marquee>
    </div>
  )
}
