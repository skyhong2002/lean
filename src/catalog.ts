import type { Media } from './model'

// 本期編輯選定的品牌與收錄範圍，正式站名稱由新文易數提供。2026-12-26 核對各站名稱與下列官方說明。
// scope 是本題的收錄邊界；頻道與舊稱只供辨識，不另計為一家媒體。
export const MEDIA: readonly Media[] = [
  {
    id: 'cna',
    name: '中央社',
    aliases: ['中央通訊社', 'CNA'],
    scope: '中央社採寫的新聞與影音，包含其他平台註明來源的中央社稿件。',
    url: 'https://www.cna.com.tw/',
  },
  // https://news.pts.org.tw/about 及公視 2019-07-01 公告（MOD 頻道沿革）
  // https://www.pts.org.tw/zh_tw/pr/latestnews/公視《台語台》7月1日正式試播-73579083
  {
    id: 'pts',
    name: '公視新聞',
    aliases: ['公視新聞網', 'PNN'],
    scope: '含公視主頻與公視台語台（原公視 2 台）的新聞，華視新聞另列。',
    url: 'https://news.pts.org.tw/',
  },
  {
    id: 'udn',
    name: '聯合新聞網',
    aliases: ['udn'],
    scope: '聯合新聞網刊登的自製及聯合報新聞，不含其他媒體授權轉載的稿件。',
    url: 'https://udn.com/news/index',
  },
  // https://www.setn.com/about
  {
    id: 'setn',
    name: '三立新聞網',
    aliases: ['SETN', '三立新聞'],
    scope: '三立新聞網的圖文與影音，包含站內的三立新聞台及三立 iNEWS 報導。',
    url: 'https://www.setn.com/',
  },
  // https://www.rti.org.tw/content?uid=36
  {
    id: 'rti',
    name: '央廣',
    aliases: ['中央廣播電臺', 'Rti'],
    scope: '央廣的廣播新聞與網站報導，與中央通訊社分開評估。',
    url: 'https://www.rti.org.tw/',
  },
  // https://service.ltn.com.tw/about
  {
    id: 'ltn',
    name: '自由時報',
    aliases: ['自由電子報', 'LTN'],
    scope: '自由時報紙本及電子報的新聞報導，不含讀者投書。',
    url: 'https://news.ltn.com.tw/',
  },
  // https://www.cts.com.tw/about 及 https://www.cts.com.tw/about/milestones
  {
    id: 'cts',
    name: '華視新聞',
    aliases: ['華視新聞網', 'CTS'],
    scope: '華視主頻、華視新聞資訊台與華視新聞網的報導，公視新聞另列。',
    url: 'https://news.cts.com.tw/',
  },
  // https://news.tvbs.com.tw/about-us
  {
    id: 'tvbs',
    name: 'TVBS 新聞',
    aliases: ['TVBS 新聞網', 'TVBS NEWS'],
    scope: 'TVBS 新聞台和新聞網的報導，不含其他節目主持人的個人發文。',
    url: 'https://news.tvbs.com.tw/',
  },
]
