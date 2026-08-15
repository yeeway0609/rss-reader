import { useSyncExternalStore } from 'react'
import { useSettings } from '../../../atoms/settings'

/* 全域每分鐘一次的 tick：讓「剛剛／N 分鐘前」會自己更新，又不必每個實例各開 timer */
let tick = 0
const tickListeners = new Set<() => void>()
setInterval(() => {
  tick++
  tickListeners.forEach((fn) => fn())
}, 60_000)
const subscribeTick = (fn: () => void) => {
  tickListeners.add(fn)
  return () => { tickListeners.delete(fn) }
}
const useMinuteTick = () => useSyncExternalStore(subscribeTick, () => tick, () => 0)

export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts
  const m = Math.floor(diff / 60000)
  if (m < 1) return '剛剛'
  if (m < 60) return `${m} 分鐘前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小時前`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d} 天前`
  return new Date(ts).toLocaleDateString('zh-TW', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatAbsoluteTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-TW', {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

export function RelativeTime({ date }: { date: number }) {
  const { settings } = useSettings()
  useMinuteTick()
  return (
    <time dateTime={new Date(date).toISOString()} title={formatAbsoluteTime(date)}>
      {settings.dateFormat === 'absolute' ? formatAbsoluteTime(date) : formatRelativeTime(date)}
    </time>
  )
}
