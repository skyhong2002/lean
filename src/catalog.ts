import type { Media } from './model'

// 離線版保留最初的八家。正式站依網站雷達前 30 名核對新文易數品牌，完整目錄供歷史紀錄查詢。
// 2026-12-26 核對各站名稱與下列官方說明。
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

// 2026-12-27 核對新文易數 /api/v1/media-stats、各媒體近期報導與來源目錄。
// 用 publisher 列出的媒體只評自採稿件。彙整平台另列觀察範圍。
function publisher(id: string, name: string, url: string, ...aliases: string[]): Media {
  return { id, name, aliases, url, scope: `以${name}自行採編的新聞與影音為範圍，不含轉載稿、投書及其他品牌的報導。` }
}

// 以固定代碼連結歷史回答，不隨當日發稿量或來源的政治分類調整順序。
export const ALL_MEDIA: readonly Media[] = [
  ...MEDIA,
  publisher('ftv', '民視新聞網', 'https://www.ftvnews.com.tw/', '民視', 'FTV'),
  publisher('chinatimes', '中時新聞網', 'https://www.chinatimes.com/', '中時', '中國時報', 'China Times'),
  publisher('ettoday', 'ETtoday 新聞雲', 'https://www.ettoday.net/', 'ETtoday', '東森新聞雲'),
  publisher('udnmoney', '經濟日報', 'https://money.udn.com/', 'UDN Money'),
  publisher('nownews', 'NOWnews今日新聞', 'https://www.nownews.com/', '今日新聞', 'NOWnews'),
  publisher('ctitv', '中天新聞網', 'https://ctinews.com/', '中天', 'CTI'),
  publisher('ftnn', 'FTNN新聞網', 'https://www.ftnn.com.tw/', 'FTNN'),
  publisher('storm', '風傳媒', 'https://www.storm.mg/', 'The Storm Media'),
  publisher('nextapple', '壹蘋新聞網', 'https://news.nextapple.com/', '壹蘋', 'Next Apple'),
  publisher('ebc', '東森新聞', 'https://news.ebc.net.tw/', 'EBC'),
  publisher('mirrordaily', '鏡報', 'https://www.mirrordaily.news/', 'Mirror Daily'),
  publisher('taisounds', '太報', 'https://www.taisounds.com/', 'TaiSounds'),
  publisher('cdns', '中華新聞雲', 'https://www.cdns.com.tw/', '中華日報', 'CDNS'),
  publisher('newtalk', 'Newtalk新聞', 'https://newtalk.tw/', '新頭殼', 'Newtalk'),
  publisher('mirror', '鏡週刊', 'https://www.mirrormedia.mg/', 'Mirror Media'),
  publisher('ctwant', 'CTWANT', 'https://www.ctwant.com/', '周刊王'),
  publisher('knews', '知新聞', 'https://www.knews.com.tw/', 'Knews'),
  publisher('mnews', '鏡新聞', 'https://www.mnews.tw/', '鏡電視', 'Mnews'),
  publisher('taipeitimes', 'Taipei Times', 'https://www.taipeitimes.com/', '台北時報'),
  publisher('ttv', '台視新聞網', 'https://news.ttv.com.tw/', '台視', 'TTV'),
  publisher('upmedia', '上報', 'https://www.upmedia.mg/', 'Up Media'),
  publisher('ksnews', '更生新聞網', 'https://www.ksnews.com.tw/', '更生日報'),
  publisher('ydn', '青年日報', 'https://www.ydn.com.tw/', 'YDN'),
  publisher('cnyes', '鉅亨網', 'https://news.cnyes.com/', 'Anue', 'cnYES'),
  publisher('i_meihua', '梅花新聞網', 'https://www.i-meihua.com/', '梅花新聞'),
  publisher('nexttv', '壹電視', 'https://www.nexttv.com.tw/NextTV/News/', 'Next TV'),
  publisher('tyenews', '桃園電子報', 'https://tyenews.com/', 'TYENews'),
  publisher('eracom', '年代新聞', 'https://www.eracom.com.tw/EraNews/', '年代', 'Era News'),
  publisher('daai', '大愛電視', 'https://www.daai.tv/news/', '大愛新聞', 'Da Ai TV'),
  publisher('people', '民報', 'https://www.peoplenews.tw/', 'People News'),
  publisher('cnews', '匯流新聞網', 'https://cnews.com.tw/', 'CNEWS'),
  publisher('businesstoday', '今周刊', 'https://www.businesstoday.com.tw/', 'Business Today'),
  publisher('tnl', '關鍵評論網', 'https://www.thenewslens.com/', 'The News Lens', 'TNL'),
  publisher('taro', '芋傳媒', 'https://taronews.tw/', 'Taro News'),
  publisher('matsu_news', '馬祖日報', 'https://www.matsu-news.gov.tw/', '馬報'),
  publisher('cmmedia', '信傳媒', 'https://www.cmmedia.com.tw/', 'CM Media'),
  publisher('bccnews', '中廣新聞網', 'https://bccnews.com.tw/', '中廣', 'BCC'),
  publisher('gvm', '遠見雜誌', 'https://www.gvm.com.tw/', '遠見', 'GVM'),
  publisher('hakkatv', '客家電視台', 'https://www.hakkatv.org.tw/', '客台', 'Hakka TV'),
  publisher('taiwanplus', 'TaiwanPlus', 'https://www.taiwanplus.com/news/', 'Taiwan Plus'),
  publisher('reporter', '報導者', 'https://www.twreporter.org/', 'The Reporter'),
  publisher('fountmedia', '放言', 'https://www.fountmedia.io/', 'Fount Media'),
  publisher('anntw', '台灣醒報', 'https://anntw.com/', '醒報'),
  publisher('civilmedia', '公民行動影音紀錄資料庫', 'https://www.civilmedia.tw/', '公庫'),
  publisher('einfo', '環境資訊中心', 'https://e-info.org.tw/', '環資'),
  publisher('newsmarket', '上下游新聞', 'https://www.newsmarket.com.tw/', '上下游'),
  publisher('coolloud', '苦勞網', 'https://www.coolloud.org.tw/', 'Coolloud'),
  publisher('musou', '沃草', 'https://watchout.tw/', 'Watchout'),
  {
    id: 'yahoo',
    name: 'Yahoo新聞',
    aliases: ['Yahoo奇摩新聞', 'Yahoo News', '奇摩新聞'],
    scope: '只看 Yahoo 新聞編輯部的自製報導，不含合作媒體轉載稿。',
    url: 'https://tw.news.yahoo.com/',
  },
  {
    id: 'today_line_me',
    name: 'LINE TODAY',
    aliases: ['LINE新聞', 'LINE TODAY 台灣'],
    scope: '觀察你在 LINE TODAY 台灣版看到的新聞選題與呈現。合作媒體的稿件觀點歸原作者。',
    url: 'https://today.line.me/tw/v3/tab',
  },
  publisher('worldjournal', '世界新聞網', 'https://www.worldjournal.com/wj/index', '世界日報', 'World Journal'),
  publisher('epochtimes', '大紀元', 'https://www.epochtimes.com/', '大紀元新聞網', 'The Epoch Times'),
  {
    id: 'yam',
    name: '蕃新聞',
    aliases: ['yam蕃新聞', '蕃薯藤新聞'],
    scope: '觀察你在蕃新聞看到的新聞選題與呈現。各供稿媒體的報導請依原署名分開判斷。',
    url: 'https://n.yam.com/',
  },
]
