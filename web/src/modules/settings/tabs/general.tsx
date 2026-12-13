import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { SectionTitle, SettingRow } from '../control'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useSettings } from '@/atoms/settings'
import { views as viewsList } from '@/constants/views'
import { useMobile } from '@/hooks/useMobile'

export function GeneralTab() {
  const { t } = useTranslation('settings')
  const { settings, set } = useSettings()
  const queryClient = useQueryClient()
  return (
    <div>
      <SectionTitle>{t('general.language.title')}</SectionTitle>
      <SettingRow label={t('lite.general.ui_language')}>
        <Select
          value={settings.language}
          options={[
            { value: 'zh-TW', label: '正體中文' },
            { value: 'en', label: 'English' },
          ]}
          onChange={(v) => set('language', v as 'zh-TW' | 'en')}
        />
      </SettingRow>

      <SectionTitle>{t('general.timeline')}</SectionTitle>
      <SettingRow label={t('lite.general.unread_only.label')} description={t('lite.general.unread_only.description')}>
        <Switch checked={settings.unreadOnly} onChange={(v) => set('unreadOnly', v)} />
      </SettingRow>
      <SettingRow label={t('general.group_by_date.label')} description={t('lite.general.group_by_date.description')}>
        <Switch checked={settings.groupByDate} onChange={(v) => set('groupByDate', v)} />
      </SettingRow>
      <SettingRow label={t('lite.general.dim_read')}>
        <Switch checked={settings.dimRead} onChange={(v) => set('dimRead', v)} />
      </SettingRow>
      <SettingRow label={t('lite.general.auto_expand.label')} description={t('lite.general.auto_expand.description')}>
        <Switch checked={settings.autoExpandLongSocialMedia} onChange={(v) => set('autoExpandLongSocialMedia', v)} />
      </SettingRow>
      <SettingRow label={t('lite.general.read_later_in_timeline.label')} description={t('lite.general.read_later_in_timeline.description')}>
        <Switch
          checked={settings.readLaterInTimeline}
          onChange={async (v) => {
            // 過濾在後端做：等設定存好再重抓列表，不然重抓可能比 PUT 先到、拿舊設定過濾
            if (await set('readLaterInTimeline', v)) queryClient.invalidateQueries({ queryKey: ['entries'] })
          }}
        />
      </SettingRow>

      <SectionTitle>{t('lite.general.mark_read.title')}</SectionTitle>
      <p className="pb-1 text-xs text-text-tertiary">{t('lite.general.mark_read.hint')}・{t('lite.appearance.color_mode.description')}</p>
      <MarkReadMatrix />


      <SectionTitle>{t('appearance.subscription_list.title')}</SectionTitle>
      <SettingRow label={t('general.auto_group.label')} description={t('lite.general.auto_group.description')}>
        <Switch checked={settings.autoGroup} onChange={(v) => set('autoGroup', v)} />
      </SettingRow>
      <SettingRow label={t('lite.general.hide_all_read.label')} description={t('lite.general.hide_all_read.description')}>
        <Switch checked={settings.hideAllReadSubscriptions} onChange={(v) => set('hideAllReadSubscriptions', v)} />
      </SettingRow>
    </div>
  )
}

/* 標為已讀行為 × 視圖 的矩陣（per-view 設定） */
function MarkReadMatrix() {
  const { t } = useTranslation('settings')
  const { settings, set } = useSettings()
  const isMobile = useMobile()
  const behaviors = ([
    { key: 'scrollMarkUnread', label: t('lite.mark_read.scroll.label'), description: t('lite.mark_read.scroll.description') },
    { key: 'hoverMarkUnread', label: t('lite.mark_read.hover.label'), description: t('lite.mark_read.hover.description') },
    { key: 'renderMarkUnread', label: t('lite.mark_read.render.label'), description: t('lite.mark_read.render.description') },
  // 手機沒有滑鼠，「滑過標已讀」在手機上不會發生，不顯示
  ] as const).filter((b) => !(isMobile && b.key === 'hoverMarkUnread'))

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
