import { useMedia } from '../live'

const external = { target:'_blank', rel:'noopener noreferrer' }

export function SourceLinks({id,period}:{id:string;period:string}) {
  const site = useMedia().data?.ranking?.sites.find(s=>s.tagId===id)
  if (!site) return null
  const [from,to] = period.replaceAll('/','-').split(' – ')
  return <div className="source-links">
    <a href={'https://tag.observe.tw/media/'+id+'/'} {...external}>新文易數報導 ↗</a>
    {site.channels.length ? site.channels.map(({id:channelId,title})=>
      <a key={channelId} href={'https://youtube.observe.tw/videos?'+new URLSearchParams({channelId,from,to})} {...external}>
        {title} ↗
      </a>) : <span>尚無核對過的有影新聞頻道</span>}
  </div>
}
