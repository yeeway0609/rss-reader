import { useSyncExternalStore } from 'react'
import { useSettings } from '@/atoms/settings'
import i18next from '@/i18n'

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
  if (m < 1) return i18next.t('lite.ui.time.just_now', { ns: 'common' })
  if (m < 60) return i18next.t('lite.ui.time.minutes_ago', { ns: 'common', count: m })
  const h = Math.floor(m / 60)
  if (h < 24) return i18next.t('lite.ui.time.hours_ago', { ns: 'common', count: h })
  const d = Math.floor(h / 24)
  if (d < 30) return i18next.t('lite.ui.time.days_ago', { ns: 'common', count: d })
  return new Date(ts).toLocaleDateString(i18next.language, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatAbsoluteTime(ts: number): string {
  return new Date(ts).toLocaleString(i18next.language, {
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
