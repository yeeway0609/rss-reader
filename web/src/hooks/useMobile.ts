import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 767px)'

let mql: MediaQueryList | null = null
const getMql = () => (mql ??= window.matchMedia(QUERY))

function subscribe(onChange: () => void) {
  const mql = getMql()
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}

export const isMobile = () => getMql().matches

export function useMobile() {
  return useSyncExternalStore(subscribe, isMobile)
}
