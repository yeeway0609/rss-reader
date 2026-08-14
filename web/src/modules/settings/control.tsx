// 對應 Folo modules/settings/control.tsx：設定頁共用的列與區塊標題
import type { ReactNode } from 'react'

export function SettingRow({ label, description, children }: {
  label: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="min-w-0">
        <div className="text-sm">{label}</div>
        {description && <div className="mt-0.5 text-xs text-text-tertiary">{description}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <div className="mb-1 mt-4 text-xs font-semibold text-text-secondary first:mt-0">{children}</div>
}
