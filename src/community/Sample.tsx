import { CHANNELS, type Channel, type Report } from './types'

export const CHANNEL_LABELS: Record<Channel, string> = {
  direct: '直接造訪',
  social: '社群平台',
  community: '群組或社團',
  unknown: '未知或未提供',
}

export function Sample({ report }: { report: Report }) {
  const { sample, counts } = report
  return (
    <details className="community-note">
      <summary>自願樣本無法代表全台民意，查看來源與偏差</summary>
      <p>主動填答的人可能集中在特定社群，使某些看法占比較高。沒看到邀請、未提交或未作答的人都未納入。</p>
      <p>接觸不足 {counts.unfamiliar} 份，有接觸但難判斷 {counts.unsure} 份，略過 {counts.skip} 份。接觸不足可能包含完全沒看過，略過者的接觸情形未知。</p>
      {sample ? (
        <>
          <p>自填招募管道／{CHANNELS.map(channel =>
            CHANNEL_LABELS[channel] + ' ' + (sample.channels[channel] ?? 0) + ' 份'
          ).join('、')}</p>
          {sample.maxShift === null ? (
            <p>缺少單一可辨識的主要管道，或分組後的回覆未達公開門檻，無法比較。</p>
          ) : (
            <p>排除回覆最多的管道後，各選項占比與原分布相比，最大變動為 {sample.maxShift.toFixed(1)} 個百分點（含接觸不足與略過）。</p>
          )}
        </>
      ) : <p>為保護填答者，管道分布與排除主要管道後的比較未公開。</p>}
    </details>
  )
}
