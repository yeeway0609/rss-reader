// 訂閱管理：新增訂閱（URL → 預覽 → 選分類）、改名、移動資料夾
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, type Feed } from '../../api'
import { views, type ViewName } from '../../constants/views'
import { Modal, Select } from '../../components/ui/primitives'

const inputStyle = 'w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm'
const primaryBtn = 'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50'

export function AddFeedModal({ feeds, defaultView, onClose, initialUrl }: {
  feeds: Feed[]
  defaultView: ViewName
  onClose: () => void
  /** 從 Discover 帶入時自動預覽（支援 rsshub://，後端會正規化） */
  initialUrl?: string
}) {
  const queryClient = useQueryClient()
  const [url, setUrl] = useState(initialUrl ?? '')
  const [group, setGroup] = useState<ViewName>(defaultView)
  const [folder, setFolder] = useState('')
  const [title, setTitle] = useState('')

  const folders = useMemo(
    () => [...new Set(feeds.filter((f) => f.group === group && f.folder).map((f) => f.folder!))],
    [feeds, group],
  )

  const preview = useMutation({
    mutationFn: () => api.previewFeed(url.trim()),
    onSuccess: (data) => setTitle(data.title),
  })

  useEffect(() => {
    if (initialUrl) preview.mutate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const subscribe = useMutation({
    mutationFn: () => api.addFeed({
      url: preview.data!.feedUrl,
      title: title.trim() || preview.data!.title,
      htmlUrl: preview.data!.siteUrl,
      group,
      folder: folder.trim() || null,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries()
      onClose()
    },
  })

  return (
    <Modal title="新增訂閱" onClose={onClose}>
      <div className="space-y-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => { e.preventDefault(); if (url.trim()) preview.mutate() }}
        >
          <input
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Feed 或網站網址（RSSHub 路由也可以）"
            className={inputStyle}
          />
          <button type="submit" disabled={!url.trim() || preview.isPending} className={primaryBtn}>
            {preview.isPending ? '解析中…' : '預覽'}
          </button>
        </form>

        {preview.isError && (
          <p className="text-xs text-red-500">{(preview.error as Error).message}</p>
        )}

        {preview.data && (
          <div className="space-y-3 rounded-md border border-border p-3">
            <div className="text-sm">
              <div className="font-medium">{preview.data.title}</div>
              <div className="mt-0.5 text-xs text-text-tertiary">
                {preview.data.itemCount} 篇文章
                {preview.data.latest && <> · 最新：{preview.data.latest}</>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-xs text-text-secondary">標題</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputStyle} />
            </div>
            <div className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-xs text-text-secondary">視圖</span>
              <Select
                value={group}
                options={views.map((v) => ({ value: v.view, label: v.label }))}
                onChange={(v) => setGroup(v as ViewName)}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-xs text-text-secondary">資料夾</span>
              <input
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                list="folder-options"
                placeholder="（可留空）"
                className={inputStyle}
              />
              <datalist id="folder-options">
                {folders.map((f) => <option key={f} value={f} />)}
              </datalist>
            </div>
            <button onClick={() => subscribe.mutate()} disabled={subscribe.isPending} className={primaryBtn + ' w-full'}>
              {subscribe.isPending ? '訂閱中…' : '訂閱'}
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}

/* 改名 / 移動資料夾共用的小輸入 modal */
export function EditFeedModal({ feed, mode, feeds, onClose }: {
  feed: Feed
  mode: 'rename' | 'move'
  feeds: Feed[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [value, setValue] = useState(mode === 'rename' ? feed.title : feed.folder ?? '')
  const folders = useMemo(
    () => [...new Set(feeds.filter((f) => f.group === feed.group && f.folder).map((f) => f.folder!))],
    [feeds, feed.group],
  )

  const save = useMutation({
    mutationFn: () =>
      api.updateFeed(feed.id, mode === 'rename' ? { title: value.trim() } : { folder: value.trim() || null }),
    onSuccess: () => {
      queryClient.invalidateQueries()
      onClose()
    },
  })

  return (
    <Modal title={mode === 'rename' ? '重新命名' : '移動到資料夾'} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => { e.preventDefault(); save.mutate() }}
      >
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          list={mode === 'move' ? 'move-folder-options' : undefined}
          placeholder={mode === 'move' ? '留空 = 移出資料夾' : ''}
          className={inputStyle}
        />
        {mode === 'move' && (
          <datalist id="move-folder-options">
            {folders.map((f) => <option key={f} value={f} />)}
          </datalist>
        )}
        <button type="submit" disabled={save.isPending || (mode === 'rename' && !value.trim())} className={primaryBtn + ' w-full'}>
          儲存
        </button>
      </form>
    </Modal>
  )
}
