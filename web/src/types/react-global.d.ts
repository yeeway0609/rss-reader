// 照抄 Folo packages/internal/types/react-global.d.ts（元件庫共用的環境型別）
import type { FC, PropsWithChildren, ReactNode, Ref } from 'react'

declare global {
  export type Component<P = object> = FC<ComponentType & P>
  export type ComponentType<P = object> = {
    className?: string
  } & PropsWithChildren &
    P
  export type ComponentWithRef<P = object, R = unknown> = FC<ComponentType<P> & { ref?: Ref<R> }>
  export type Nullable<T> = T | null | undefined
  export type ReactChildren = { children?: ReactNode }
}

export {}
