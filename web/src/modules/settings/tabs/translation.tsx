import { useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { SectionTitle, SettingRow } from '../control'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { useSettings, type TranslationDisplayMode, type TranslationSettings } from '@/atoms/settings'
import { api } from '@/api'

const TARGET_LANGUAGES = [
  { value: 'zh-TW', label: '繁體中文（台灣）' },
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
]

type TranslationServiceDraft = Pick<TranslationSettings, 'baseUrl' | 'model' | 'apiKey' | 'hasApiKey'>

/* 翻譯分頁。服務設定含金鑰，跟 S3 一樣用本地草稿 + 明確「儲存」；偏好設定改了就存 */
export function TranslationTab() {
  const { t } = useTranslation('settings')
  const { settings, set } = useSettings()
  const { baseUrl, model, apiKey, hasApiKey } = settings.translation
  const [draft, setDraft] = useState<TranslationServiceDraft>({ baseUrl, model, apiKey, hasApiKey })
  const [dirty, setDirty] = useState(false)
  const update = (patch: Partial<TranslationServiceDraft>) => {
    setDraft((d) => ({ ...d, ...patch }))
    setDirty(true)
  }
  const field = (key: 'baseUrl' | 'model' | 'apiKey') => ({
    value: draft[key] ?? '',
    onChange: (e: ChangeEvent<HTMLInputElement>) => update({ [key]: e.target.value }),
  })
  const configured = Boolean(draft.baseUrl && draft.model)

  const queryClient = useQueryClient()
  const save = () => {
    set('translation', { ...settings.translation, ...draft })
    // 存完把 key 從畫面和前端快取拿掉，只留「已設定」：之後別的設定 PUT 時送空字串，後端會沿用舊 key
    const masked: TranslationServiceDraft = {
      ...draft,
      apiKey: '',
      hasApiKey: draft.apiKey === null ? false : Boolean(draft.apiKey) || draft.hasApiKey,
    }
    queryClient.setQueryData(['settings'], (old: { translation?: TranslationSettings } | undefined) => ({
      ...old,
      translation: { ...settings.translation, ...old?.translation, ...masked },
    }))
    setDraft(masked)
    setDirty(false)
    toast.success(t('lite.translation.saved'))
  }
  const test = useMutation({
    mutationFn: api.translateTest,
    onSuccess: () => toast.success(t('lite.translation.test_success')),
    onError: (e: Error) => toast.error(e.message),
  })
  const setPreference = (patch: Partial<Pick<TranslationSettings, 'targetLang' | 'displayMode'>>) =>
    set('translation', { ...settings.translation, ...patch })

  const input = 'w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm'
  const label = 'mb-1.5 block text-sm font-medium'

  return (
    <div>
      <SectionTitle>{t('lite.translation.service.title')}</SectionTitle>
      <p className="-mt-2 pb-4 text-[13px] text-text-secondary">{t('lite.translation.service.description')}</p>
      <div className="space-y-4">
        <label className="block">
          <span className={label}>{t('lite.translation.base_url')}</span>
          <input {...field('baseUrl')} className={input} spellCheck={false} placeholder="https://api.example.com/v1/" />
        </label>
        <label className="block">
          <span className={label}>{t('lite.translation.model')}</span>
          <input {...field('model')} className={input} spellCheck={false} placeholder={t('lite.translation.model_placeholder')} />
        </label>
        <label className="block">
          <span className={label}>API key</span>
          <div className="flex gap-2">
            <input
              {...field('apiKey')}
              type="password"
              className={input}
              autoComplete="new-password"
              placeholder={draft.hasApiKey ? t('lite.secret.placeholder') : ''}
            />
            {draft.hasApiKey && (
              <Button variant="outline" className="shrink-0" onClick={() => update({ apiKey: null, hasApiKey: false })}>
                {t('feeds.tableSelected.clear')}
              </Button>
            )}
          </div>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save} disabled={!dirty}>{t('words.save', { ns: 'common' })}</Button>
          <Button variant="outline" isLoading={test.isPending} disabled={dirty || !configured} onClick={() => test.mutate()}>
            {t('lite.test_connection')}
          </Button>
          {dirty && <small className="text-text-secondary">{t('lite.translation.unsaved_hint')}</small>}
        </div>
      </div>

      <SectionTitle>{t('lite.translation.preferences')}</SectionTitle>
      <SettingRow label={t('lite.translation.target_lang')}>
        <Select value={settings.translation.targetLang} options={TARGET_LANGUAGES} onChange={(v) => setPreference({ targetLang: v })} />
      </SettingRow>
      <SettingRow label={t('lite.translation.display_mode')}>
        <Select<TranslationDisplayMode>
          value={settings.translation.displayMode}
          options={[
            { value: 'bilingual', label: t('general.translation_mode.bilingual') },
            { value: 'translation-only', label: t('lite.translation.translation_only') },
          ]}
          onChange={(v) => setPreference({ displayMode: v })}
        />
      </SettingRow>
      <SettingRow label={t('lite.translation.read_later_auto')} description={t('lite.translation.read_later_auto_description')}>
        <Switch
          checked={settings.readLaterAutoTranslate}
          onChange={(v) => {
            set('readLaterAutoTranslate', v)
            // 自動翻譯的判斷在條目 API 裡，已快取的條目要重抓才會套用
            queryClient.invalidateQueries({ queryKey: ['entry'] })
          }}
        />
      </SettingRow>
    </div>
  )
}
