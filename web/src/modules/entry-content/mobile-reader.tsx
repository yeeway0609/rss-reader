import { useEffect, useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useSettings } from '@/atoms/settings'
import { DropdownMenu, type MenuItem } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { nav } from '@/lib/nav'
import { useReaderActions, type ReaderControls } from './reader-actions'

const MAIN_ACTIONS = ['markRead', 'star', 'readability', 'translate', 'translationOnly']
const HIDDEN_ACTIONS = ['markUnread']

export function MobileEntryHeader({ controls, hidden }: { controls: ReaderControls; hidden: boolean }) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const resolve = useReaderActions(controls)
  const { entry, onClose } = controls

  const moreItems: MenuItem[] = [...new Set([...settings.toolbarMain, ...settings.toolbarMore])]
    .filter((id) => !MAIN_ACTIONS.includes(id) && !HIDDEN_ACTIONS.includes(id))
    .map(resolve)
    .filter((a) => !!a)
    .map((a) => ({ label: a.label, icon: a.icon, danger: a.danger, onClick: a.run }))

  return (
    <nav
      className={cn(
        'absolute inset-x-0 top-0 z-10 box-content flex h-[3.25rem] items-center gap-1 bg-background px-1 pt-(--mobile-top-inset)',
        'transition-transform duration-200',
        hidden && '-translate-y-full',
      )}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label={t('words.back', { ns: 'common' })}
        className="center size-10 shrink-0 rounded-full text-text-secondary active:bg-item-hover"
      >
        <span className="icon-[mingcute--left-line] size-6" />
      </button>
      <span className="min-w-0 flex-1 truncate text-sm text-text-secondary">{entry?.feedTitle}</span>
      {entry && <div className="flex shrink-0 items-center text-text-secondary">
        {MAIN_ACTIONS.map((id) => {
          const a = resolve(id)
          if (!a) return null
          return (
            <button
              key={id}
              type="button"
              aria-label={a.tooltip}
              onClick={a.run}
              className="center size-10 rounded-md text-xl active:bg-item-hover"
            >
              {typeof a.icon === 'string' ? <span className={cn(a.icon, 'size-4')} /> : a.icon}
            </button>
          )
        })}
        {moreItems.length > 0 && (
          <DropdownMenu items={moreItems}>
            <button
              type="button"
              aria-label={t('customizeToolbar.more_actions.title', { ns: 'settings', defaultValue: '更多操作' })}
              className="center size-10 rounded-md active:bg-item-hover"
            >
              <span className="icon-[mingcute--more-1-line] size-4" />
            </button>
          </DropdownMenu>
        )}
      </div>}
    </nav>
  )
}

/** 離螢幕左右邊緣這麼近開始的觸控不接手，留給系統手勢（iOS 邊緣滑動返回／前進） */
const EDGE_GUARD = 24
const LOCK_DISTANCE = 10
const TRIGGER_DISTANCE = 72
const FLICK_SPEED_PX_PER_MS = 0.5
const OUT_MS = 180

function inHorizontalScroller(target: EventTarget | null, root: HTMLElement) {
  for (let el = target instanceof Element ? target : null; el && el !== root; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const ox = getComputedStyle(el).overflowX
      if (ox === 'auto' || ox === 'scroll') return true
    }
  }
  return false
}

function neighbors() {
  const idx = nav.entries.findIndex((e) => e.id === nav.selectedId)
  if (idx < 0) return { prev: undefined, next: undefined }
  return { prev: idx > 0 ? nav.entries[idx - 1] : undefined, next: nav.entries[idx + 1] }
}

export function useEntrySwipe(el: HTMLElement | null, entryId: number, enabled: boolean) {
  useEffect(() => {
    if (!el || !enabled) return
    let start: { x: number; y: number; t: number } | null = null
    let axis: 'x' | 'y' | null = null
    let dx = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const setX = (x: number, animate: boolean, opacity = 1) => {
      el.style.transition = animate ? `transform ${OUT_MS}ms ease-out, opacity ${OUT_MS}ms ease-out` : ''
      el.style.transform = x ? `translateX(${x}px)` : ''
      el.style.opacity = opacity === 1 ? '' : String(opacity)
    }

    const onStart = (e: TouchEvent) => {
      start = null
      if (e.touches.length !== 1 || nav.overlayOpen || timer) return
      const t = e.touches[0]
      if (t.clientX < EDGE_GUARD || t.clientX > window.innerWidth - EDGE_GUARD) return
      if (inHorizontalScroller(e.target, el)) return
      start = { x: t.clientX, y: t.clientY, t: e.timeStamp }
      axis = null
      dx = 0
    }
    const onMove = (e: TouchEvent) => {
      if (!start) return
      const t = e.touches[0]
      const mx = t.clientX - start.x
      const my = t.clientY - start.y
      if (!axis) {
        if (Math.hypot(mx, my) < LOCK_DISTANCE) return
        axis = Math.abs(mx) > Math.abs(my) * 1.5 ? 'x' : 'y'
        if (axis === 'y' || window.getSelection()?.toString()) { start = null; return }
      }
      e.preventDefault()
      dx = mx
      const { prev, next } = neighbors()
      setX((mx > 0 ? prev : next) ? mx : mx * 0.2, false)
    }
    const onEnd = (e: TouchEvent) => {
      if (!start || axis !== 'x') { start = null; return }
      const speed = Math.abs(dx) / Math.max(1, e.timeStamp - start.t)
      start = null
      const { prev, next } = neighbors()
      const target = dx > 0 ? prev : next
      if (target && (Math.abs(dx) > TRIGGER_DISTANCE || (Math.abs(dx) > 30 && speed > FLICK_SPEED_PX_PER_MS))) {
        setX(Math.sign(dx) * el.clientWidth * 0.5, true, 0)
        timer = setTimeout(() => {
          timer = undefined
          nav.selectEntry(target.id)
        }, OUT_MS)
      } else {
        setX(0, true)
      }
    }
    const onCancel = () => {
      if (start && axis === 'x') setX(0, true)
      start = null
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onCancel)
    return () => {
      clearTimeout(timer)
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onCancel)
      setX(0, false)
    }
  }, [el, enabled])

  useLayoutEffect(() => {
    if (!el) return
    el.style.transition = ''
    el.style.transform = ''
    el.style.opacity = ''
  }, [el, entryId])
}
