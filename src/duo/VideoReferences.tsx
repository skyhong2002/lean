import { channelsFor } from './Logo'

const external = { target: '_blank', rel: 'noreferrer noopener' }
export function VideoReferences({ id, period }: { id: string; period: string }) {
  const channels = channelsFor(id)
  if (!channels.length) return null
  const [from, to] = period.replaceAll('/', '-').split(' – ')
  return (
    <details className="pl-detail pl-video">
      <summary>影音參考 · {channels.length} 個頻道</summary>
      {channels.map((channel) => (
        <div key={channel.youtubeId}>
          <a className="pl-link" {...external} href={'https://www.youtube.com/channel/' + channel.youtubeId}>
            {channel.title} · YouTube ↗
          </a>
          {channel.referenceOnly && <small>僅供參考，未列入分析。</small>}
          {channel.note && <small>{channel.note}</small>}
          {channel.id ? (
            <a
              className="pl-link"
              {...external}
              href={
                'https://youtube.observe.tw/videos?' +
                new URLSearchParams({ channelId: channel.id, from, to })
              }
            >
              有影 · 近 28 天影片 ↗
            </a>
          ) : (
            <small>有影目錄暫查不到此頻道。</small>
          )}
        </div>
      ))}
    </details>
  )
}
