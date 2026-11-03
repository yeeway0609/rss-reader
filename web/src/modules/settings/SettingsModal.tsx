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
          <DialogPrimitive.Title className="sr-only">設定</DialogPrimitive.Title>
          {/* 左側導航欄（layout.tsx 的 sidebar） */}
          <div className="flex min-h-0 min-w-44 max-w-[20ch] flex-col rounded-l-xl border-r border-r-border bg-sidebar px-2 py-6">
            <div className="mb-4 flex h-8 items-center gap-2 px-2 font-bold">
              <FoloLogo className="mr-1 size-5" />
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
            {tab === 'feeds' ? <SettingFeedsTab /> : (
              <ScrollArea className="min-h-0 flex-1" viewportClassName="px-8 pb-8">
                {tab === 'general' ? <GeneralTab /> : tab === 'appearance' ? <AppearanceTab /> : tab === 'translation' ? <TranslationTab /> : <DataTab />}
              </ScrollArea>
            )}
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
      <SettingRow label="只顯示未讀" description="開啟後列表預設過濾已讀條目">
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
      <SettingRow label="自動分組" description="沒有資料夾的 Feed 依網站自動聚合（同網域 2 個以上成組）">
        <Switch checked={settings.autoGroup} onChange={(v) => set('autoGroup', v)} />
      </SettingRow>
      <SettingRow label="隱藏全部已讀的 Feed" description="僅在「只顯示未讀」開啟時生效">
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
    toast.success('已儲存翻譯服務設定')
  }
  const test = useMutation({
    mutationFn: api.translateTest,
    onSuccess: () => toast.success('連線成功'),
    onError: (e: Error) => toast.error(e.message),
  })
  const setPreference = (patch: Partial<Pick<TranslationSettings, 'targetLang' | 'displayMode'>>) =>
    set('translation', { ...settings.translation, ...patch })

  const input = 'w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm'
  const label = 'mb-1.5 block text-sm font-medium'

  return (
    <div>
      <SectionTitle>翻譯服務</SectionTitle>
      <p className="-mt-2 pb-4 text-[13px] text-text-secondary">支援任何 OpenAI 相容的 API</p>
      <div className="space-y-4">
        <label className="block">
          <span className={label}>API 位址</span>
          <input {...field('baseUrl')} className={input} spellCheck={false} placeholder="https://api.example.com/v1/" />
        </label>
        <label className="block">
          <span className={label}>模型</span>
          <input {...field('model')} className={input} spellCheck={false} placeholder="例如 gemini-3.5-flash-lite" />
        </label>
        <label className="block">
          <span className={label}>API key</span>
          <div className="flex gap-2">
            <input
              {...field('apiKey')}
              type="password"
              className={input}
              autoComplete="new-password"
              placeholder={draft.hasApiKey ? '已設定，留空則不變更' : ''}
            />
            {draft.hasApiKey && (
              <Button variant="outline" className="shrink-0" onClick={() => update({ apiKey: null, hasApiKey: false })}>
                清除
              </Button>
            )}
          </div>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save} disabled={!dirty}>儲存</Button>
          <Button variant="outline" isLoading={test.isPending} disabled={dirty || !configured} onClick={() => test.mutate()}>
            測試連線
          </Button>
          {dirty && <small className="text-text-secondary">有未儲存的變更，先儲存才能測試</small>}
        </div>
      </div>

      <SectionTitle>翻譯偏好</SectionTitle>
      <SettingRow label="目標語言">
        <Select value={settings.translation.targetLang} options={TARGET_LANGUAGES} onChange={(v) => setPreference({ targetLang: v })} />
      </SettingRow>
      <SettingRow label="預設顯示方式">
        <Select<TranslationDisplayMode>
          value={settings.translation.displayMode}
          options={[
            { value: 'bilingual', label: '雙語對照' },
            { value: 'translation-only', label: '只顯示譯文' },
          ]}
          onChange={(v) => setPreference({ displayMode: v })}
        />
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
      toast.success(`已清理 ${r.deleted} 個舊條目`)
    },
  })
  const clearReadability = useMutation({
    mutationFn: api.dataClearReadability,
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['data-stats'] })
      toast.success(`已清除 ${r.cleared} 個全文快取`)
    },
  })

  return (
    <div>
      <SectionTitle>統計</SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        {[
          ['Feed', stats?.feeds],
          ['條目', stats?.entries],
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
      <SettingRow label="下載資料庫備份" description="完整快照（訂閱＋條目＋已讀狀態＋設定），可直接放回 data/ 還原">
        <Button variant="outline" onClick={() => window.open('/api/data/backup', '_blank')}>下載 .db</Button>
      </SettingRow>
      <SettingRow label="匯出 OPML" description="僅訂閱清單（換閱讀器用，不含已讀狀態）">
        <Button variant="outline" onClick={() => window.open('/api/export-opml', '_blank')}>匯出</Button>
      </SettingRow>

      <S3BackupSection />

      <SectionTitle>清理</SectionTitle>
      <SettingRow label="清理舊條目" description="刪除超過指定天數的已讀條目（收藏保留），並壓縮資料庫">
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
                title: '清理舊條目',
                description: `將刪除 ${cleanupDays} 天前的已讀條目（收藏保留），此操作無法復原。`,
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

/* 物件儲存備份（S3 / R2）。設定是多欄位且含金鑰，用本地草稿 + 明確「儲存」，
 * 不像其他設定那樣改一個字就 PUT 一次 */
function S3BackupSection() {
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
    toast.success('已儲存物件儲存設定')
  }

  const test = useMutation({
    mutationFn: api.backupTest,
    onSuccess: (r) => toast.success(`連線成功，該前綴下目前有 ${r.objects} 個物件`),
    onError: (e: Error) => toast.error(e.message),
  })
  const runNow = useMutation({
    mutationFn: api.backupRun,
    onSuccess: (r) => {
      toast.success(`已備份 ${r.file}（${(r.bytes / 1048576).toFixed(1)} MB）→ ${r.target}`)
      void listQuery.refetch()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const input = 'w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm'

  return (
    <>
      <SectionTitle>物件儲存備份（S3 / R2）</SectionTitle>
      <SettingRow
        label="啟用"
        description="每天備份資料庫與 OPML 上傳到物件儲存，成功後不留本機副本；上傳失敗會保留本機暫存，下次重試"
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
              <input {...field('bucket')} className={input} spellCheck={false} placeholder="folo-backup" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-text-secondary">Region（R2 填 auto）</span>
              <input {...field('region')} className={input} spellCheck={false} placeholder="auto" />
            </label>
            <label className="col-span-2 block">
              <span className="mb-1 block text-xs text-text-secondary">路徑前綴</span>
              <input {...field('prefix')} className={input} spellCheck={false} placeholder="folo-lite/" />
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
                  className={input}
                  autoComplete="new-password"
                  placeholder={draft.hasSecret ? '已設定，留空則不變更' : ''}
                />
                {draft.hasSecret && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDraft((d) => ({ ...d, secretAccessKey: null, hasSecret: false }))
                      setDirty(true)
                    }}
                  >
                    清除
                  </Button>
                )}
              </div>
            </label>
          </div>

          <small className="block leading-snug text-text-secondary">
            金鑰存在資料庫裡，但寫進備份檔前會被抽掉——備份檔本身要送上這個 bucket，
            金鑰跟著走等於把鑰匙鎖在它保護的箱子裡。用備份還原後要重新填一次。
          </small>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button onClick={save} disabled={!dirty}>儲存</Button>
            <Button variant="outline" isLoading={test.isPending} disabled={dirty || !configured}
              onClick={() => test.mutate()}>測試連線</Button>
            <Button variant="outline" isLoading={runNow.isPending} disabled={dirty || !configured}
              onClick={() => runNow.mutate()}>立即備份</Button>
          </div>
          {dirty && <small className="block text-text-secondary">有未儲存的變更，先儲存才能測試或備份</small>}

          {listQuery.data && (
            <div className="pt-2">
              <div className="mb-1 text-xs text-text-secondary">遠端備份（{listQuery.data.length}）</div>
              {listQuery.data.length === 0
                ? <div className="text-sm text-text-secondary">尚無備份</div>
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
            <div className="text-sm text-red-500">讀取遠端清單失敗：{(listQuery.error as Error).message}</div>
          )}
        </div>
      )}
    </>
  )
}

function AppearanceTab() {
  const { settings, set } = useSettings()
  const [showCustomizeToolbar, setShowCustomizeToolbar] = useState(false)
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
      <SettingRow label="圖片牆只顯示圖片" description="隱藏瀑布牆下方的標題與 Feed 列">
        <Switch checked={settings.pictureViewImageOnly} onChange={(v) => set('pictureViewImageOnly', v)} />
      </SettingRow>

      <SectionTitle>字體排印</SectionTitle>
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

      <SectionTitle>自訂工具列</SectionTitle>
      <SettingRow label="自訂工具列" description="自訂條目內容工具列。">
        <Button variant="outline" onClick={() => setShowCustomizeToolbar(true)}>自訂</Button>
      </SettingRow>
      {showCustomizeToolbar && <CustomizeToolbarModal onClose={() => setShowCustomizeToolbar(false)} />}
    </div>
  )
}

