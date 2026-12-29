// MingCute 開源版（Apache 2.0）；Folo 用的 MingCute Pro 不可散布。
// class 名必須是完整字面值，Tailwind 靜態掃描才偵測得到
import clsx from 'clsx'

type P = { className?: string }

const make = (iconClass: string) =>
  function Icon({ className }: P) {
    return <span className={clsx(iconClass, 'shrink-0 align-[-0.125em]', className)} />
  }

export const PaperIcon = make('icon-[mingcute--paper-fill]')
export const ThoughtIcon = make('icon-[mingcute--message-4-fill]')
export const PicIcon = make('icon-[mingcute--pic-fill]')
export const StarIcon = make('icon-[mingcute--star-fill]')
export const StarOutlineIcon = make('icon-[mingcute--star-line]')
export const AddIcon = make('icon-[mingcute--add-line]')
export const RightIcon = make('icon-[mingcute--right-fill]')
export const RoundIcon = make('icon-[mingcute--round-fill]')
export const RoundOutlineIcon = make('icon-[mingcute--round-line]')
export const CheckCircleIcon = make('icon-[mingcute--check-circle-line]')
export const CheckCircleFillIcon = make('icon-[mingcute--check-circle-fill]')
export const RefreshIcon = make('icon-[mingcute--refresh-2-line]')
export const CloseIcon = make('icon-[mingcute--close-line]')
export const UserIcon = make('icon-[mingcute--user-3-line]')
export const CalendarIcon = make('icon-[mingcute--calendar-time-add-line]')
export const ArrowDownIcon = make('icon-[mingcute--arrow-to-down-line]')
export const SadIcon = make('icon-[mingcute--sad-line]')
export const WarningIcon = make('icon-[mingcute--warning-fill]')
export const ExternalLinkIcon = make('icon-[mingcute--external-link-line]')
export const SettingsIcon = make('icon-[mingcute--settings-3-line]')
export const PaletteIcon = make('icon-[mingcute--palette-line]')
export const SettingsGearIcon = make('icon-[mingcute--settings-7-line]')
export const CheckIcon = make('icon-[mingcute--check-line]')
export const DocumentIcon = make('icon-[mingcute--document-line]')
export const DocumentFillIcon = make('icon-[mingcute--document-fill]')
export const LeftIcon = make('icon-[mingcute--left-line]')
export const RightArrowIcon = make('icon-[mingcute--right-line]')
export const SearchIcon = make('icon-[mingcute--search-2-line]')
export const RssIcon = make('icon-[mingcute--rss-fill]')

export function Logo({ className }: P) {
  return <img src="/logo.svg" alt="" aria-hidden draggable={false} className={clsx('shrink-0', className)} />
}
