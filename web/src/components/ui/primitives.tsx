import { useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { CloseIcon } from '../icons'

/* ---- Modal ---- */
export function Modal({ title, onClose, children, wide }: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6" onClick={onClose}>
      <div
        className={clsx(
          'flex max-h-[85vh] w-full flex-col overflow-hidden rounded-lg border border-border bg-background shadow-2xl',
          wide ? 'max-w-2xl' : 'max-w-md',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
          <span className="text-sm font-bold">{title}</span>
          <button onClick={onClose} className="flex size-7 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover">
            <CloseIcon className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  )
}

/* ---- 設定列 ---- */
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

/* ---- Switch（Folo 風格膠囊開關） ---- */
export function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative h-6 w-10 rounded-full transition-colors duration-200',
        checked ? 'bg-accent' : 'bg-fill',
      )}
    >
      <span
        className={clsx(
          'absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200',
          checked ? 'translate-x-[18px]' : 'translate-x-0.5',
        )}
      />
    </button>
  )
}

export function Select<T extends string>({ value, options, onChange }: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="rounded-md border border-border bg-background px-2 py-1 text-sm"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}

/* ---- 右鍵選單 ---- */
export interface MenuItem {
  label: string
  danger?: boolean
  onClick: () => void
}

export function useContextMenu() {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  const open = (e: React.MouseEvent, items: MenuItem[]) => {
    e.preventDefault()
    e.stopPropagation()
    setMenu({ x: e.clientX, y: e.clientY, items })
  }
  const element = menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />
  return { open, element }
}

function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = () => onClose()
    window.addEventListener('click', close)
    window.addEventListener('contextmenu', close)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('contextmenu', close)
      window.removeEventListener('blur', close)
    }
  }, [onClose])

  const style: React.CSSProperties = {
    left: Math.min(x, window.innerWidth - 180),
    top: Math.min(y, window.innerHeight - items.length * 36 - 16),
  }
  return (
    <div
      ref={ref}
      style={style}
      className="fixed z-[60] min-w-40 rounded-lg border border-border bg-background p-1 shadow-xl"
      onClick={(e) => e.stopPropagation()}
    >
      {items.map((item) => (
        <button
          key={item.label}
          onClick={() => { item.onClick(); onClose() }}
          className={clsx(
            'flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-item-hover',
            item.danger && 'text-red-500',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
