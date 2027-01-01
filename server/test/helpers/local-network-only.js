import { Socket } from 'node:net'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1'])
const connect = Socket.prototype.connect

Socket.prototype.connect = function (...args) {
  const { host, path } = (Array.isArray(args[0]) ? args[0][0] : args[0]) ?? {}
  if (path || !host || LOOPBACK.has(host)) return connect.apply(this, args)
  queueMicrotask(() => this.destroy(new Error(`測試不能連外網（${host}）：改用 server/test/helpers/http.js 的 startServer`)))
  return this
}
