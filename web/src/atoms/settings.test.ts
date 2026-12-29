import { describe, expect, it } from 'vitest'
import { defaultSettings, resolveSettings } from './settings'

describe('resolveSettings', () => {
  it('還沒存過設定時用預設值', () => {
    expect(resolveSettings(undefined, {})).toEqual(defaultSettings)
  })

  it('裝置設定蓋過後端設定，後端設定蓋過預設值', () => {
    const settings = resolveSettings({ dimRead: true, uiTextSize: 18, contentFontSize: 20 }, { uiTextSize: 14 })
    expect(settings).toMatchObject({ dimRead: true, uiTextSize: 14, contentFontSize: 20 })
  })

  it('後端遮蔽掉的金鑰補成空字串，其餘欄位保留', () => {
    const { apiKey: _apiKey, ...masked } = defaultSettings.translation
    const settings = resolveSettings({ translation: { ...masked, model: 'm', hasApiKey: true } as never }, {})
    expect(settings.translation).toMatchObject({ apiKey: '', model: 'm', hasApiKey: true })
  })
})
