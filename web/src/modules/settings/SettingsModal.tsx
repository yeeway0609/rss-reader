// 對應 Folo modules/settings/modal/layout.tsx：內部 sidebar 導航的設定彈窗
// （預設尺寸 950×800、左側 bg-sidebar 導航欄、右側內容區）
import { Fragment, useState } from 'react'
import clsx from 'clsx'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useTranslation } from 'react-i18next'
import { SectionTitle, SettingRow } from './control'
import { Select } from '../../components/ui/select'
import { Switch } from '../../components/ui/switch'
import { CloseIcon, PaletteIcon, SettingsGearIcon } from '../../components/icons'
import { accentColors, applyColorMode, getColorMode, useSettings, type ColorMode } from '../../atoms/settings'
import { useEntryActions } from '../command/entry-actions'
import { views as viewsList } from '../../constants/views'
import { ScrollArea } from '../../components/ui/scroll-area'
import { Button } from '../../components/ui/button'
import { confirmDialog } from '../../components/ui/modal/confirm'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '../../api'
import { SettingFeedsTab } from './tabs/feeds'

/* label 為 settings ns 的 titles.* key（一般 / 外觀） */
const TABS = [
  { key: 'general', labelKey: 'titles.general', icon: <SettingsGearIcon className="shrink-0 text-[19px] text-accent" /> },
  { key: 'appearance', labelKey: 'titles.appearance', icon: <PaletteIcon className="shrink-0 text-[19px] text-accent" /> },
  { key: 'feeds', labelKey: 'titles.feeds', icon: <span className="icon-[mingcute--rss-line] shrink-0 text-[19px] text-accent" /> },
  { key: 'data', labelKey: 'titles.data_control', icon: <span className="icon-[mingcute--storage-line] shrink-0 text-[19px] text-accent" /> },
] as const

type TabKey = (typeof TABS)[number]['key']

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('settings')
  const [tab, setTab] = useState<TabKey>('general')
  const activeTab = TABS.find((x) => x.key === tab)!

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-overlay fixed inset-0 z-50 bg-black/40" />
        <DialogPrimitive.Content
          className={clsx(
            'dialog-content fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2',
            'flex h-[800px] max-h-[90vh] w-[950px] max-w-[90vw] overflow-hidden rounded-xl border border-border shadow-2xl',
          )}
        >
          <DialogPrimitive.Title className="sr-only">設定</DialogPrimitive.Title>
          {/* 左側導航欄（layout.tsx 的 sidebar） */}
          <div className="flex min-h-0 min-w-44 max-w-[20ch] flex-col rounded-l-xl border-r border-r-border bg-sidebar px-2 py-6">
            <div className="mb-4 flex h-8 items-center gap-2 px-2 font-bold">
              <span className="mr-1 text-xl leading-none">🧡</span>
              <span>設定</span>
            </div>
            <nav className="flex grow flex-col">
              {TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={clsx(
                    'my-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-0.5 leading-loose text-text',
                    'duration-200 hover:bg-item-hover',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/30',
                    tab === item.key && '!bg-item-active',
                  )}
                >
                  {item.icon}
                  <span className="text-[0.94rem] font-medium">{t(item.labelKey)}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* 右側內容區 */}
          <div className="relative flex h-full min-w-0 flex-1 flex-col bg-background pt-1">
            <DialogPrimitive.Close className="absolute right-4 top-4 z-10 flex size-8 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover">
              <CloseIcon className="size-4" />
            </DialogPrimitive.Close>
            <div className="flex shrink-0 items-center gap-2 px-8 pb-2 pt-6 text-xl font-bold">
              {activeTab.icon}
              {t(activeTab.labelKey)}
            </div>
            <ScrollArea className="min-h-0 flex-1" viewportClassName="px-8 pb-8">
              {tab === 'general' ? <GeneralTab /> : tab === 'appearance' ? <AppearanceTab /> : tab === 'feeds' ? <SettingFeedsTab /> : <DataTab />}
            </ScrollArea>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function GeneralTab() {
  const { settings, set } = useSettings()
  return (
    <div>
      <SectionTitle>語言</SectionTitle>
      <SettingRow label="介面語言">
        <Select
          value={settings.language}
          options={[
            { value: 'zh-TW', label: '正體中文' },
            { value: 'en', label: 'English' },
          ]}
          onChange={(v) => set('language', v as 'zh-TW' | 'en')}
        />
      </SettingRow>

      <SectionTitle>時間軸</SectionTitle>
      <SettingRow label="只顯示未讀" description="開啟後列表預設過濾已讀文章">
        <Switch checked={settings.unreadOnly} onChange={(v) => set('unreadOnly', v)} />
      </SettingRow>
      <SettingRow label="按日期分組" description="列表加入「今天／昨天」分隔標題">
        <Switch checked={settings.groupByDate} onChange={(v) => set('groupByDate', v)} />
      </SettingRow>
      <SettingRow label="已讀項目變暗">
        <Switch checked={settings.dimRead} onChange={(v) => set('dimRead', v)} />
      </SettingRow>
      <SettingRow label="社群長文自動展開" description="關閉時超過 300px 摺疊並顯示「顯示更多」">
        <Switch checked={settings.autoExpandLongSocialMedia} onChange={(v) => set('autoExpandLongSocialMedia', v)} />
      </SettingRow>

      <SectionTitle>標為已讀</SectionTitle>
      <p className="pb-1 text-xs text-text-tertiary">每個視圖可個別設定</p>
      <MarkReadMatrix />


      <SectionTitle>訂閱列表</SectionTitle>
      <SettingRow label="自動分組" description="沒有資料夾的訂閱源依網站自動聚合（同網域 2 個以上成組）">
        <Switch checked={settings.autoGroup} onChange={(v) => set('autoGroup', v)} />
      </SettingRow>
      <SettingRow label="隱藏全部已讀的訂閱源" description="僅在「只顯示未讀」開啟時生效（同 Folo 行為）">
        <Switch checked={settings.hideAllReadSubscriptions} onChange={(v) => set('hideAllReadSubscriptions', v)} />
      </SettingRow>
    </div>
  )
}

/* 資料管理（對應 Folo data-control tab，依本專案 SQLite 調整） */
function DataTab() {
  const queryClient = useQueryClient()
  const statsQuery = useQuery({ queryKey: ['data-stats'], queryFn: api.dataStats })
  const [cleanupDays, setCleanupDays] = useState('90')
  const stats = statsQuery.data

  const fmtBytes = (n: number) => {
    if (n > 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
    if (n > 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
    return `${Math.round(n / 1024)} KB`
  }

  const cleanup = useMutation({
    mutationFn: () => api.dataCleanup(Number(cleanupDays)),
    onSuccess: (r) => {
      queryClient.invalidateQueries()
      toast.success(`已清理 ${r.deleted} 篇舊文章`)
    },
  })
  const clearReadability = useMutation({
    mutationFn: api.dataClearReadability,
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['data-stats'] })
      toast.success(`已清除 ${r.cleared} 篇全文快取`)
    },
  })

  return (
    <div>
      <SectionTitle>統計</SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        {[
          ['Feed', stats?.feeds],
          ['文章', stats?.entries],
          ['未讀', stats?.unread],
          ['收藏', stats?.starred],
          ['全文快取', stats?.readabilityCached],
          ['資料庫大小', stats ? fmtBytes(stats.dbSizeBytes) : undefined],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-lg border border-border p-3">
            <div className="text-xs text-text-secondary">{label}</div>
            <div className="mt-1 text-lg font-bold tabular-nums">{value ?? '…'}</div>
          </div>
        ))}
      </div>

      <SectionTitle>備份與匯出</SectionTitle>
      <SettingRow label="下載資料庫備份" description="完整快照（訂閱＋文章＋已讀狀態＋設定），可直接放回 data/ 還原">
        <Button variant="outline" onClick={() => window.open('/api/data/backup', '_blank')}>下載 .db</Button>
      </SettingRow>
      <SettingRow label="匯出 OPML" description="僅訂閱清單（換閱讀器用，不含已讀狀態）">
        <Button variant="outline" onClick={() => window.open('/api/export-opml', '_blank')}>匯出</Button>
      </SettingRow>

      <SectionTitle>清理</SectionTitle>
      <SettingRow label="清理舊文章" description="刪除超過指定天數的已讀文章（收藏保留），並壓縮資料庫">
        <div className="flex items-center gap-2">
          <Select
            value={cleanupDays}
            options={['30', '90', '180', '365'].map((d) => ({ value: d, label: `${d} 天前` }))}
            onChange={setCleanupDays}
          />
          <Button
            variant="outline"
            isLoading={cleanup.isPending}
            onClick={async () => {
              if (await confirmDialog({
                title: '清理舊文章',
                description: `將刪除 ${cleanupDays} 天前的已讀文章（收藏保留），此操作無法復原。`,
                confirmText: '清理',
                danger: true,
              })) cleanup.mutate()
            }}
          >
            清理
          </Button>
        </div>
      </SettingRow>
      <SettingRow label="清除全文快取" description="釋放 Readability 抓取的原文全文空間（可隨時重新抓取）">
        <Button variant="outline" isLoading={clearReadability.isPending} onClick={() => clearReadability.mutate()}>
          清除
        </Button>
      </SettingRow>
    </div>
  )
}

/* 標為已讀行為 × 視圖 的矩陣（per-view 設定） */
function MarkReadMatrix() {
  const { t } = useTranslation()
  const { settings, set } = useSettings()
  const behaviors = [
    { key: 'scrollMarkUnread', label: '滾動即標已讀', description: '項目捲出視野頂端時自動標為已讀' },
    { key: 'hoverMarkUnread', label: '滑鼠停留標已讀', description: '游標停在項目上 0.2 秒即標為已讀' },
    { key: 'renderMarkUnread', label: '渲染即標已讀', description: '項目顯示後即標為已讀（僅圖片牆生效）' },
  ] as const

  return (
    <div className="py-1">
      <div className="grid grid-cols-[1fr_repeat(3,4rem)] items-center gap-y-2">
        <div />
        {viewsList.map((v) => (
          <div key={v.view} className="text-center text-xs font-medium text-text-secondary">
            {t(v.i18nKey, { ns: 'common', defaultValue: v.label })}
          </div>
        ))}
        {behaviors.map((b) => (
          <Fragment key={b.key}>
            <div className="min-w-0 pr-3">
              <div className="text-sm">{b.label}</div>
              <div className="mt-0.5 text-xs text-text-tertiary">{b.description}</div>
            </div>
            {viewsList.map((v) => (
              <div key={v.view} className="flex justify-center">
                <Switch
                  size="sm"
                  checked={settings[b.key][v.view]}
                  onChange={(checked) => set(b.key, { ...settings[b.key], [v.view]: checked })}
                />
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  )
}

function AppearanceTab() {
  const { settings, set } = useSettings()
  const [colorMode, setColorModeState] = useState<ColorMode>(getColorMode())
  const changeColorMode = (mode: ColorMode) => {
    setColorModeState(mode)
    applyColorMode(mode)
  }

  return (
    <div>
      <SectionTitle>主題</SectionTitle>
      <SettingRow label="外觀模式" description="儲存在此裝置">
        <Select
          value={colorMode}
          options={[
            { value: 'system', label: '跟隨系統' },
            { value: 'light', label: '淺色' },
            { value: 'dark', label: '深色' },
          ]}
          onChange={changeColorMode}
        />
      </SettingRow>
      <SettingRow label="強調色">
        <div className="flex items-center gap-1.5">
          {Object.entries(accentColors).map(([name, hex]) => (
            <button
              key={name}
              title={name}
              onClick={() => set('accentColor', name)}
              style={{ backgroundColor: hex }}
              className={clsx(
                'size-5 rounded-full transition-transform',
                settings.accentColor === name ? 'scale-110 ring-2 ring-text ring-offset-2 ring-offset-background' : 'hover:scale-110',
              )}
            />
          ))}
          <input
            type="color"
            title="自訂顏色"
            value={settings.accentColor === 'custom' ? settings.customAccentColor || '#ff5c00' : '#ff5c00'}
            onChange={(e) => { set('customAccentColor', e.target.value); set('accentColor', 'custom') }}
            className="size-6 cursor-pointer rounded border border-border bg-transparent"
          />
        </div>
      </SettingRow>

      <SectionTitle>訂閱列表</SectionTitle>
      <SettingRow label="顯示未讀數字" description="關閉時以小圓點表示有未讀">
        <Switch checked={settings.sidebarShowUnreadCount} onChange={(v) => set('sidebarShowUnreadCount', v)} />
      </SettingRow>
      <SettingRow label="排序方式">
        <Select
          value={settings.sidebarSort}
          options={[
            { value: 'alphabet', label: '按字母' },
            { value: 'unread', label: '按未讀數' },
          ]}
          onChange={(v) => set('sidebarSort', v)}
        />
      </SettingRow>

      <SectionTitle>時間軸</SectionTitle>
      <SettingRow label="縮圖比例">
        <Select
          value={settings.thumbnailRatio}
          options={[
            { value: 'square', label: '方形' },
            { value: 'original', label: '原始比例' },
          ]}
          onChange={(v) => set('thumbnailRatio', v)}
        />
      </SettingRow>
      <SettingRow label="瀑布式佈局" description="關閉時圖片牆改用固定方形網格">
        <Switch checked={settings.pictureViewMasonry} onChange={(v) => set('pictureViewMasonry', v)} />
      </SettingRow>
      <SettingRow label="佈局列數">
        <Select
          value={settings.pictureViewColumns}
          options={[
            { value: 'auto', label: '自動' },
            { value: '2', label: '2 欄' },
            { value: '3', label: '3 欄' },
            { value: '4', label: '4 欄' },
            { value: '5', label: '5 欄' },
          ]}
          onChange={(v) => set('pictureViewColumns', v)}
        />
      </SettingRow>
      <SettingRow label="圖片牆只顯示圖片" description="隱藏瀑布牆下方的標題與來源列">
        <Switch checked={settings.pictureViewImageOnly} onChange={(v) => set('pictureViewImageOnly', v)} />
      </SettingRow>

      <SectionTitle>字體排印</SectionTitle>
      <SettingRow label="介面字體">
        <Select
          value={settings.uiFontFamily}
          options={[
            { value: 'SN Pro', label: 'SN Pro（Folo 同款）' },
            { value: 'system-ui', label: '系統字體' },
          ]}
          onChange={(v) => set('uiFontFamily', v)}
        />
      </SettingRow>
      <SettingRow label="日期格式">
        <Select
          value={settings.dateFormat}
          options={[
            { value: 'relative', label: '相對時間（3 小時前）' },
            { value: 'absolute', label: '絕對時間（8月15日 14:30）' },
          ]}
          onChange={(v) => set('dateFormat', v)}
        />
      </SettingRow>
      <SettingRow label="介面文字大小">
        <Select
          value={String(settings.uiTextSize)}
          options={[14, 15, 16, 17, 18].map((n) => ({ value: String(n), label: `${n}px` }))}
          onChange={(v) => set('uiTextSize', Number(v))}
        />
      </SettingRow>
      <SettingRow label="內文字體大小">
        <Select
          value={String(settings.contentFontSize)}
          options={[14, 15, 16, 17, 18, 20].map((n) => ({ value: String(n), label: `${n}px` }))}
          onChange={(v) => set('contentFontSize', Number(v))}
        />
      </SettingRow>
      <SettingRow label="內文行高">
        <Select
          value={String(settings.contentLineHeight)}
          options={['1.25', '1.375', '1.5', '1.75', '2'].map((n) => ({ value: n, label: n }))}
          onChange={(v) => set('contentLineHeight', Number(v))}
        />
      </SettingRow>
      <SettingRow label="閱讀字體">
        <Select
          value={settings.readerFontFamily}
          options={[
            { value: 'inherit', label: '跟隨介面' },
            { value: 'serif', label: '襯線（明體）' },
            { value: 'sans-serif', label: '無襯線（黑體）' },
          ]}
          onChange={(v) => set('readerFontFamily', v)}
        />
      </SettingRow>

      <SectionTitle>介面與視窗</SectionTitle>
      <SettingRow label="減少動態" description="停用過渡與彈性動畫（無障礙）">
        <Switch checked={settings.reduceMotion} onChange={(v) => set('reduceMotion', v)} />
      </SettingRow>
      <SettingRow label="指標游標" description="互動元素使用手型游標；關閉為系統箭頭風格">
        <Switch checked={settings.usePointerCursor} onChange={(v) => set('usePointerCursor', v)} />
      </SettingRow>

      <SectionTitle>系統整合</SectionTitle>
      <SettingRow label="分頁標題顯示未讀數" description="瀏覽器分頁標題顯示（N）Folo Lite">
        <Switch checked={settings.showUnreadInTitle} onChange={(v) => set('showUnreadInTitle', v)} />
      </SettingRow>

      <SectionTitle>程式碼高亮</SectionTitle>
      <SettingRow label="淺色主題">
        <Select
          value={settings.codeHighlightThemeLight}
          options={['github-light', 'vitesse-light', 'one-light', 'catppuccin-latte'].map((v) => ({ value: v, label: v }))}
          onChange={(v) => set('codeHighlightThemeLight', v)}
        />
      </SettingRow>
      <SettingRow label="深色主題">
        <Select
          value={settings.codeHighlightThemeDark}
          options={['github-dark', 'vitesse-dark', 'one-dark-pro', 'nord', 'dracula'].map((v) => ({ value: v, label: v }))}
          onChange={(v) => set('codeHighlightThemeDark', v)}
        />
      </SettingRow>
      <SettingRow label="自動判斷程式語言" description="程式碼區塊未標明語言時自動猜測">
        <Switch checked={settings.guessCodeLanguage} onChange={(v) => set('guessCodeLanguage', v)} />
      </SettingRow>

      <SectionTitle>自訂工具欄</SectionTitle>
      <ToolbarCustomizer />

      <SectionTitle>自訂</SectionTitle>
      <div className="py-2">
        <div className="mb-1 text-sm">自訂 CSS</div>
        <textarea
          value={settings.customCSS}
          onChange={(e) => set('customCSS', e.target.value)}
          spellCheck={false}
          placeholder="/* 直接注入頁面的 CSS */"
          className="h-24 w-full rounded-md border border-border bg-background p-2 font-mono text-xs"
        />
      </div>
    </div>
  )
}

/* A1 自訂工具欄：主工具欄與「⋯」選單之間搬移、上下排序 */
function ToolbarCustomizer() {
  const { settings, set } = useSettings()
  const { getAction } = useEntryActions()

  const labelOf = (id: string) =>
    id === 'readability' ? '易讀性檢視'
      : id === 'zoomIn' ? '放大內文字體'
      : id === 'zoomOut' ? '縮小內文字體'
      : getAction(id)?.label ?? id

  const move = (list: 'toolbarMain' | 'toolbarMore', index: number, delta: number) => {
    const arr = [...settings[list]]
    const target = index + delta
    if (target < 0 || target >= arr.length) return
    ;[arr[index], arr[target]] = [arr[target], arr[index]]
    set(list, arr)
  }

  const transfer = (from: 'toolbarMain' | 'toolbarMore', index: number) => {
    const to = from === 'toolbarMain' ? 'toolbarMore' : 'toolbarMain'
    const fromArr = [...settings[from]]
    const [id] = fromArr.splice(index, 1)
    set(from, fromArr)
    set(to, [...settings[to], id])
  }

  const List = ({ listKey, title }: { listKey: 'toolbarMain' | 'toolbarMore'; title: string }) => (
    <div className="min-w-0 flex-1">
      <div className="mb-1.5 text-xs text-text-secondary">{title}</div>
      <div className="space-y-1 rounded-lg border border-border p-1.5">
        {settings[listKey].map((id, i) => (
          <div key={id} className="flex items-center gap-1 rounded-md bg-material-medium px-2 py-1 text-xs">
            <span className="min-w-0 flex-1 truncate">{labelOf(id)}</span>
            <MiniBtn title="上移" onClick={() => move(listKey, i, -1)}>↑</MiniBtn>
            <MiniBtn title="下移" onClick={() => move(listKey, i, 1)}>↓</MiniBtn>
            <MiniBtn
              title={listKey === 'toolbarMain' ? '移到「⋯」選單' : '移到主工具欄'}
              onClick={() => transfer(listKey, i)}
            >
              {listKey === 'toolbarMain' ? '→' : '←'}
            </MiniBtn>
          </div>
        ))}
        {settings[listKey].length === 0 && (
          <div className="px-2 py-1 text-xs text-text-tertiary">（空）</div>
        )}
      </div>
    </div>
  )

  return (
    <div className="flex gap-3 py-2">
      <List listKey="toolbarMain" title="主工具欄" />
      <List listKey="toolbarMore" title="「⋯」選單" />
    </div>
  )
}

function MiniBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="flex size-5 shrink-0 items-center justify-center rounded text-text-tertiary hover:bg-item-hover hover:text-text"
    >
      {children}
    </button>
  )
}
