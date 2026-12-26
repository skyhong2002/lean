import { MediaMark } from '../art/MediaMark'
import { DirectoryStatus, useMedia } from '../live'

const external = { target: '_blank', rel: 'noopener noreferrer' }
const timeZone = 'Asia/Taipei'
const day = new Intl.DateTimeFormat('sv-SE', { timeZone })
const timestamp = new Intl.DateTimeFormat('zh-TW', {
  timeZone, dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23',
})

export function Articles() {
  const { media, data, live, expired } = useMedia()
  const end = data && !expired ? Date.parse(data.generatedAt) : NaN
  const days = Number.isFinite(end) ? [day.format(end - 86_400_000), day.format(end)] : []
  return <section>
    <h2>各媒體近 24 小時收錄篇數</h2>
    {!live ? <p>本機版未連接即時資料。</p> :
      expired ? <p role="status">統計已過期，暫停顯示。</p> :
      !data ? <DirectoryStatus /> :
      <>
        <p>統計時間 <time dateTime={data.generatedAt}>{timestamp.format(end)}</time>（台北）。點選媒體名稱，查看新文易數持續更新的文章清單。</p>
        <dl>
          {data.media.map(({ id, name, last24h }) => {
            const outlet = media?.find(item=>item.id===id)
            return (
            <div key={id}>
              <dt>{outlet && <MediaMark media={outlet}/>}<a href={`https://tag.observe.tw/media/${encodeURIComponent(id)}/?hours=24`} {...external}>{name}</a></dt>
              <dd>{last24h == null ? '缺資料' : `${last24h.toLocaleString('zh-TW')} 篇`}</dd>
            </div>
          )})}
        </dl>
        <p>0 篇表示新文易數未收錄到符合條件的報導，可能與收錄延遲有關。缺資料的媒體不補零。</p>
      </>}
    <h3>同一件事，各家怎麼報？</h3>
    <p>打開新文易數的事件表，選擇事件查看「各媒體報導量」和「標題對照」，再從各篇報導回到原站。事件表依台北日期分頁，範圍與近 24 小時不同。</p>
    <p>{days.length ? days.map(date => (
      <span key={date}><a href={`https://tag.observe.tw/event/?day=${date}`} {...external}>{date} 事件表</a>　</span>
    )) : <span><a href="https://tag.observe.tw/event/" {...external}>最新事件表</a>　</span>}<a href="https://tag.observe.tw/topic/" {...external}>各家媒體議題表</a></p>
    <details>
      <summary>如何計算篇數與對照報導？</summary>
      <p>資料來源：<a href="https://tag.observe.tw/api/v1/media-stats" {...external}>新文易數 tag.observe.tw</a>。從統計時間回推 24 小時，依刊登時間計算，來源容許刊登時間超前 1 小時。排除待確認日期的文章、議題與專題入口頁。</p>
      <p>同一媒體的重複網址或同網址更新稿只計一篇。另開網址且分開收錄的更新稿各計一篇。聯播稿由不同媒體各自刊登、收錄時分別計數。篇數不代表事件數、原創量或閱讀量。</p>
      <p>事件串依標籤分群，可能錯收或漏收。標題對照最多涵蓋 14 天，每天按台北時間取最多 400 篇，同一媒體相同標題只列一次。不能從報導相似度推斷政治立場。</p>
      <p>依<a href="https://tag.observe.tw/api/" {...external}>公開資料說明</a>，擷取內文的公開期限為刊登後 7 天。標題與原文連結另依來源保存。標題與內文著作權屬原媒體，Lean 僅列統計與查閱連結。</p>
    </details>
  </section>
}
