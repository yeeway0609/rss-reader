// 對應 Folo 的設定 modal（General / Appearance 兩個 tab 的精簡版）
import { useState } from 'react'
import clsx from 'clsx'
import { Modal, SectionTitle, SettingRow, Select, Switch } from '../../components/ui/primitives'
import { accentColors, applyColorMode, getColorMode, useSettings, type ColorMode } from '../../settings'

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'general' | 'appearance'>('general')
  return (
    <Modal title="設定" onClose={onClose} wide>
      <div className="mb-3 flex gap-1 border-b border-border pb-2">
        {([['general', '通用'], ['appearance', '外觀']] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={clsx(
              'rounded-md px-3 py-1 text-sm',
              tab === key ? 'bg-item-active font-medium' : 'text-text-secondary hover:bg-item-hover',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'general' ? <GeneralTab /> : <AppearanceTab />}
    </Modal>
  )
}

function GeneralTab() {
  const { settings, set } = useSettings()
  return (
    <div>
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
      <SettingRow label="滾動即標已讀" description="項目捲出視野頂端時自動標為已讀">
        <Switch checked={settings.scrollMarkUnread} onChange={(v) => set('scrollMarkUnread', v)} />
      </SettingRow>
      <SettingRow label="滑鼠停留標已讀" description="游標停在項目上 0.2 秒即標為已讀">
        <Switch checked={settings.hoverMarkUnread} onChange={(v) => set('hoverMarkUnread', v)} />
      </SettingRow>

      <SectionTitle>訂閱列表</SectionTitle>
      <SettingRow label="隱藏全部已讀的訂閱源" description="僅在「只顯示未讀」開啟時生效（同 Folo 行為）">
        <Switch checked={settings.hideAllReadSubscriptions} onChange={(v) => set('hideAllReadSubscriptions', v)} />
      </SettingRow>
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
      <SettingRow label="圖片牆只顯示圖片" description="隱藏瀑布牆下方的標題與來源列">
        <Switch checked={settings.pictureViewImageOnly} onChange={(v) => set('pictureViewImageOnly', v)} />
      </SettingRow>

      <SectionTitle>字體排印</SectionTitle>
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
