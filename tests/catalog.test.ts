import { describe, expect, it } from 'vitest'
import { MEDIA } from '../src/catalog'

describe('媒體品牌清單', () => {
  it('使用八個獨立品牌，僅提供可核對的辨識資訊', () => {
    expect(MEDIA).toHaveLength(8)
    expect(new Set(MEDIA.map(m => m.id)).size).toBe(MEDIA.length)
    const names = MEDIA.flatMap(m => [m.name, ...m.aliases])
    expect(new Set(names).size).toBe(names.length)
    for (const m of MEDIA) {
      expect(Object.keys(m).sort()).toEqual(['aliases', 'id', 'name', 'scope', 'url'])
      expect(m.aliases.length).toBeGreaterThan(0)
      expect([m.id, m.name, ...m.aliases, m.scope].every(value => value.trim())).toBe(true)
      expect(new URL(m.url).protocol).toBe('https:')
    }
  })

  it('同一品牌的多個頻道不另列為作答項目', () => {
    const setn = MEDIA.filter(m => m.name.includes('三立'))
    expect(setn).toHaveLength(1)
    expect(setn[0].scope).toContain('三立新聞台')
    expect(setn[0].scope).toContain('三立 iNEWS')
  })

  it('名稱容易混淆的通訊社和廣播電臺有各自的別名與官方連結', () => {
    expect(MEDIA.find(m => m.aliases.includes('中央通訊社'))).toMatchObject({
      name: '中央社', url: 'https://www.cna.com.tw/',
    })
    expect(MEDIA.find(m => m.aliases.includes('中央廣播電臺'))).toMatchObject({
      name: '央廣', url: 'https://www.rti.org.tw/',
    })
  })

  it('舊頻道名稱僅作辨識，公廣集團內公視與華視的新聞各自列出', () => {
    const pts = MEDIA.find(m => m.name === '公視新聞')
    expect(pts?.scope).toContain('公視台語台（原公視 2 台）')
    expect(MEDIA.some(m => m.name === '公視 2 台' || m.name === '公視台語台')).toBe(false)
    expect(pts?.scope).toContain('華視新聞另列')
    expect(MEDIA.find(m => m.name === '華視新聞')?.scope).toContain('公視新聞另列')
  })
})
