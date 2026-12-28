// 2026-12-27 以有影儀表板 https://youtube.observe.tw/api/v1/channels 的 id、youtubeId、title、
// 頻道簡介和 /api/v1/channels/{id}/videos 的報導核對。鍵為網站雷達網域，不代表名次。
// 2026-12-28 另查官網及 YouTube 的頻道 ID。僅供參考的節目不納入分析來源。
// 實際分析仍需逐片核對期間、議題、原始來源並去重。
export type VideoLink = { youtubeId: string; title: string; note?: string }
export type TrackedChannel = VideoLink & { id: string; referenceOnly?: boolean }
export const rankedChannels: Record<string, TrackedChannel[]> = {
  // https://tw.news.yahoo.com/politics 頁尾連至 @YahooTWlisten
  'tw.news.yahoo.com': [{
    id: '269', youtubeId: 'UCxZfa0CeFxtTw3ukM8B-75w', title: 'Yahoo風向', referenceOnly: true,
    note: 'Yahoo TV 政論節目。來賓發言不代表 Yahoo 新聞編輯部。',
  }],
  'setn.com': [
    { id: '1635', youtubeId: 'UCIU8ha-NHmLjtUwU7dFiXUA', title: '三立新聞網SETN' },
    { id: '39', youtubeId: 'UC2TuODJhC03pLgd6MpWP0iw', title: '三立新聞LIVE' },
    { id: '270', youtubeId: 'UCoNYj9OFHZn3ACmmeRCPwbA', title: '三立財經iNEWS' },
    { id: '204', youtubeId: 'UCYmhYF5J404whZ6wu4SX_aA', title: 'SETN LIVE' },
  ],
  'udn.com': [
    { id: '185', youtubeId: 'UC2M61YK4ntt9iK-23XhDwcw', title: 'udn video' },
    { id: '2921', youtubeId: 'UCEt9Vy6Kz4GKlePLgIJbtoA', title: '聯合報 UDN' },
  ],
  'ettoday.net': [
    { id: '267', youtubeId: 'UCl3aKvzB7uC5mTlVEWiCogA', title: 'ETtoday新聞雲' },
    { id: '1143', youtubeId: 'UC01L9NpVeyBqlkACS6qAPRg', title: 'ETtoday LIVE' },
  ],
  'ltn.com.tw': [
    { id: '187', youtubeId: 'UCrbctXCueK60wHFE2o8YL-Q', title: '自由時報電子報' },
    { id: '1195', youtubeId: 'UCXN1qQ7whGVP5JbgqS-4x_A', title: '自由追新聞' },
  ],
  'nownews.com': [{ id: '354', youtubeId: 'UCg8EwsqYmiw7G267xxPyXsg', title: 'NOWNEWS' }],
  'tvbs.com.tw': [
    { id: '404', youtubeId: 'UC5nwNW4KdC0SzrhF9BXEYOQ', title: 'TVBS NEWS' },
    { id: '1140', youtubeId: 'UCEkLHyknJ6DJTpwRSJna9QQ', title: 'TVBS新聞網' },
    { id: '1121', youtubeId: 'UCL0_NxCvkcXwZHpvqgMZY-A', title: 'TVBS選新聞' },
    { id: '2396', youtubeId: 'UCXbgd51IENr0Zu2gOhDVw7w', title: 'TVBS World Taiwan' },
  ],
  'chinatimes.com': [{ id: '41', youtubeId: 'UCmdVfsLHu18lCkKYXSOGUxg', title: '中時新聞網' }],
  'mirrormedia.mg': [{ id: '48', youtubeId: 'UCYkldEK001GxR884OZMFnRw', title: '鏡週刊' }],
  'storm.mg': [{ id: '1066', youtubeId: 'UCwWXGnvVmi-6Sfx2wf8S8tQ', title: '風傳媒 The Storm Media' }],
  'ebc.net.tw': [
    { id: '407', youtubeId: 'UCR3asjvr_WAaxwJYEDV_Bfw', title: '東森新聞 CH51' },
    { id: '210', youtubeId: 'UCeQZRoB7L6vKnR8T7y1lt9A', title: '東森新聞 EBC LIVE' },
  ],
  // @LINETODAYWORLD 的頻道簡介明列 LINE TODAY 自製。
  'today.line.me': [{
    id: '515', youtubeId: 'UCmMnzrvnsSnv-0u9M1Rxiqw', title: 'TODAY 看世界',
    note: 'LINE TODAY 自製國際新聞節目。請區分自製內容與合作媒體供稿。',
  }],
  'cna.com.tw': [
    { id: '1346', youtubeId: 'UC7ymKGCl6EVLh7z6sq7TBZA', title: '中央社' },
    { id: '3407', youtubeId: 'UC8wFdKaW30DbwykDUs_b09w', title: '中央社政經中心' },
    { id: '2376', youtubeId: 'UCTes1ICpeBWxyQrVQdCx1sQ', title: '中央社北部地方組' },
    { id: '1273', youtubeId: 'UCih6yZpuc5iJq1sUjMV31hA', title: '中央社中部地方組' },
    { id: '3722', youtubeId: 'UCZxxu-aBOsQqrzEQOoTrI6Q', title: '中央社南部地方組' },
    { id: '528', youtubeId: 'UCVNbTzo72WMFZUN9_sdBpBA', title: '中央社攝影看世界' },
  ],
  'nextapple.com': [{ id: '2126', youtubeId: 'UC-nyoCh8UmaRic641ZZ8eNw', title: '壹蘋新聞網' }],
  'ftvnews.com.tw': [
    { id: '96', youtubeId: 'UC2VmWn8dAqkzlQqvy02E1PA', title: '民視新聞網 Formosa TV News network' },
    { id: '3064', youtubeId: 'UCVr1FFIHt1xoXNH4udpmPBw', title: '民視在現場' },
  ],
  'worldjournal.com': [],
  'ctinews.com': [{ id: '405', youtubeId: 'UCpu3bemTQwAU8PqM4kJdoEQ', title: '中天新聞' }],
  'ftnn.com.tw': [{ id: '2576', youtubeId: 'UCSiS_dpGh_mArJcFqr64O6g', title: 'FTNN 新聞網' }],
  'newtalk.tw': [{ id: '2241', youtubeId: 'UCD4Fd_NGg7EmwZqzp_SEZRg', title: 'Newtalk News' }],
  'mirrordaily.news': [{ id: '3479', youtubeId: 'UCeN_H2EG1U6StWZhlBEWjjg', title: '鏡報' }],
  'taisounds.com': [{ id: '1030', youtubeId: 'UCuPCDG8KmljnIJXR7Xos_9w', title: '太報 TaiSounds' }],
  'news.pts.org.tw': [
    { id: '76', youtubeId: 'UCexpzYDEnfmAvPSfG4xbcjA', title: '公視新聞網' },
    { id: '1674', youtubeId: 'UCNQ4H3GxXOpvXEDSSd7NVOg', title: '公視台語台新聞' },
    { id: '3226', youtubeId: 'UCGbstUKZXfhj9truEza1gIg', title: '公視台語台南部中心' },
    { id: '1252', youtubeId: 'UCcjFbp8_ORsRuLhwpBAez-Q', title: '公視手語新聞 PTS Sign Language News' },
    { id: '223', youtubeId: 'UCMrvGhKsPr4mxbDmMEr1R2A', title: 'PTS News tiếng Việt / Indonesia / ภาษาไทย 公視越印泰語新聞' },
    { id: '57', youtubeId: 'UCMDcOT4z7GS1SRGG2g7z43g', title: '公視P#新聞實驗室' },
  ],
  'ctwant.com': [
    { id: '1101', youtubeId: 'UCZtUbkty-OfR4_AQ4B0GtQA', title: 'CTWANT' },
    { id: '2690', youtubeId: 'UCjFsTtCn47ZW7QsevvQYgXQ', title: 'CTWANT NEWS' },
  ],
  'upmedia.mg': [
    { id: '1155', youtubeId: 'UCcO7MzLG-NNa3ndE_zklLdg', title: '上報 UP MEDIA' },
    { id: '3571', youtubeId: 'UCqzNo7a0rA9O01ygMAYujOw', title: '上報即時新聞' },
  ],
  'thenewslens.com': [{ id: '132', youtubeId: 'UC4bokYuSrVGpI6_WYv7Gdbw', title: 'The News Lens 關鍵評論網' }],
  'mnews.tw': [
    { id: '1405', youtubeId: 'UC4LjkybVKXCDlneVXlKAbmw', title: '鏡新聞' },
    { id: '2526', youtubeId: 'UC242eFnHfgrFid9v4ejH5Fw', title: '鏡電視直播台' },
  ],
  'rti.org.tw': [{ id: '531', youtubeId: 'UCdOJAN1W_Y8yQZrnOW4yKKQ', title: 'Rti中央廣播電臺' }],
  'news.cts.com.tw': [
    { id: '274', youtubeId: 'UCDCJyLpbfgeVE9iZiEam-Kg', title: '華視新聞 CH52' },
    { id: '1190', youtubeId: 'UCoY-b9bOmeEbGBoKt8erCZw', title: '華視台語頻道' },
    { id: '3638', youtubeId: 'UCsU_H346bJEF5hS6zszYTMw', title: '華視新聞高峰會' },
    { id: '3921', youtubeId: 'UClNO-leFBsGr5XEi5yce-Ew', title: '華視新聞雜誌' },
  ],
  'epochtimes.com': [{ id: '1326', youtubeId: 'UCAk-SBMZp79a4k2CAqqoDLQ', title: '大紀元新聞網' }],
  'n.yam.com': [],
}

// 頻道身分已核對，但有影公開目錄尚查不到對應編號。只供讀者開啟原頻道。
export const youtubeOnly: Partial<Record<string, VideoLink>> = {
  // https://www.worldjournal.com/wj/story/124211/9961501 內的「世網YouTube」
  'worldjournal.com': { youtubeId: 'UCkohPTwjkan3z7_cPylpTKg', title: '世界新聞網 World Journal' },
  // https://n.yam.com/Article/20211213663732 嵌入影片 tqfYIA7ZL8I，影片簡介連回同文。
  'n.yam.com': {
    youtubeId: 'UC_2dHXoVBGjPNXrVv6LxT8A', title: '蕃小編（蕃新聞）',
    note: '歷史影音，含合作供稿。未核實近期政治報導。',
  },
}

export const youtubeUrl = (channel: VideoLink) => 'https://www.youtube.com/channel/' + channel.youtubeId
