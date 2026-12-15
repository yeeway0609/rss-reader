import { useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { SectionTitle, SettingRow } from '../control'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { confirmDialog } from '@/components/ui/modal/confirm'
import { useSettings, type S3Settings } from '@/atoms/settings'
import { api } from '@/api'
import { invalidateFeedData } from '@/lib/entry-state'

/* 資料管理（對應 Folo data-control tab，依本專案 SQLite 調整） */
export function DataTab() {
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

  const clearTranslations = useMutation({
    mutationFn: api.dataClearTranslations,
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['data-stats'] })
      // 前端也有一份記憶體快取，一起清掉才會真的重翻
      queryClient.removeQueries({ queryKey: ['translation'] })
      toast.success(t('lite.data.clear_translations.done', { count: r.cleared }))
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
          [t('lite.data.stats.translations_cached'), stats?.translationsCached],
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
      <SettingRow label={t('lite.data.clear_translations.label')} description={t('lite.data.clear_translations.description')}>
        <Button variant="outline" isLoading={clearTranslations.isPending} onClick={() => clearTranslations.mutate()}>
          {t('feeds.tableSelected.clear')}
        </Button>
      </SettingRow>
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
