// 對應 Folo modules/settings/control.tsx：設定頁共用的列與區塊標題
import type { ReactNode } from 'react'

export function SettingRow({ label, description, children }: {
  label: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between gap-4">
        <label className="flex items-center gap-1 text-sm font-medium leading-none">{label}</label>
        <div className="shrink-0">{children}</div>
      </div>
      {description && (
        <small className="mt-1 block w-4/5 text-[13px] font-normal leading-snug text-text-secondary">
          {description}
        </small>
      )}
    </div>
  )
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="relative mb-4 mt-8 shrink-0 text-[13px] font-bold text-text/60 first:mt-0">
      {children}
    </div>
  )
}
