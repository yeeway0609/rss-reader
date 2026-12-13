// 對應 Folo modules/settings/modal/layout.tsx：內部 sidebar 導航的設定彈窗
// （預設尺寸 950×800、左側 bg-sidebar 導航欄、右側內容區）
import { Fragment, useState, type ChangeEvent } from 'react'
import clsx from 'clsx'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useTranslation } from 'react-i18next'
import { SectionTitle, SettingRow } from './control'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { CloseIcon, FoloLogo, PaletteIcon, SettingsGearIcon } from '@/components/icons'
import {
  accentColors, applyColorMode, getColorMode, useSettings,
  type ColorMode, type S3Settings, type TranslationDisplayMode, type TranslationSettings,
} from '@/atoms/settings'
import { views as viewsList } from '@/constants/views'
import { CustomizeToolbarModal } from '@/modules/customize-toolbar/modal'
import { useOverlayFlag, useOverlayZIndex } from '@/components/ui/modal'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { confirmDialog } from '@/components/ui/modal/confirm'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '@/api'
import { SettingFeedsTab } from './tabs/feeds'
import { useMobile } from '@/hooks/useMobile'
import { invalidateFeedData } from '@/lib/entry-state'

/* label 為 settings ns 的 titles.* key（一般 / 外觀） */
const TABS = [
  { key: 'general', labelKey: 'titles.general', icon: <SettingsGearIcon className="shrink-0 text-[19px] text-accent" /> },
  { key: 'appearance', labelKey: 'titles.appearance', icon: <PaletteIcon className="shrink-0 text-[19px] text-accent" /> },
  { key: 'translation', labelKey: 'titles.translation', icon: <span className="icon-[mingcute--translate-2-line] shrink-0 text-[19px] text-accent" /> },
  { key: 'feeds', labelKey: 'titles.feeds', icon: <span className="icon-[mingcute--rss-line] shrink-0 text-[19px] text-accent" /> },
  { key: 'data', labelKey: 'titles.data_control', icon: <span className="icon-[mingcute--storage-line] shrink-0 text-[19px] text-accent" /> },
] as const

type TabKey = (typeof TABS)[number]['key']

export function SettingsModal({ onClose }: { onClose: () => void }) {
  useOverlayFlag()
  const zIndex = useOverlayZIndex()
  const { t } = useTranslation('settings')
  const [tab, setTab] = useState<TabKey>('general')
  const activeTab = TABS.find((x) => x.key === tab)!

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay style={{ zIndex }} className="dialog-overlay pointer-events-none fixed inset-0 bg-black/40" />
        <DialogPrimitive.Content
          style={{ zIndex: zIndex + 1 }}
          className={clsx(
            'dialog-content fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2',
            'flex h-[800px] max-h-[90vh] w-[950px] max-w-[90vw] overflow-hidden rounded-xl border border-border shadow-2xl',
          )}
        >
          <DialogPrimitive.Title className="sr-only">{t('lite.title')}</DialogPrimitive.Title>
          {/* 左側導航欄（layout.tsx 的 sidebar） */}
          <div className="flex min-h-0 min-w-44 max-w-[20ch] flex-col rounded-l-xl border-r border-r-border bg-sidebar px-2 py-6">
            <div className="mb-4 flex h-8 items-center gap-2 px-2 font-bold">
              <FoloLogo className="mr-1 size-5" />
              <span>{t('lite.title')}</span>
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
            {tab === 'feeds' ? <SettingFeedsTab /> : (
              <ScrollArea className="min-h-0 flex-1" viewportClassName="px-8 pb-8">
                <TabContent tab={tab} />
              </ScrollArea>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function TabContent({ tab }: { tab: Exclude<TabKey, 'feeds'> }) {
  return tab === 'general' ? <GeneralTab /> : tab === 'appearance' ? <AppearanceTab /> : tab === 'translation' ? <TranslationTab /> : <DataTab />
}

/* 手機版設定（對應 Folo App 的 SettingsList）：從側欄底部的設定鈕進來，
 * 分類清單點進去推入該分類頁。
 * 目前在哪一頁由網址決定（MobileLayout 的 ?settings=<tab>），這裡只負責畫面 */
export function MobileSettingsPage({ tab, onOpenTab, onBack }: {
  /** 目前的分類頁；null 或不認得的值就是第一層 */
  tab: string | null
  onOpenTab: (tab: TabKey) => void
  /** 左上角返回：在分類頁是回第一層，在第一層是關掉設定 */
  onBack: () => void
}) {
  const { t } = useTranslation('settings')
  const active = TABS.find((x) => x.key === tab)

  if (!active) {
    return (
      <div className="flex h-full flex-col bg-sidebar">
        <div className="flex h-[3.25rem] shrink-0 items-center gap-1 px-1 text-lg font-bold">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('words.back', { ns: 'common' })}
            className="center size-10 shrink-0 rounded-full text-text-secondary active:bg-item-hover"
          >
            <span className="icon-[mingcute--left-line] size-6" />
          </button>
          {t('lite.title')}
        </div>
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="shrink-0 overflow-hidden rounded-xl bg-background">
            {TABS.map((item, i) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onOpenTab(item.key)}
                className={clsx(
                  'flex h-12 w-full items-center gap-3 px-4 text-left text-[15px] font-medium active:bg-item-hover',
                  i > 0 && 'border-t border-border',
                )}
              >
                {item.icon}
                <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
                <span className="icon-[mingcute--right-line] size-4 shrink-0 text-text-tertiary" />
              </button>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex h-[3.25rem] shrink-0 items-center gap-1 border-b border-border px-1 text-lg font-bold">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('words.back', { ns: 'common' })}
          className="center size-10 shrink-0 rounded-full text-text-secondary active:bg-item-hover"
        >
          <span className="icon-[mingcute--left-line] size-6" />
        </button>
        {active.icon}
        <span className="truncate">{t(active.labelKey)}</span>
      </div>
      {active.key === 'feeds' ? <SettingFeedsTab /> : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
          <TabContent tab={active.key} />
        </div>
      )}
    </div>
  )
}

function GeneralTab() {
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

const TARGET_LANGUAGES = [
  { value: 'zh-TW', label: '繁體中文（台灣）' },
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
]

type TranslationServiceDraft = Pick<TranslationSettings, 'baseUrl' | 'model' | 'apiKey' | 'hasApiKey'>

/* 翻譯分頁。服務設定含金鑰，跟 S3 一樣用本地草稿 + 明確「儲存」；偏好設定改了就存 */
function TranslationTab() {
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

/* 資料管理（對應 Folo data-control tab，依本專案 SQLite 調整） */
function DataTab() {
  const { t } = useTranslation('settings')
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
      invalidateFeedData(queryClient)
      toast.success(t('lite.data.cleanup.done', { count: r.deleted }))
    },
  })
  const clearReadability = useMutation({
    mutationFn: api.dataClearReadability,
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['data-stats'] })
      toast.success(t('lite.data.clear_readability.done', { count: r.cleared }))
    },
  })

  return (
    <div>
      <SectionTitle>{t('lite.data.stats.title')}</SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        {[
          [t('lite.data.stats.feeds'), stats?.feeds],
          [t('lite.data.stats.entries'), stats?.entries],
          [t('lite.data.stats.unread'), stats?.unread],
          [t('lite.data.stats.starred'), stats?.starred],
          [t('lite.data.stats.readability_cached'), stats?.readabilityCached],
          [t('lite.data.stats.db_size'), stats ? fmtBytes(stats.dbSizeBytes) : undefined],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-lg border border-border p-3">
            <div className="text-xs text-text-secondary">{label}</div>
            <div className="mt-1 text-lg font-bold tabular-nums">{value ?? '…'}</div>
          </div>
        ))}
      </div>

      <SectionTitle>{t('lite.data.backup_export')}</SectionTitle>
      <SettingRow label={t('lite.data.download_db.label')} description={t('lite.data.download_db.description')}>
        <Button variant="outline" onClick={() => window.open('/api/data/backup', '_blank')}>{t('lite.data.download_db.button')}</Button>
      </SettingRow>
      <SettingRow label={t('lite.data.export_opml.label')} description={t('lite.data.export_opml.description')}>
        <Button variant="outline" onClick={() => window.open('/api/export-opml', '_blank')}>{t('general.export.button')}</Button>
      </SettingRow>

      <S3BackupSection />

      <SectionTitle>{t('lite.data.cleanup.title')}</SectionTitle>
      <SettingRow label={t('lite.data.cleanup.label')} description={t('lite.data.cleanup.description')}>
        <div className="flex items-center gap-2">
          <Select
            value={cleanupDays}
            options={['30', '90', '180', '365'].map((d) => ({ value: d, label: t('lite.data.cleanup.days_ago', { count: Number(d) }) }))}
            onChange={setCleanupDays}
          />
          <Button
            variant="outline"
            isLoading={cleanup.isPending}
            onClick={async () => {
              if (await confirmDialog({
                title: t('lite.data.cleanup.label'),
                description: t('lite.data.cleanup.confirm', { count: Number(cleanupDays) }),
                confirmText: t('data_control.clean_cache.clear'),
                danger: true,
              })) cleanup.mutate()
            }}
          >
            {t('data_control.clean_cache.clear')}
          </Button>
        </div>
      </SettingRow>
      <SettingRow label={t('lite.data.clear_readability.label')} description={t('lite.data.clear_readability.description')}>
        <Button variant="outline" isLoading={clearReadability.isPending} onClick={() => clearReadability.mutate()}>
          {t('feeds.tableSelected.clear')}
        </Button>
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

/* 物件儲存備份（S3 / R2）。設定是多欄位且含金鑰，用本地草稿 + 明確「儲存」，
 * 不像其他設定那樣改一個字就 PUT 一次 */
function S3BackupSection() {
  const { t } = useTranslation('settings')
  const { settings, set } = useSettings()
  const [draft, setDraft] = useState<S3Settings>(settings.s3)
  const [dirty, setDirty] = useState(false)

  const field = (key: keyof S3Settings) => ({
    value: draft[key] == null ? '' : String(draft[key]),
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      setDraft((d) => ({ ...d, [key]: e.target.value }))
      setDirty(true)
    },
  })

  const configured = Boolean(draft.endpoint && draft.bucket && draft.accessKeyId
    && (draft.secretAccessKey || draft.hasSecret))

  const listQuery = useQuery({
    queryKey: ['backup-list'],
    queryFn: api.backupList,
    enabled: settings.s3.enabled && configured && !dirty,
    retry: false,
  })

  const save = () => {
    set('s3', draft)
    setDirty(false)
    toast.success(t('lite.backup.saved'))
  }

  const test = useMutation({
    mutationFn: api.backupTest,
    onSuccess: (r) => toast.success(t('lite.backup.test_success', { count: r.objects })),
    onError: (e: Error) => toast.error(e.message),
  })
  const runNow = useMutation({
    mutationFn: api.backupRun,
    onSuccess: (r) => {
      toast.success(t('lite.backup.done', { file: r.file, size: (r.bytes / 1048576).toFixed(1), target: r.target }))
      void listQuery.refetch()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const input = 'w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm'

  return (
    <>
      <SectionTitle>{t('lite.backup.title')}</SectionTitle>
      <SettingRow
        label={t('lite.backup.enable')}
        description={t('lite.backup.enable_description')}
      >
        <Switch
          checked={draft.enabled}
          onChange={(v) => { const next = { ...draft, enabled: v }; setDraft(next); set('s3', next); setDirty(false) }}
        />
      </SettingRow>

      {draft.enabled && (
        <div className="mb-3 space-y-2 rounded-lg border border-border p-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="col-span-2 block">
              <span className="mb-1 block text-xs text-text-secondary">Endpoint</span>
              <input {...field('endpoint')} className={input} spellCheck={false}
                placeholder="https://<account>.r2.cloudflarestorage.com" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-text-secondary">Bucket</span>
              <input {...field('bucket')} className={input} spellCheck={false} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-text-secondary">{t('lite.backup.region')}</span>
              <input {...field('region')} className={input} spellCheck={false} placeholder="auto" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-text-secondary">Access Key ID</span>
              <input {...field('accessKeyId')} className={input} spellCheck={false} autoComplete="off" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-text-secondary">Secret Access Key</span>
              <div className="flex gap-1">
                <input
                  {...field('secretAccessKey')}
                  type="password"
                  className={`${input} min-w-0`}
                  autoComplete="new-password"
                  placeholder={draft.hasSecret ? t('lite.secret.placeholder') : ''}
                />
                {draft.hasSecret && (
                  <Button
                    variant="outline"
                    className="shrink-0"
                    onClick={() => {
                      setDraft((d) => ({ ...d, secretAccessKey: null, hasSecret: false }))
                      setDirty(true)
                    }}
                  >
                    {t('feeds.tableSelected.clear')}
                  </Button>
                )}
              </div>
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button onClick={save} disabled={!dirty}>{t('words.save', { ns: 'common' })}</Button>
            <Button variant="outline" isLoading={test.isPending} disabled={dirty || !configured}
              onClick={() => test.mutate()}>{t('lite.test_connection')}</Button>
            <Button variant="outline" isLoading={runNow.isPending} disabled={dirty || !configured}
              onClick={() => runNow.mutate()}>{t('lite.backup.run_now')}</Button>
          </div>
          {dirty && <small className="block text-text-secondary">{t('lite.backup.unsaved_hint')}</small>}

          {listQuery.data && (
            <div className="pt-2">
              <div className="mb-1 text-xs text-text-secondary">{t('lite.backup.remote_list', { total: listQuery.data.length })}</div>
              {listQuery.data.length === 0
                ? <div className="text-sm text-text-secondary">{t('lite.backup.empty')}</div>
                : (
                  <ul className="space-y-1">
                    {listQuery.data.map((o) => (
                      <li key={o.key} className="flex justify-between gap-2 text-sm tabular-nums">
                        <span className="truncate">{o.key}</span>
                        <span className="shrink-0 text-text-secondary">{(o.size / 1048576).toFixed(1)} MB</span>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          )}
          {listQuery.error && (
            <div className="text-sm text-red-500">{t('lite.backup.list_failed', { message: (listQuery.error as Error).message })}</div>
          )}
        </div>
      )}
    </>
  )
}

function AppearanceTab() {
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

