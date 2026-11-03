// 快捷鍵總覽（? 呼出），版型照 Folo modules/modal/ShortcutModalContent.tsx＋SettingShortcuts.tsx：
// w-[60ch] 視窗、每分類一張 rounded-md border 卡片、h-9 列 + 奇數列斑馬紋。
// 清單內容對照實際行為（modules/app-layout/index.tsx 的 onKey），文案取自 Folo shortcuts ns（缺的用 defaultValue）
import { useTranslation } from 'react-i18next'
import { DialogShell } from '@/components/ui/modal'
import { Kbd } from '@/components/ui/kbd'
import { CloseIcon } from '@/components/icons'

const GROUPS: { title: string; items: { keys: string[]; labelKey: string; fallback: string }[] }[] = [
  {
    title: '條目列表',
    items: [
      { keys: ['→', 'J'], labelKey: 'keys.entry.next', fallback: '下一個條目' },
      { keys: ['←', 'K'], labelKey: 'keys.entry.previous', fallback: '上一個條目' },
      { keys: ['↑', '↓'], labelKey: 'keys.entry.scroll', fallback: '捲動內文／列表' },
      { keys: ['U'], labelKey: 'keys.entries.toggleUnreadOnly', fallback: '切換只顯示未讀' },
      { keys: ['1-3'], labelKey: 'keys.view.switch', fallback: '切換視圖' },
    ],
  },
  {
    title: '條目操作',
    items: [
      { keys: ['S'], labelKey: 'keys.entry.toggleStarred', fallback: '收藏／取消收藏' },
      { keys: ['M'], labelKey: 'keys.entry.toggleRead', fallback: '標記為已讀／未讀' },
      // V／O／B 實際行為相同：都是在新分頁打開原文（app-layout onKey 的 'b' 與 'v'/'o' 分支）
      { keys: ['V', 'O', 'B'], labelKey: 'keys.entry.openInNewTab', fallback: '在新分頁開啟原文' },
      { keys: ['E'], labelKey: 'keys.feed.rename', fallback: '重新命名所屬 Feed' },
      { keys: ['Esc'], labelKey: 'keys.entry.close', fallback: '關閉閱讀面板' },
    ],
  },
  {
    title: '其他',
    items: [
      { keys: ['$mod+K'], labelKey: 'keys.app.search', fallback: '搜尋條目與 Feed' },
      { keys: ['?'], labelKey: 'keys.app.shortcuts', fallback: '顯示快捷鍵總覽' },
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
        <span className="text-sm font-bold">{t('keys.app.shortcuts', { defaultValue: '快捷鍵' })}</span>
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
          <section key={group.title}>
            <div className="mb-2 pl-3 text-sm font-medium text-text-secondary">{group.title}</div>
            {/* 每分類一張卡片：h-9 列 + 奇數列斑馬紋（照 SettingShortcuts 的 odd:bg-fill-quinary） */}
            <div className="rounded-md border border-border text-[13px] text-text">
              {group.items.map((item) => (
                <div key={item.fallback} className="flex h-9 items-center justify-between px-3 py-1.5 odd:bg-fill/30">
                  <div>{t(item.labelKey, { defaultValue: item.fallback })}</div>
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
