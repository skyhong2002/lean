import { channelWindow } from './channelMetrics'

const source = 'https://youtube.observe.tw'
const external = { target: '_blank', rel: 'noopener noreferrer' }

export function People({ channelId, from, to }: { channelId: string, from: string, to: string }) {
  const range = channelWindow(from, to)
  if (!range) return null
  const days = (range.end - range.start) / 86_400_000
  const period = `?date=${to}&days=${days}`
  const channel = `${source}/channels/${channelId}`
  return <section>
    <h3>影片標題怎麼描述這個人？</h3>
    {days > 90 ? <p>有影儀表板的人物分析最多可查 90 天，請縮短上方日期範圍。</p> : <>
      <p>
        <a href={channel + '/ai/days' + period} {...external}>頻道每日事件 ↗</a>　
        <a href={channel + '/people' + period} {...external}>頻道提及人物 ↗</a>　
        <a href={`${source}/people?days=${days}&date=${to}`} {...external}>跨頻道人物動向 ↗</a>
      </p>
      <p>依上方日期查詢有影儀表板的事件。點選人名，在「事件時間線」看判斷依據和原影片。從單一事件進入時只看當天，從人物清單進入可看整段期間。部分頻道或日期尚無分析。</p>
      <p>人物頁上方列出跨頻道的語氣筆數、百分比與更新時間（台北）。用「頻道比較」看各台筆數。選擇頻道只會篩選時間線。</p>
      <details>
        <summary>提及和語氣怎麼算？</summary>
        <p>事件提到某人，引用的影片未必都提到此人。同名可能混在一起，別名也可能分開計算。</p>
        <p>AI 依影片標題對該人的描述判為正面、中立、負面或無法判斷。每人每片最多計一次。分母包含無法判斷的標題，排除未分析的標題。</p>
        <p>標題語氣不能代表整段影片、政治支持或讀者投票。<a href={source + '/people#method'} {...external}>有影儀表板的分類方法 ↗</a></p>
      </details>
    </>}
  </section>
}
