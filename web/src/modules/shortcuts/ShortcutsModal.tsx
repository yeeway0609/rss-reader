// 快捷鍵總覽（? 呼出），文案取自 Folo shortcuts ns（缺的用 defaultValue）
import { useTranslation } from 'react-i18next'
import { Modal } from '../../components/ui/primitives'

const GROUPS: { title: string; items: { keys: string[]; labelKey: string; fallback: string }[] }[] = [
  {
    title: '文章列表',
    items: [
      { keys: ['→', 'J'], labelKey: 'keys.entry.next', fallback: '下一篇' },
      { keys: ['←', 'K'], labelKey: 'keys.entry.previous', fallback: '上一篇' },
      { keys: ['↑', '↓'], labelKey: 'keys.entry.scroll', fallback: '捲動內文／列表' },
      { keys: ['U'], labelKey: 'keys.entries.toggleUnreadOnly', fallback: '切換只顯示未讀' },
      { keys: ['1-3'], labelKey: 'keys.view.switch', fallback: '切換視圖' },
    ],
  },
  {
    title: '文章操作',
    items: [
      { keys: ['S'], labelKey: 'keys.entry.toggleStarred', fallback: '收藏／取消收藏' },
      { keys: ['M'], labelKey: 'keys.entry.toggleRead', fallback: '標記為已讀／未讀' },
      { keys: ['V'], labelKey: 'keys.entry.openInBrowser', fallback: '在瀏覽器中打開' },
      { keys: ['B'], labelKey: 'keys.entry.openInNewTab', fallback: '在新分頁中打開' },
      { keys: ['Esc'], labelKey: 'keys.entry.close', fallback: '關閉閱讀面板' },
    ],
  },
  {
    title: '其他',
    items: [
      { keys: ['?'], labelKey: 'keys.app.shortcuts', fallback: '顯示快捷鍵總覽' },
    ],
  },
]

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('shortcuts')
  return (
    <Modal title={t('keys.app.shortcuts', { defaultValue: '快捷鍵' })} onClose={onClose}>
      <div className="space-y-5">
        {GROUPS.map((group) => (
          <div key={group.title}>
            <div className="mb-2 text-xs font-semibold text-text-secondary">{group.title}</div>
            <div className="space-y-1.5">
              {group.items.map((item) => (
                <div key={item.fallback} className="flex items-center justify-between text-sm">
                  <span>{t(item.labelKey, { defaultValue: item.fallback })}</span>
                  <span className="flex gap-1">
                    {item.keys.map((k) => (
                      <kbd
                        key={k}
                        className="rounded border border-border bg-material-medium px-1.5 py-0.5 font-sans text-xs text-text-secondary"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  )
}
