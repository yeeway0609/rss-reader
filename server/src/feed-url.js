/** rsshub://github/issue/a/b → https://rsshub.app/github/issue/a/b。
 *  資料庫只存後者，抓取時再由 fetcher.js 轉到 RSSHUB_BASE；存進資料庫前的網址都要先過這裡 */
export const normalizeFeedUrl = (url) => url.replace(/^rsshub:\/\//, 'https://rsshub.app/')
