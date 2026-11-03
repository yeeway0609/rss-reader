// 快捷鍵總覽（? 呼出），版型照 Folo modules/modal/ShortcutModalContent.tsx＋SettingShortcuts.tsx：
// w-[60ch] 視窗、每分類一張 rounded-md border 卡片、h-9 列 + 奇數列斑馬紋。
// 清單內容對照實際行為（modules/app-layout/index.tsx 的 onKey），文案取自 Folo shortcuts ns（缺的用 defaultValue）
import { useTranslation } from 'react-i18next'
import { DialogShell } from '@/components/ui/modal'
import { Kbd } from '@/components/ui/kbd'
import { CloseIcon } from '@/components/icons'

const GROUPS: { titleKey: string; items: { keys: string[]; labelKey: string }[] }[] = [
  {
    titleKey: 'lite.shortcuts.group.entry_list',
    items: [
      { keys: ['→', 'J'], labelKey: 'command.entry.next_entry.title' },
      { keys: ['←', 'K'], labelKey: 'command.entry.previous_entry.title' },
      { keys: ['↑', '↓'], labelKey: 'lite.shortcuts.scroll' },
      { keys: ['U'], labelKey: 'lite.shortcuts.toggle_unread_only' },
      { keys: ['1-3'], labelKey: 'lite.shortcuts.switch_view' },
    ],
  },
  {
    titleKey: 'lite.shortcuts.group.entry_actions',
    items: [
      { keys: ['S'], labelKey: 'lite.shortcuts.toggle_starred' },
      { keys: ['M'], labelKey: 'lite.shortcuts.toggle_read' },
      // V／O／B 實際行為相同：都是在新分頁打開原文（app-layout onKey 的 'b' 與 'v'/'o' 分支）
      { keys: ['V', 'O', 'B'], labelKey: 'lite.shortcuts.open_in_new_tab' },
      { keys: ['E'], labelKey: 'lite.shortcuts.rename_feed' },
      { keys: ['Esc'], labelKey: 'lite.shortcuts.close_entry' },
    ],
  },
  {
    titleKey: 'lite.shortcuts.group.other',
    items: [
      { keys: ['$mod+K'], labelKey: 'lite.shortcuts.search' },
      { keys: ['?'], labelKey: 'lite.shortcuts.show_shortcuts' },
    ],
  },
]

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('shortcuts')
  return (
    <DialogShell
      onClose={onClose}
      contentClassName="flex max-h-[80vh] w-[60ch] max-w-[90vw] flex-col rounded-lg border border-border bg-background shadow-2xl"
    >
      {/* header 照 lite Modal 的版型（title + size-7 關閉鈕） */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
        <span className="text-sm font-bold">{t('lite.shortcuts.title')}</span>
        <button
          type="button"
          onClick={onClose}
          className="flex size-7 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover"
        >
          <CloseIcon className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
        {GROUPS.map((group) => (
          <section key={group.titleKey}>
            <div className="mb-2 pl-3 text-sm font-medium text-text-secondary">{t(group.titleKey)}</div>
            {/* 每分類一張卡片：h-9 列 + 奇數列斑馬紋（照 SettingShortcuts 的 odd:bg-fill-quinary） */}
            <div className="rounded-md border border-border text-[13px] text-text">
              {group.items.map((item) => (
                <div key={item.labelKey} className="flex h-9 items-center justify-between px-3 py-1.5 odd:bg-fill/30">
                  <div>{t(item.labelKey)}</div>
                  <div className="flex items-center gap-1">
                    {item.keys.map((k) => (
                      <Kbd key={k} className="font-sans text-text-secondary">{k}</Kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </DialogShell>
  )
}
