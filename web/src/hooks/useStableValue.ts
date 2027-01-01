import { useRef } from 'react'

export function useStableValue<T>(value: T): T {
  const ref = useRef({ key: JSON.stringify(value), value })
  const key = JSON.stringify(value)
  if (ref.current.key !== key) ref.current = { key, value }
  return ref.current.value
}
