// Match names only. The survey scores and ordering are not inputs to Lean.
export const surveyURL = 'https://square.news/methodology'

// October 2026, 21 domestic and 8 overseas.
// The six remaining overseas titles have no corresponding Lean publisher.
const surveyBrands = new Set([
  'cna',
  'chinatimes',
  'ctitv',
  'cts',
  'ebc',
  'eracom',
  'ettoday',
  'ftv',
  'ltn',
  'mnews',
  'newtalk',
  'nownews',
  'people',
  'pts',
  'setn',
  'storm',
  'tnl',
  'ttv',
  'tvbs',
  'udn',
  'upmedia',
  'epochtimes',
  'worldjournal',
])

// /api/play.ranked already excludes unmapped domains after selecting the top 30.
// Never backfill from the directory, which also contains unranked brands.
export function surveyRound(roster: readonly string[], ranked: readonly string[]) {
  const available = new Set(roster)
  return [...new Set(ranked.slice(0, 30))].filter((id) => surveyBrands.has(id) && available.has(id))
}

// Invitations and explicit choices retain their exact membership, even after
// the ranking changes. A specific starting outlet is moved to the front.
export function outletRound(roster: readonly string[], key: string | undefined, ids: readonly string[]) {
  const valid = new Set(roster)
  return [...new Set(key ? [key, ...ids] : ids)].filter((id) => valid.has(id))
}

export function nextRound(recommended: readonly string[], seen: (id: string) => boolean) {
  return recommended.filter((id) => !seen(id))
}

export const shortNames: Record<string, string> = {
  NOWnews今日新聞: 'NOWnews',
  Yahoo新聞: 'Yahoo',
  更生新聞網: '更生',
  自由時報: '自由',
  公視新聞: '公視',
  'ETtoday 新聞雲': 'ETtoday',
  公民行動影音紀錄資料庫: '公庫',
  中央廣播電臺: '央廣',
  環境資訊中心: '環資',
  聯合新聞網: '聯合',
  三立新聞網: '三立',
  TVBS新聞網: 'TVBS',
  民視新聞網: '民視',
  中時新聞網: '中時',
  台視新聞網: '台視',
  華視新聞網: '華視',
  壹蘋新聞網: '壹蘋',
  梅花新聞網: '梅花',
  世界新聞網: '世界日報',
  東森新聞: '東森',
  'LINE TODAY': 'LINE',
  FTNN新聞網: 'FTNN',
  Newtalk新聞: '新頭殼',
  'Taipei Times': '台北時報',
  匯流新聞網: '匯流',
  中廣新聞網: '中廣',
  中天新聞網: '中天',
  關鍵評論網: '關鍵評論',
  大愛電視: '大愛',
}
