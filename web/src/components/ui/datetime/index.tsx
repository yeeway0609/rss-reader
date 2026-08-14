import { useSettings } from '../../../atoms/settings'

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
  return (
    <time dateTime={new Date(date).toISOString()} title={formatAbsoluteTime(date)}>
      {settings.dateFormat === 'absolute' ? formatAbsoluteTime(date) : formatRelativeTime(date)}
    </time>
  )
}
