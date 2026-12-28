import type { TrackedChannel } from '../insights/rankedChannels'

// 2026-12-28 本機分享圖卡的榜外補充。逐一核對有影 /api/v1/channels 的兩種 ID、
// /api/v1/channels/{id}/videos 的實際內容及 YouTube 頻道自介，僅計自家新聞影音。
// 報導者官網連至 @TwreporterOrg（UCbWm0FTcQgRyc--ZsAzGcRA），有影以 ID 查無結果。
export const extraChannels: Record<string, TrackedChannel[]> = {
  ttv: [
    // https://news.ttv.com.tw/ 連至 /user/ttvnewsview，現為 @TTV_NEWS。
    { id: '406', youtubeId: 'UC8ROUUjHzEQm-ndb69CX8Ww', title: '台視新聞 TTV NEWS' },
    // @TTVLIVE 自介為台視新聞，@TTVNEWSPGM 為台視授權新聞節目，均有近期新聞。
    { id: '456', youtubeId: 'UCzZe-zMu-YgVFQfDmsFG_VQ', title: 'TTV LIVE 台視直播' },
    { id: '1650', youtubeId: 'UCvGDido11TLYknIt0mx6wJw', title: 'TTV台視新聞節目' },
  ],
  // https://www.peoplenews.tw/ 直接列出此 ID。排除「人民報」及「世界民報」。
  people: [{ id: '3943', youtubeId: 'UC9nIfXmt_YvTIN3Ed_f77Gg', title: '民報' }],
  // @edn1516 影片說明連回 money.udn.com，與聯合新聞網主頻分開計。
  udnmoney: [{ id: '1481', youtubeId: 'UCUopc5tlSTMgBsZaP4PItRA', title: '經濟日報EDN' }],
  // www.knews.com.tw 官網連至 @knewstw。
  knews: [{ id: '3419', youtubeId: 'UC3EIMNrGlxElFH15_IkdPvQ', title: '知新聞' }],
  // 以下四家官網分別直接指向相同頻道 ID。壹電視舊網址 /user/twnexttv 亦相符。
  ydn: [{ id: '938', youtubeId: 'UC47PT9tQ-onpq37O6fVZBIg', title: '青年日報Youth Daily News' }],
  cnyes: [{ id: '2785', youtubeId: 'UCHzw1et1X2fdz1VsXLO8nlw', title: 'Anue鉅亨' }],
  i_meihua: [{ id: '3196', youtubeId: 'UCLa-sQxLtHctONoejFQL8pg', title: '梅花新聞網' }],
  nexttv: [{ id: '350', youtubeId: 'UC6hWBu1hfbNNk8Yeokd5aZQ', title: '壹電視NEXT TV' }],
  // tyenews.com 連至 @tyenews；年代官網連至 CH50，排除藝文節目。
  tyenews: [{ id: '4048', youtubeId: 'UCuZ9EmyeYPS7tBNW9a5Edmw', title: '桃園電子報' }],
  eracom: [{ id: '432', youtubeId: 'UCHBv5vSp3pETSLq8oWTsmqA', title: '年代新聞CH50' }],
  // @DaaiWorldNews 的大愛新聞自介及署名影片。排除戲劇及全台綜合頻道。
  daai: [{ id: '1389', youtubeId: 'UC4NL28kbpJjq42NM9XLN2Rw', title: '大愛新聞DaaiNews' }],
  // 頻道自介列匯流影音團隊及原創節目，近期新聞標題均有 CNEWS 署名。
  cnews: [{ id: '522', youtubeId: 'UCciBAhIME9MQEmGbBPnh44g', title: 'CNEWS匯流新聞網' }],
  // @信傳媒 的地方新聞與「城市驚嘆號」，包含過往刊出的報導。
  cmmedia: [{ id: '3352', youtubeId: 'UCLe9bPt-OpIUm_0utD9cb-g', title: '信傳媒' }],
  // @中廣新聞網BCC 自介與「千秋萬事」一致，不含中廣流行網。
  bccnews: [{ id: '1204', youtubeId: 'UCkqrvXuqW7dN3E2_4v8Ha5Q', title: '中廣新聞網' }],
  // @gvm2517 為 1986 年創刊的遠見雜誌，排除同名時事評論頻道。
  gvm: [{ id: '2793', youtubeId: 'UCUC50dOpG-Sdn1unQDRn2ag', title: '遠見雜誌' }],
  // @hakkatvnews 客庄報導與客家新聞節目。
  hakkatv: [{ id: '1147', youtubeId: 'UCv-xeIaa6hSw8BuEyCzIg7Q', title: '客家新聞 Hakka News' }],
  // https://www.taiwanplus.com/news/ 直接連至 @TaiwanPlusNews。@TaiwanPlusLive 收錄新聞直播。
  taiwanplus: [
    { id: '1701', youtubeId: 'UCCJBSLNtozkO-NqjpPZujiQ', title: 'TaiwanPlus News' },
    { id: '2588', youtubeId: 'UC7c6rvyAZLpKGk8ttVnpnLA', title: 'TaiwanPlus Livestream' },
  ],
  // https://watchout.tw/ 的 /c/WatchoutTW 連至此 ID，影片含「2026 立法院年度總回顧｜沃草」。
  musou: [{ id: '2417', youtubeId: 'UCXSMxOH8hpWYbNd7LgLi1sA', title: 'WatchoutTW' }],
}
