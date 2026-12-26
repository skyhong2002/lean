import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Matrix } from '../src/expressions/Matrix.tsx'

const media = ['甲', '乙', '丙', '丁', '戊', '己'].map(id => ({
  id, name: id + '報', aliases: [], scope: '', url: '',
}))
const recommend = { 甲: 'yes', 乙: 'unsure', 丙: 'maybe', 戊: 'yes', 己: 'invalid', 庚: 'no' }
const alignment = { 甲: 'opposite', 乙: 'unknown', 丁: 'close', 戊: 'opposite', 己: 'invalid', 庚: 'depends' }

afterEach(() => vi.unstubAllGlobals())

describe('推薦意願與觀點對照', () => {
  it('groups outlets by explicit answers, keeping uncertainty and missing answers separate', () => {
    const html = renderToStaticMarkup(createElement(Matrix, { media, recommend, alignment }))
    expect(html).toContain('<caption>')
    expect(html.match(/scope="col">[^<]+/g)).toEqual(
      ['推薦意願', '接近', '相左', '難以比較', '未回答'].map(label => 'scope="col">' + label),
    )
    expect(html).toContain('<th scope="row">推薦</th><td>—</td><td>甲報、戊報</td>')
    expect(html).toContain('<th scope="row">無法回答</th><td>—</td><td>—</td><td>乙報</td>')
    expect(html).toContain('<th scope="row">未回答</th><td>丁報</td>')
    expect(html).toContain('<td>丙報</td></tr>')
    expect(html).toContain('共 1 家，未列入')
    expect(html).not.toMatch(/己報|庚報|視議題而定/)
  })

  it('offers equivalent plain text on small screens', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    const html = renderToStaticMarkup(createElement(Matrix, { media, recommend, alignment }))
    expect(html).toContain('甲報</strong>｜推薦意願：推薦、觀點與我：相左')
    expect(html).toContain('乙報</strong>｜推薦意願：無法回答、觀點與我：難以比較')
    expect(html).toContain('丁報</strong>｜推薦意願：未回答、觀點與我：接近')
    expect(html).not.toMatch(/<table|己報|庚報/)
  })

  it('distinguishes an unavailable catalog from unanswered questions', () => {
    expect(renderToStaticMarkup(createElement(Matrix, { media: [], recommend, alignment }))).toContain('沒有可對照的媒體名單')
    const html = renderToStaticMarkup(createElement(Matrix, { media, recommend: {}, alignment: {} }))
    expect(html).toContain('尚無可對照的回答')
    expect(html).not.toContain('<table')
  })
})
