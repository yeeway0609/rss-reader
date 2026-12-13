import { useState } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { SectionTitle, SettingRow } from '../control'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { accentColors, applyColorMode, getColorMode, useSettings, type ColorMode } from '@/atoms/settings'
import { CustomizeToolbarModal } from '@/lib/lazy'
import { useMobile } from '@/hooks/useMobile'

export function AppearanceTab() {
  const { t } = useTranslation('settings')
  const { settings, set } = useSettings()
  const [showCustomizeToolbar, setShowCustomizeToolbar] = useState(false)
  const isMobile = useMobile()
  const [colorMode, setColorModeState] = useState<ColorMode>(getColorMode())
  const changeColorMode = (mode: ColorMode) => {
    setColorModeState(mode)
    applyColorMode(mode)
  }

  return (
    <div>
      <SectionTitle>{t('appearance.theme.label')}</SectionTitle>
      <SettingRow label={t('lite.appearance.color_mode.label')} description={t('lite.appearance.color_mode.description')}>
        <Select
          value={colorMode}
          options={[
            { value: 'system', label: t('appearance.theme.system') },
            { value: 'light', label: t('appearance.theme.light') },
            { value: 'dark', label: t('appearance.theme.dark') },
          ]}
          onChange={changeColorMode}
        />
      </SettingRow>
      <SettingRow label={t('appearance.accent_color.label')}>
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
            title={t('lite.appearance.custom_color')}
            value={settings.accentColor === 'custom' ? settings.customAccentColor || '#ff5c00' : '#ff5c00'}
            onChange={(e) => { set('customAccentColor', e.target.value); set('accentColor', 'custom') }}
            className="size-6 cursor-pointer rounded border border-border bg-transparent"
          />
        </div>
      </SettingRow>

      <SectionTitle>{t('appearance.subscription_list.title')}</SectionTitle>
      <SettingRow label={t('lite.appearance.show_unread_count.label')} description={t('lite.appearance.show_unread_count.description')}>
        <Switch checked={settings.sidebarShowUnreadCount} onChange={(v) => set('sidebarShowUnreadCount', v)} />
      </SettingRow>
      <SettingRow label={t('lite.appearance.sort.label')}>
        <Select
          value={settings.sidebarSort}
          options={[
            { value: 'alphabet', label: t('lite.appearance.sort.alphabet') },
            { value: 'unread', label: t('lite.appearance.sort.unread') },
          ]}
          onChange={(v) => set('sidebarSort', v)}
        />
      </SettingRow>

      <SectionTitle>{t('general.timeline')}</SectionTitle>
      <SettingRow label={t('lite.appearance.thumbnail_ratio')}>
        <Select
          value={settings.thumbnailRatio}
          options={[
            { value: 'square', label: t('lite.appearance.thumbnail_square') },
            { value: 'original', label: t('appearance.thumbnail_ratio.original') },
          ]}
          onChange={(v) => set('thumbnailRatio', v)}
        />
      </SettingRow>
      <SettingRow label={t('entry_list_header.masonry', { ns: 'app' })} description={t('lite.appearance.masonry_description')}>
        <Switch checked={settings.pictureViewMasonry} onChange={(v) => set('pictureViewMasonry', v)} />
      </SettingRow>
      {/* 手機的欄數另外存（圖片視圖 toolbar 的放大／縮小鈕調整），這裡只管桌面 */}
      {!isMobile && <SettingRow label={t('entry_list_header.masonry_column', { ns: 'app' })}>
        <Select
          value={settings.pictureViewColumns}
          options={[
            { value: 'auto', label: t('lite.appearance.columns.auto') },
            ...['2', '3', '4', '5', '6', '7', '8'].map((n) => ({
              value: n as `${number}`,
              label: t('lite.appearance.columns.count', { count: Number(n) }),
            })),
          ]}
          onChange={(v) => set('pictureViewColumns', v)}
        />
      </SettingRow>}
      <SettingRow label={t('lite.appearance.image_only.label')} description={t('lite.appearance.image_only.description')}>
        <Switch checked={settings.pictureViewImageOnly} onChange={(v) => set('pictureViewImageOnly', v)} />
      </SettingRow>

      <SectionTitle>{t('lite.appearance.typography')}</SectionTitle>
      <SettingRow label={t('appearance.date_format.label')}>
        <Select
          value={settings.dateFormat}
          options={[
            { value: 'relative', label: t('lite.appearance.date_format.relative') },
            { value: 'absolute', label: t('lite.appearance.date_format.absolute') },
          ]}
          onChange={(v) => set('dateFormat', v)}
        />
      </SettingRow>
      <SettingRow label={t('lite.appearance.ui_text_size')}>
        <Select
          value={String(settings.uiTextSize)}
          options={[14, 15, 16, 17, 18].map((n) => ({ value: String(n), label: `${n}px` }))}
          onChange={(v) => set('uiTextSize', Number(v))}
        />
      </SettingRow>
      <SettingRow label={t('lite.appearance.content_font_size')}>
        <Select
          value={String(settings.contentFontSize)}
          options={[14, 15, 16, 17, 18, 20].map((n) => ({ value: String(n), label: `${n}px` }))}
          onChange={(v) => set('contentFontSize', Number(v))}
        />
      </SettingRow>
      <SettingRow label={t('lite.appearance.content_line_height')}>
        <Select
          value={String(settings.contentLineHeight)}
          options={['1.25', '1.375', '1.5', '1.75', '2'].map((n) => ({ value: n, label: n }))}
          onChange={(v) => set('contentLineHeight', Number(v))}
        />
      </SettingRow>

      <SectionTitle>{t('lite.appearance.code_highlight')}</SectionTitle>
      <SettingRow label={t('lite.appearance.code_theme_light')}>
        <Select
          value={settings.codeHighlightThemeLight}
          options={['github-light', 'vitesse-light', 'one-light', 'catppuccin-latte'].map((v) => ({ value: v, label: v }))}
          onChange={(v) => set('codeHighlightThemeLight', v)}
        />
      </SettingRow>
      <SettingRow label={t('lite.appearance.code_theme_dark')}>
        <Select
          value={settings.codeHighlightThemeDark}
          options={['github-dark', 'vitesse-dark', 'one-dark-pro', 'nord', 'dracula'].map((v) => ({ value: v, label: v }))}
          onChange={(v) => set('codeHighlightThemeDark', v)}
        />
      </SettingRow>
      <SettingRow label={t('lite.appearance.guess_code_language.label')} description={t('lite.appearance.guess_code_language.description')}>
        <Switch checked={settings.guessCodeLanguage} onChange={(v) => set('guessCodeLanguage', v)} />
      </SettingRow>

      {/* 自訂工具列只影響桌面（手機閱讀頁的按鈕是固定的） */}
      {!isMobile && (
        <>
          <SectionTitle>{t('customizeToolbar.title')}</SectionTitle>
          <SettingRow label={t('customizeToolbar.title')} description={t('appearance.customize_toolbar.description')}>
            <Button variant="outline" onClick={() => setShowCustomizeToolbar(true)}>{t('appearance.words.customize')}</Button>
          </SettingRow>
        </>
      )}
      {showCustomizeToolbar && <CustomizeToolbarModal onClose={() => setShowCustomizeToolbar(false)} />}
    </div>
  )
}
