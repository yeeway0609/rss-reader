// rss-reader 稍後閱讀擴充功能：點工具列按鈕、按快捷鍵或用右鍵選單，把網頁／連結存進稍後閱讀。
// 打的是跟 iOS 捷徑同一支 POST /api/service/read-later，用 Cloudflare Access service token 驗證，
// 不依賴瀏覽器的登入 cookie（Search 這類瀏覽器不會替擴充功能帶 cookie）。
// 存目前的網頁時會順便帶上網頁原始碼（要登入才看得到的文章，server 自己抓不到）。
// 網址與 token 寫在 config.js，由 scripts/build-extension.sh 從 .env 注入；載入的是 build/extension
import { SERVER, CF_ID, CF_SECRET } from './config.js'

const MENU_PAGE = 'save-page'
const MENU_LINK = 'save-link'
// 太大的網頁就不帶原始碼了（server 的 body 上限是 20MB），交給 server 自己抓
const MAX_HTML = 15 * 1024 * 1024

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_PAGE, title: '把這個網頁加入稍後閱讀', contexts: ['page'] })
    chrome.contextMenus.create({ id: MENU_LINK, title: '把連結加入稍後閱讀', contexts: ['link'] })
  })
})

chrome.action.onClicked.addListener((tab) => savePage(tab))

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_LINK && info.linkUrl) save({ url: info.linkUrl }, tab)
  else if (info.menuItemId === MENU_PAGE && tab) savePage(tab)
})

async function savePage(tab) {
  if (!tab?.url || !/^https?:/i.test(tab.url)) {
    return report(tab, 'error', '這個分頁不是網頁，沒辦法存')
  }
  return save({ url: tab.url, html: await captureHtml(tab.id) }, tab)
}

/** 抓分頁目前的 DOM；抓不到（例如 Chrome 線上應用程式商店這類受保護的頁面）就只存網址 */
async function captureHtml(tabId) {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => document.documentElement.outerHTML,
    })
    const html = result?.result
    return typeof html === 'string' && html.length < MAX_HTML ? html : undefined
  } catch {
    return undefined
  }
}

async function save(body, tab) {
  if (SERVER.startsWith('__') || CF_ID.startsWith('__') || CF_SECRET.startsWith('__')) {
    return report(tab, 'error', '沒有設定 rss-reader 的網址或 token：請用 scripts/build-extension.sh 產生的 build/extension')
  }
  const server = SERVER

  setBadge(tab, '…', '#6b7280')
  let res
  try {
    res = await fetch(`${server}/api/service/read-later`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Access-Client-Id': CF_ID,
        'CF-Access-Client-Secret': CF_SECRET,
      },
      body: JSON.stringify(body),
      credentials: 'omit',
      // token 不對時 Access 會轉到登入頁；不要跟著轉，才認得出來
      redirect: 'manual',
    })
  } catch (err) {
    return report(tab, 'error', `連不上 rss-reader：${err.message}`)
  }

  const isJson = res.headers.get('content-type')?.includes('application/json')
  if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403 || (res.ok && !isJson)) {
    return report(tab, 'error', 'Cloudflare Access 不收這組 service token：檢查 .env 的 CF_ACCESS_CLIENT_ID／SECRET 與 Access policy，再重新 build')
  }
  const data = isJson ? await res.json().catch(() => null) : null
  if (!res.ok) return report(tab, 'error', data?.error ?? `rss-reader 回應 ${res.status}`)
  return report(tab, data.created ? 'saved' : 'again', data.message)
}

/** 結果顯示在按鈕的徽章上；失敗另外跳系統通知，免得沒注意到 */
function report(tab, kind, message) {
  if (kind === 'error') {
    setBadge(tab, '!', '#dc2626', message)
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/128.png',
      title: '沒有存進稍後閱讀',
      message,
    })
  } else {
    setBadge(tab, '✓', kind === 'saved' ? '#16a34a' : '#2563eb', message)
  }
}

const badgeTimers = new Map()

function setBadge(tab, text, color, title) {
  const tabId = tab?.id
  if (tabId == null) return
  chrome.action.setBadgeBackgroundColor({ tabId, color })
  chrome.action.setBadgeText({ tabId, text })
  chrome.action.setTitle({ tabId, title: title ?? '加入稍後閱讀' })
  clearTimeout(badgeTimers.get(tabId))
  if (text === '…') return
  // 幾秒後清掉，按鈕回到原樣
  badgeTimers.set(tabId, setTimeout(() => {
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {})
    chrome.action.setTitle({ tabId, title: '加入稍後閱讀' }).catch(() => {})
    badgeTimers.delete(tabId)
  }, 4000))
}
