// MingCute（開源版，Apache 2.0）via Iconify tailwind plugin。
// 對應 Folo 的 i-mgc-*-cute-*（Cute Pro 為 MingCute 衍生集，語意同名）。
// 注意：class 名必須是完整字面值，Tailwind 靜態掃描才偵測得到。
import clsx from 'clsx'

type P = { className?: string }

const make = (iconClass: string) =>
  function Icon({ className }: P) {
    return <span className={clsx(iconClass, 'shrink-0 align-[-0.125em]', className)} />
  }

export const PaperIcon = make('icon-[mingcute--paper-fill]')            // i-mgc-paper-cute-fi
export const ThoughtIcon = make('icon-[mingcute--message-4-fill]')      // 社群媒體 tab（使用者指定 message-4-fill）
export const PicIcon = make('icon-[mingcute--pic-fill]')                // i-mgc-pic-cute-fi
export const StarIcon = make('icon-[mingcute--star-fill]')              // i-mgc-star-cute-fi
export const StarOutlineIcon = make('icon-[mingcute--star-line]')       // i-mgc-star-cute-re
export const AddIcon = make('icon-[mingcute--add-line]')                // i-mgc-add-cute-re
export const RightIcon = make('icon-[mingcute--right-fill]')            // i-mgc-right-cute-fi
export const RoundIcon = make('icon-[mingcute--round-fill]')            // i-mgc-round-cute-fi
export const RoundOutlineIcon = make('icon-[mingcute--round-line]')     // i-mgc-round-cute-re
export const CheckCircleIcon = make('icon-[mingcute--check-circle-line]')
export const CheckCircleFillIcon = make('icon-[mingcute--check-circle-fill]')
export const RefreshIcon = make('icon-[mingcute--refresh-2-line]')
export const WorldIcon = make('icon-[mingcute--world-2-line]')          // i-mgc-world-2-cute-re
export const CloseIcon = make('icon-[mingcute--close-line]')            // i-mingcute-close-line
export const UserIcon = make('icon-[mingcute--user-3-line]')            // i-mgc-user-3-cute-re
export const CalendarIcon = make('icon-[mingcute--calendar-time-add-line]') // i-mgc-calendar-time-add-cute-re
export const ArrowDownIcon = make('icon-[mingcute--arrow-to-down-line]')    // i-mingcute-arrow-to-down-line
export const SadIcon = make('icon-[mingcute--sad-line]')                // i-mgc-sad-cute-re
export const WarningIcon = make('icon-[mingcute--warning-fill]')
export const ExternalLinkIcon = make('icon-[mingcute--external-link-line]')
export const SettingsIcon = make('icon-[mingcute--settings-3-line]')
export const DownIcon = make('icon-[mingcute--down-line]')
export const PaletteIcon = make('icon-[mingcute--palette-line]')
export const SettingsGearIcon = make('icon-[mingcute--settings-7-line]')
export const CheckIcon = make('icon-[mingcute--check-line]')
export const DocumentIcon = make('icon-[mingcute--document-line]')
export const DocumentFillIcon = make('icon-[mingcute--document-fill]')
export const LeftIcon = make('icon-[mingcute--left-line]')
export const RightArrowIcon = make('icon-[mingcute--right-line]')
export const SearchIcon = make('icon-[mingcute--search-2-line]')        // i-mgc-search-2-cute-re
export const RssIcon = make('icon-[mingcute--rss-fill]')                // i-mgc-rss-cute-fi

// Folo 官方 logo，取自 RSSNext/Folo apps/desktop/layer/renderer/public/icon.svg（與 favicon 同一張）
export function FoloLogo({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={clsx('shrink-0', className)}>
      <path fill="#ff5c00" d="M5.382 0h13.236A5.37 5.37 0 0 1 24 5.383v13.235A5.37 5.37 0 0 1 18.618 24H5.382A5.37 5.37 0 0 1 0 18.618V5.383A5.37 5.37 0 0 1 5.382.001Z" />
      <path fill="#fff" d="M13.269 17.31a1.813 1.813 0 1 0-3.626.002 1.813 1.813 0 0 0 3.626-.002m-.535-6.527H7.213a1.813 1.813 0 1 0 0 3.624h5.521a1.813 1.813 0 1 0 0-3.624m4.417-4.712H8.87a1.813 1.813 0 1 0 0 3.625h8.283a1.813 1.813 0 1 0 0-3.624z" />
    </svg>
  )
}
