import { createHash } from 'node:crypto'
import type { Bundle } from '../src/play/feeds.ts'

// Mirror reportPhotos.py's reviewed publisher directories, including the bucket
// or nested photo URL for shared CDNs. The live server needs no offline files.
const roots = new Map<string, string[]>([
  ['anntw', ['assets.anntw.com/assets/images/']],
  ['bccnews', ['bccnews.com.tw/wp-content/uploads/']],
  ['businesstoday', ['doqvf81n9htmm.cloudfront.net/data/crop_article/']],
  ['cdns', ['d1j71ui15yt4f9.cloudfront.net/wp-content/uploads/']],
  ['chinatimes', ['images.chinatimes.com/newsphoto/']],
  ['civilmedia', ['www.civilmedia.tw/wp-content/uploads/']],
  ['cmmedia', ['www.cmmedia.com.tw/file/']],
  ['cna', ['imgcdn.cna.com.tw/www/WebPhotos/']],
  ['cnews', ['cnews.com.tw/wp-content/uploads/']],
  ['cnyes', ['cimg.cnyes.cool/prod/news/']],
  ['coolloud', ['www.coolloud.org.tw/sites/default/files/images/']],
  ['ctitv', ['storage.ctinews.com/compression/files/']],
  ['cts', ['www.cts.com.tw/data/news/photo/', 'www.cts.com.tw/data/images/']],
  ['ctwant', ['static.ctwant.com/images/cover/']],
  ['ebc', ['img.news.ebc.net.tw/EbcNews/news/']],
  ['einfo', ['e-info.org.tw/images/']],
  ['epochtimes', ['i.epochtimes.com/assets/uploads/']],
  ['eracom', ['image.nexttv.com.tw/material/news/']],
  ['ettoday', ['cdn2.ettoday.net/images/']],
  ['fountmedia', ['fountmedia.s3.ap-northeast-1.amazonaws.com/article/']],
  ['ftnn', ['i01.ftnn.com.tw/a/']],
  ['ftv', ['cdn.ftvnews.com.tw/manasystem/FileData/News/']],
  ['gvm', ['imgs.gvm.com.tw/upload/gallery/']],
  ['i_meihua', ['www.i-meihua.com/FileUploads/ArticlePhoto/']],
  ['knews', ['static.kmedia.com.tw/prd/']],
  ['ksnews', ['www.ksnews.com.tw/wp-content/uploads/']],
  ['ltn', ['img.ltn.com.tw/Upload/']],
  ['matsu_news', ['www.matsu-news.gov.tw/uploads/news/']],
  ['mirror', ['v3-statics.mirrormedia.mg/images/']],
  ['mirrordaily', ['statics-prod.mirrordaily.news/images/']],
  ['mnews', ['statics.mnews.tw/images/']],
  ['musou', ['storage.googleapis.com/core-v24-uploads/uploads/']],
  ['newtalk', ['s.newtalk.tw/album/']],
  ['nextapple', ['static-cdn.nextapple.tw/prod/']],
  ['nexttv', ['image.nexttv.com.tw/material/news/']],
  ['nownews', ['media.nownews.com/nn_media/']],
  ['people', ['www.peoplenews.tw/wp-content/uploads/']],
  ['pts', ['news-data.pts.org.tw/media/']],
  ['reporter', ['www.twreporter.org/images/']],
  ['rti', ['d1qd3zoyy91a2c.cloudfront.net/image/rti/']],
  ['setn', ['attach.setn.com/newsimages/']],
  ['storm', ['images.storm.mg/cloud/']],
  ['taipeitimes', ['img.taipeitimes.com/images/']],
  ['taisounds', ['cdn.taisounds.com/newsimages/']],
  ['taiwanplus', ['prod-img.taiwanplus.com/img/resize/']],
  ['taro', ['cdn.taronews.tw/files/']],
  ['tnl', ['bucket-image.inkmaginecms.com/version/social/']],
  ['today_line_me', ['today-obs.line-scdn.net/']],
  ['ttv', ['cdn.ttv.com.tw/manasystem/FileData/News/']],
  ['tvbs', ['news-images.tvbs.com.tw/api/v1/image/']],
  ['tyenews', ['i0.wp.com/tyenews.com/wp-content/uploads/', 'tyenews.com/wp-content/uploads/']],
  ['udn', ['pgw.udn.com.tw/gw/photo.php?u=https://uc.udn.com.tw/photo/']],
  ['upmedia', ['cdn.upmedia.mg/upfile/img/']],
  ['worldjournal', ['pgw.worldjournal.com/gw/photo.php?u=https://uc.udn.com.tw/photo/']],
  ['yahoo', ['s.yimg.com/lo/mysterio/api/']],
  ['ydn', ['www.ydn.com.tw/api/ugc_imagehandler.ashx?NFID=']],
  ['yam', ['ni.yam.com/']],
])

type Groups = Partial<Bundle['rows'][number]>
type Photo = { data: Buffer; type: string }
type Link = {
  url: string
  expires: number
  pending?: Promise<Photo | undefined>
  retryAfter?: number
}
const maxBytes = 2 * 1024 * 1024
const links = new Map<string, Link>()
const photos = new Map<Link, { photo: Photo; expires: number }>()
let cachedBytes = 0

function approvedURL(id: string, raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 4096 || /[\\#\x00-\x20\x7f]/.test(raw)) return
  const root = roots.get(id)?.find((prefix) => raw.startsWith('https://' + prefix))
  if (!root) return
  const url = URL.parse(raw)
  if (!url || !url.href.startsWith('https://' + root) || url.href.length > 4096) return
  // Check the original suffix too, before URL normalization can erase traversal.
  // A gateway's fixed nested URL must not be overridden by another parameter.
  try {
    const suffix = decodeURIComponent(raw.slice(('https://' + root).length))
    if (
      !suffix ||
      /^[/&?]|[\\#\x00-\x1f\x7f]|%[a-f0-9]{2}|:\/\//i.test(suffix) ||
      /(?:^|\/)\.\.?(?:$|[/;?&])/.test(suffix) ||
      /[?&;](?:u|nfid)=/i.test(suffix)
    ) return
    return url.href
  } catch { return }
}

function forgetPhoto(link: Link) {
  const cached = photos.get(link)
  if (cached) {
    cachedBytes -= cached.photo.data.length
    photos.delete(link)
  }
}

// Registration, never a browser request, renews the lifetime of a link.
function thumbnail(url: string) {
  const hash = createHash('sha256').update(url).digest('hex')
  const now = Date.now()
  const previous = links.get(hash)
  const link = previous && previous.expires > now ? previous : { url, expires: 0 }
  if (previous && previous !== link) forgetPhoto(previous)
  link.expires = now + 15 * 60_000
  links.delete(hash)
  links.set(hash, link)
  for (const [key, oldest] of links) {
    if (links.size <= 1024 && oldest.expires > now) break
    forgetPhoto(oldest)
    links.delete(key)
  }
  return '/media/report/' + hash
}

export function withThumbnails(id: string, groups: Groups): Groups {
  const result = { ...groups }
  for (const key of ['legislature', 'lawmaker', 'politics', 'reference'] as const) {
    const group = groups[key]
    if (!group) continue
    const articles = group.articles.map(({ image, thumbnail: _, ...article }) => {
      const url = approvedURL(id, image)
      return url ? { ...article, thumbnail: thumbnail(url) } : article
    })
    result[key] = { ...group, articles }
  }
  return result
}

function matches(type: string, data: Buffer) {
  if (type === 'image/jpeg') return data.subarray(0, 3).toString('hex') === 'ffd8ff'
  if (type === 'image/png') return data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
  return (
    type === 'image/webp' &&
    data.toString('latin1', 0, 4) === 'RIFF' &&
    data.toString('latin1', 8, 12) === 'WEBP'
  )
}

async function download(url: string): Promise<Photo | undefined> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(5000),
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'image/webp,image/jpeg,image/png', 'Accept-Encoding': 'identity' },
  })
  if (!response.body) return
  const reader = response.body.getReader()
  try {
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const type = mime === 'image/jpg' || mime === 'jpg' ? 'image/jpeg' : mime
    const encoding = response.headers.get('content-encoding')?.toLowerCase()
    const declared = response.headers.get('content-length')
    const length = declared === null ? maxBytes : Number(declared)
    if (
      response.status !== 200 ||
      response.redirected ||
      (encoding && encoding !== 'identity') ||
      !type ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(type) ||
      !Number.isSafeInteger(length) ||
      length <= 0 ||
      length > maxBytes
    ) return
    // Keep a single bounded buffer even if the server sends many tiny chunks.
    const buffer = Buffer.allocUnsafe(length)
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.length > buffer.length) return
      buffer.set(value, size)
      size += value.length
    }
    if (declared !== null && length !== size) return
    const data = buffer.subarray(0, size)
    if (matches(type, data)) return { data: length === size ? buffer : Buffer.from(data), type }
  } finally {
    await reader.cancel()
  }
}

let active = 0
const waiting: (() => void)[] = []

async function load(hash: string, link: Link) {
  if (active < 4) active++
  else await new Promise<void>((resolve) => waiting.push(resolve))
  try {
    if (links.get(hash) !== link || link.expires <= Date.now()) return
    const photo = await download(link.url).catch(() => undefined)
    if (links.get(hash) !== link || link.expires <= Date.now()) return
    if (!photo) {
      link.retryAfter = Date.now() + 30_000
      return
    }
    photos.set(link, { photo, expires: Date.now() + 5 * 60_000 })
    cachedBytes += photo.data.length
    for (const oldest of photos.keys()) {
      if (cachedBytes <= 16 * 1024 * 1024) break
      forgetPhoto(oldest)
    }
    return photo
  } finally {
    const next = waiting.shift()
    if (next) next()
    else active--
  }
}

export async function reportPhoto(hash: string): Promise<Photo | undefined> {
  const link = links.get(hash)
  const now = Date.now()
  if (!link || link.expires <= now || (link.retryAfter ?? 0) > now) return
  const cached = photos.get(link)
  if (cached && cached.expires > now) return cached.photo
  if (link.pending) return link.pending
  if (waiting.length >= 8) return
  forgetPhoto(link)
  link.pending = load(hash, link).finally(() => {
    link.pending = undefined
  })
  return link.pending
}
