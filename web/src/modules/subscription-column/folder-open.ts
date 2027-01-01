import { useCallback, useSyncExternalStore } from 'react'
import type { ViewName } from '@/constants/views'

let openFolders = new Set<string>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const keyOf = (view: ViewName, folder: string) => `${view}\u0000${folder}`

function setFolderOpen(key: string, open: boolean) {
  if (openFolders.has(key) === open) return
  openFolders = new Set(openFolders)
  if (open) openFolders.add(key)
  else openFolders.delete(key)
  for (const listener of listeners) listener()
}

export function useFolderOpen(view: ViewName, folder: string) {
  const key = keyOf(view, folder)
  const open = useSyncExternalStore(subscribe, () => openFolders.has(key))
  const setOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setFolderOpen(key, typeof next === 'function' ? next(openFolders.has(key)) : next)
  }, [key])
  return [open, setOpen] as const
}
