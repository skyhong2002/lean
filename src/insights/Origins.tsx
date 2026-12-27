import { useMedia } from '../live'

const external = { target: '_blank', rel: 'noopener noreferrer' }
const taipei = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23',
})

function timestamp(value: string) {
  if (!Number.isFinite(Date.parse(value))) return '未提供'
  return <time dateTime={value}>{taipei.format(new Date(value))}</time>
}

export function Origins() {
  const { media, data, live, expired, error } = useMedia()
  return (
    <details className="origins">
      <summary>資料來源、更新時間與媒體對照</summary>
      <p><a href="https://tag.observe.tw/api/v1/media-stats" {...external}>新文易數公開統計</a>提供媒體名稱、圖示版本與近 24 小時的收錄統計。頁尾數字涵蓋新文易數全站，範圍比本期名單廣。</p>
      {!live ? <p>本機版未連接即時資料。</p> :
        expired ? <p role="status">資料已過期，暫停顯示。新文易數資料只採用五分鐘內的版本。</p> :
        !data ? <p role="status">{error ? '來源缺漏或無法讀取，暫無統計。' : '正在讀取新文易數資料…'}</p> :
        <>
          <p>新文易數更新時間 {timestamp(data.generatedAt)}，Lean 取得時間 {timestamp(data.fetchedAt)}（台北時間）。</p>
          <p>Lean 先比對網站雷達新聞排行與官方網站，以新文易數的媒體代碼（<code>media</code>）逐一對照。下列範圍用於作答，別名與旗下頻道不另計。</p>
          <ul className="guide-media">
            {media.map(({ id, name, url, aliases, scope }) => (
              <li key={id}>
                <div>
                  <a href={url} {...external}>{name}</a>（<code>{id}</code>）
                  {aliases.length > 0 && <small>別名含 {aliases.join('、')}</small>}
                  <p>{scope}</p>
                </div>
              </li>
            ))}
          </ul>
        </>}
      <p>統計缺漏時不補零。資料僅供辨識媒體與查閱統計，公開查詢不代表取得文章或圖示的重製授權。</p>
      <p>若有更名、重複或頻道歸屬疑義，請附媒體代碼與官方說明連結，<a href="https://github.com/skyhong2002/lean/issues/new" {...external}>在 GitHub 公開提出更正</a>。請勿附上個資或作答內容。</p>
    </details>
  )
}
