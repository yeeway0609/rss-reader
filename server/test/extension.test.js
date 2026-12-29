// Chrome 擴充功能的 service worker：用假的 chrome API 跑，只看按鈕上顯示什麼
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../../extension/config.js', () => ({ SERVER: 'http://reader.test', CF_ID: 'id', CF_SECRET: 'secret' }))

const tab = { id: 7, url: 'https://example.com/post' }
let click, action, finishCapture, finishSave

beforeEach(async () => {
  vi.useFakeTimers()
  const pending = (set) => vi.fn(() => new Promise((resolve) => set(resolve)))
  const event = { addListener: vi.fn() }
  action = Object.fromEntries(['setIcon', 'setBadgeText', 'setBadgeBackgroundColor', 'setTitle']
    .map((name) => [name, vi.fn(async () => {})]))
  vi.stubGlobal('chrome', {
    runtime: { onInstalled: event },
    contextMenus: { onClicked: event },
    notifications: { create: vi.fn() },
    scripting: { executeScript: pending((resolve) => { finishCapture = resolve }) },
    action: { ...action, onClicked: { addListener: (fn) => { click = fn } } },
  })
  vi.stubGlobal('fetch', pending((resolve) => { finishSave = resolve }))
  vi.stubGlobal('OffscreenCanvas', class {
    getContext = () => ({ beginPath() {}, arc() {}, stroke() {}, clearRect() {}, getImageData: () => 'frame' })
  })
  vi.resetModules()
  await import('../../extension/background.js')
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const frames = () => action.setIcon.mock.calls.filter(([o]) => o.imageData).length
const lastIcon = () => action.setIcon.mock.lastCall[0]

it('一按就開始轉，存好後換回原本的圖示並打勾', async () => {
  const saving = click(tab)
  expect(frames()).toBe(1) // 還在抓網頁原始碼就已經在轉
  vi.advanceTimersByTime(400)
  expect(frames()).toBeGreaterThan(3)

  finishCapture([{ result: '<html></html>' }])
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
  finishSave(Response.json({ ok: true, created: true, message: '已加入' }))
  await saving

  expect(lastIcon().path).toBeDefined()
  expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 7, text: '✓' })
  const count = frames()
  vi.advanceTimersByTime(400)
  expect(frames()).toBe(count)
})

it('存失敗也會停下來，顯示驚嘆號', async () => {
  const saving = click(tab)
  finishCapture([{ result: '<html></html>' }])
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
  finishSave(Response.json({ error: '壞了' }, { status: 500 }))
  await saving
  expect(lastIcon().path).toBeDefined()
  expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 7, text: '!' })
})
