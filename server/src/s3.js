// 只實作備份需要的三個操作（put / list / delete），S3 與 R2 都適用。
// 一律走 path-style（endpoint/bucket/key），兩邊都接受。
import { createHash, createHmac } from 'node:crypto'

const sha256hex = (data) => createHash('sha256').update(data).digest('hex')
const hmac = (key, data) => createHmac('sha256', key).update(data).digest()

// SigV4 要求的是 RFC 3986，encodeURIComponent 漏掉這幾個字元
const uriEncode = (s) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

export function sign({ method, endpoint, path, query, payloadHash, region, accessKeyId, secretAccessKey }) {
  const url = new URL(endpoint)
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)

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
    const msg = /<Message>([^<]*)<\/Message>/.exec(text)?.[1] ?? text.slice(0, 200)
    throw new Error(`S3 ${method} ${key || bucket} 失敗（${res.status}）：${msg || res.statusText}`)
  }
  return res
}

// content-type 不簽進 SigV4（不在 signedHeaders 裡），單純當普通 header 送出
export const putObject = (cfg, key, body, contentType) =>
  request(cfg, { method: 'PUT', key, body, extraHeaders: contentType ? { 'content-type': contentType } : undefined })

export const deleteObject = (cfg, key) => request(cfg, { method: 'DELETE', key })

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

export async function testConnection(cfg) {
  const objects = await listObjects(cfg)
  return { ok: true, objects: objects.length }
}
