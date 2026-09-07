// 最小的 S3 相容客戶端：只用 node:crypto 與 fetch 自己簽 AWS SigV4，零依賴。
// 只實作備份需要的四個操作（put / list / delete / head），S3 與 R2 都適用。
// 一律走 path-style（endpoint/bucket/key）：R2 只支援這種，S3 也仍然接受。
import { createHash, createHmac } from 'node:crypto'

const sha256hex = (data) => createHash('sha256').update(data).digest('hex')
const hmac = (key, data) => createHmac('sha256', key).update(data).digest()

// SigV4 要求的是 RFC 3986，encodeURIComponent 漏掉這幾個字元
const uriEncode = (s) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

/** 簽一個請求，回傳要帶上的 headers。date 可注入，供測試比對固定向量 */
export function sign({ method, endpoint, path, query, payloadHash, region, accessKeyId, secretAccessKey, date }) {
  const url = new URL(endpoint)
  const now = date ?? new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '') // 20260901T033000Z
  const dateStamp = amzDate.slice(0, 8)

  // path 的每個 segment 各自編碼，'/' 本身保留
  const canonicalUri = path.split('/').map(uriEncode).join('/')
  const canonicalQuery = Object.keys(query ?? {})
    .sort()
    .map((k) => `${uriEncode(k)}=${uriEncode(query[k])}`)
    .join('&')

  const headers = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  }
  const signedHeaders = Object.keys(headers).sort().join(';')
  const canonicalHeaders = Object.keys(headers).sort().map((k) => `${k}:${headers[k]}\n`).join('')

  const canonicalRequest = [
    method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash,
  ].join('\n')

  const scope = `${dateStamp}/${region}/s3/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonicalRequest)].join('\n')

  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), region), 's3'), 'aws4_request')
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex')

  return {
    ...headers,
    authorization:
      `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`,
  }
}

async function request(cfg, { method, key = '', query, body, extraHeaders }) {
  const { endpoint, bucket, region = 'auto', accessKeyId, secretAccessKey } = cfg
  const path = `/${bucket}${key ? `/${key}` : ''}`
  const payloadHash = sha256hex(body ?? '')
  const headers = sign({ method, endpoint, path, query, payloadHash, region, accessKeyId, secretAccessKey })

  const url = new URL(endpoint)
  url.pathname = path
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v)

  const res = await fetch(url, { method, headers: { ...headers, ...extraHeaders }, body })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    // S3 的錯誤訊息包在 XML 裡，抽出來比看 HTTP 狀態碼有用得多
    const msg = /<Message>([^<]*)<\/Message>/.exec(text)?.[1] ?? text.slice(0, 200)
    throw new Error(`S3 ${method} ${key || bucket} 失敗（${res.status}）：${msg || res.statusText}`)
  }
  return res
}

// content-type 不簽進 SigV4（不在 signedHeaders 裡），單純當普通 header 送出
export const putObject = (cfg, key, body, contentType) =>
  request(cfg, { method: 'PUT', key, body, extraHeaders: contentType ? { 'content-type': contentType } : undefined })

export const deleteObject = (cfg, key) => request(cfg, { method: 'DELETE', key })

/** 列出某前綴下的物件，回傳 [{key, size, lastModified}]，已處理分頁 */
export async function listObjects(cfg, prefix = '') {
  const out = []
  let token
  do {
    const query = { 'list-type': '2', prefix }
    if (token) query['continuation-token'] = token
    const xml = await (await request(cfg, { method: 'GET', query })).text()
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const pick = (tag) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(m[1])?.[1]
      out.push({ key: pick('Key'), size: Number(pick('Size') ?? 0), lastModified: pick('LastModified') })
    }
    token = /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1]
  } while (token)
  return out
}

/** 測試連線：能列出就算通，回傳該前綴目前的物件數 */
export async function testConnection(cfg) {
  const objects = await listObjects(cfg, cfg.prefix || '')
  return { ok: true, objects: objects.length }
}
