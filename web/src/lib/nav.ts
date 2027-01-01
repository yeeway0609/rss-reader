import type { EntrySummary } from '@/api'
import type { ViewName } from '@/constants/views'

export const nav = {
  entries: [] as EntrySummary[],
  selectedId: null as number | null,
  selectEntry: (_id: number) => {},
  closeEntry: () => {},
  setView: (_view: ViewName) => {},
  readerEl: null as HTMLElement | null,
  listEl: null as HTMLElement | null,
  overlayCount: 0,
  get overlayOpen() {
    return this.overlayCount > 0
  },
}
