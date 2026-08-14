// 對應 Folo modules/feed/feed-icon.tsx：favicon → 字母漸層 fallback
import { useState } from 'react'
import clsx from 'clsx'

// Folo 用自家 icons.folo.is 代理；這裡沿用同一服務（公開端點），失敗時退回字母頭像
function faviconSrc(siteUrl: string | null | undefined): string | null {
  if (!siteUrl) return null
  try {
    const { host } = new URL(siteUrl)
    return `https://icons.folo.is/${host}`
  } catch {
    return null
  }
}

// getBackgroundGradient 的簡化版：由字串雜湊出色相
function gradientFor(text: string): string {
  let hash = 0
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  const hue = Math.abs(hash) % 360
  return `linear-gradient(to top, hsl(${hue} 70% 45%) 0%, hsl(${hue} 72% 62%) 99%, hsl(${hue} 75% 80%) 100%)`
}

const borderRadius = (size: number) => {
  if (size <= 24) return 'rounded-sm'
  if (size <= 32) return 'rounded-md'
  if (size <= 48) return 'rounded-lg'
  return 'rounded-xl'
}

interface Props {
  title: string
  siteUrl: string | null | undefined
  size?: number
  className?: string
  noMargin?: boolean
}

export function FeedIcon({ title, siteUrl, size = 20, className, noMargin }: Props) {
  const [failed, setFailed] = useState(false)
  const src = faviconSrc(siteUrl)
  const style = { width: size, height: size }

  if (!src || failed) {
    return (
      <span
        style={{ ...style, backgroundImage: gradientFor(title || '?') }}
        className={clsx('flex shrink-0 select-none items-center justify-center rounded-sm text-white', !noMargin && 'mr-2', className)}
      >
        <span style={{ fontSize: size / 2 }}>{title?.[0] ?? '?'}</span>
      </span>
    )
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      style={style}
      onError={() => setFailed(true)}
      className={clsx('shrink-0 select-none object-cover', borderRadius(size), !noMargin && 'mr-2', className)}
    />
  )
}
