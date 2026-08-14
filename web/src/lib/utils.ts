// 照抄 Folo @follow/utils 的 getOS（去掉 electron platform 分支）
export type OS = 'macOS' | 'iOS' | 'Windows' | 'Android' | 'Linux' | ''

let cached: OS | null = null
export const getOS = (): OS => {
  if (cached !== null) return cached
  const { userAgent } = window.navigator
  const macosPlatforms = ['Macintosh', 'MacIntel', 'MacPPC', 'Mac68K']
  const windowsPlatforms = ['Win32', 'Win64', 'Windows', 'WinCE']
  const iosPlatforms = ['iPhone', 'iPad', 'iPod']
  // @ts-expect-error userAgentData 尚未在型別中
  const platform: string = window.navigator.userAgentData?.platform || window.navigator.platform
  let os: OS = ''
  if (macosPlatforms.includes(platform)) os = 'macOS'
  else if (iosPlatforms.includes(platform)) os = 'iOS'
  else if (windowsPlatforms.includes(platform)) os = 'Windows'
  else if (/Android/.test(userAgent)) os = 'Android'
  else if (/Linux/.test(platform)) os = 'Linux'
  cached = os
  return os
}
