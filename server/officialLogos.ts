// Local play assets only. Run with Node 24 and Python 3 + Pillow.
// These URLs were read from the publishers' public pages and metadata.
// Pins identify visually checked source files, not
// permission to redistribute the marks. Recheck the source page on changes.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { channelLogos } from './channelLogos.ts'

const dir = 'private/logo-official'
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

// [publisher page, logo URL, reviewed SHA-256 of the original file]
// prettier-ignore
const reviewed: Record<string, [string, string, string]> = {
  ...channelLogos,
  businesstoday: ['https://www.businesstoday.com.tw/', 'https://doqvf81n9htmm.cloudfront.net/data/logo/logo2.png', 'b569609d270c3d94ac3fe23e27ff09075170206901bbd3391b7332c6d51a5d17'],
  cdn_news: ['https://cdn-news.org/', 'https://cdn-news.org/web/image/website/1/favicon?unique=141c74e', 'fdfc678fb901ae23559cc6ef8fc255b103e6191de77c58bbf81f8f599064749b'],
  cdns: ['https://www.cdns.com.tw/', 'https://d1j71ui15yt4f9.cloudfront.net/wp-content/uploads/2018/12/02215017/cropped-iTunesArtwork%401x-192x192.png', '15990c4eb99c68e058bf30679fe281539dae1d1a277c00ed738a57c4f2c388ae'],
  cnews: ['https://cnews.com.tw/', 'https://cnews.com.tw/wp-content/uploads/2023/11/2023-11-21_14-20-17_096509-192x192.jpg', 'e06ef74d246b5c57096b4bc2feee644cb36b24fd1c808abb24cba25e5cfb9956'],
  ctitv: ['https://ctinews.com/', 'https://ctinews.com/og/logo-square.png', 'e4586c4cbb3f001581c1abbc7ebdfd56bb4297f66efffde56e2f54636e4712f3'],
  cts: ['https://news.cts.com.tw/', 'https://news.cts.com.tw/apple-touch-icon.png', '17a9743789dd96000726969c29316278b25db1785f15194bef19e5e4a0ccd1c0'],
  ctwant: ['https://www.ctwant.com/', 'https://static.ctwant.com/images/dist/apple-touch-icon.png', '08d6f79ed44c5b9f4055cd46beacb484b4709df2f12ac50ea16bc8f517235df0'],
  daai: ['https://www.daai.tv/news/', 'https://www.daai.tv/images/android-icon-300x300.png', 'd8d1143a020fd582b1bf2dcb4966db8e6a50603457b7de694fe40645afadeb9b'],
  ebc: ['https://news.ebc.net.tw/', 'https://news.ebc.net.tw/img/favicon/favicon-192x192.png', '073b82dd680d7aba2e03a4ce16d1e04761b2d11ac291f33102e6011d34cdc311'],
  einfo: ['https://e-info.org.tw/', 'https://e-info.org.tw/apple-touch-icon.png', '0dbd597a4d7677f45ed3af1271e36ad46ee3166c4da6e4426e85e040fb057a56'],
  epochtimes: ['https://www.epochtimes.com/', 'https://www.epochtimes.com/android-icon-512x512.png', '010d04519562e05c9d04312bceafd6c633bf1788ef3c3dedfdbf4017bce95587'],
  ettoday: ['https://www.ettoday.net/', 'https://cdn2.ettoday.net/style/ettoday2017/images/touch-icon-192.png', 'faf5c7ebca305ce30bef6e0d2cc1edf9c6356294c9fdcbf267adc887e5dd996c'],
  fountmedia: ['https://www.fountmedia.io/', 'https://www.fountmedia.io/images/favicon.ico', 'ec6b2b256d58308ea8bb849c8c24f7420e5bf60a66185991a543dd99a84d4e37'],
  gvm: ['https://www.gvm.com.tw/', 'https://www.gvm.com.tw/public/images/touch-icon-180_180.png', '1f261a86bfe1f4c49677efcab1e8e82a7297d57d9eba377291799df01922cabe'],
  hakkatv: ['https://www.hakkatv.org.tw/', 'https://www.hakkatv.org.tw/img/icons/apple-touch-icon-152x152.png', 'e64612edbc424d4116aa0120dbc797472ba6e42790879c6a97a45c4628451ce2'],
  i_meihua: ['https://www.i-meihua.com/', 'https://www.i-meihua.com/Content/img/assets/icon/apple-touch-icon-114x114.png', 'e9e875cdbe86074db0c607849e80fc127a15b69022591e3dfb706a654db75896'],
  knews: ['https://www.knews.com.tw/', 'https://static.kmedia.com.tw/prd/layout/img/favicon/android-chrome-512x512.png', '6ef329c57131e892c80641cb5481a7631213f97ebcdcf746cd107ca298c1be99'],
  ksnews: ['https://www.ksnews.com.tw/', 'https://www.ksnews.com.tw/wp-content/uploads/2025/04/dev2.ksnews.com.tw-cropped-dev2.ksnews.com-.tw-logo-ss-logo-ss-cropped-dev2.ksnews.com-.tw-logo-ss-logo-ss-192x192.png', '1cdc848bdaf14bde5ab4ccb0d57016aee758fbc29b6707467d115d41b23b3a5f'],
  leho: ['https://leho.com.tw/', 'https://leho.com.tw/wp-content/uploads/2021/11/cropped-leho-favicon-192x192.png', 'a904083801e90fbacf64c3220398ef957578882dcca1ede6668ff43b1106821c'],
  life: ['https://life.tw/', 'https://life.tw/static/images/icon.png', 'a7f721faaee207a7cb750445c714b48afca5f012ebf87aa53adcb65961a8dec5'],
  ltn: ['https://news.ltn.com.tw/', 'https://www.ltn.com.tw/assets/images/favicon.ico', '6d410f5f5bbd6e5d3ad5a3ccc4e63c09f11972ab8ef652550bcc9babbdf4a34a'],
  matsu_idv: ['https://www.matsu.idv.tw/', 'https://www.matsu.idv.tw/img/favicon.png', '47d7482faec6f9c951d5ecf0f7c9fb3c47db00e154520f5186c7efae51d271e2'],
  matsu_news: ['https://www.matsu-news.gov.tw/', 'https://www.matsu-news.gov.tw/logo520.png', '7ba9cb3f9bbed0a3018895a975d8bdeb72fbb115a404b3a1f38b98af04d6df1f'],
  merit_times: ['https://www.merit-times.com.tw/', 'https://www.merit-times.com.tw/images/logo.png', '12f0c680d4f1de76f06480403996b69cc391a80d391b1b376e8a47a98b7617f2'],
  mirror: ['https://www.mirrormedia.mg/', 'https://www.mirrormedia.mg/apple-touch-icon.png', 'e652720e5e73384aa5c45a59c2bf542382f12795c01b8eb96ef979bc1cb0356b'],
  more_news: ['https://more-news.tw/', 'https://more-news.tw/more-news-media/cropped-more-news-logo.jpg', '508a835305c57d2f552e9775f43814de6d8fe622d8dfffbd350fb3e9dc222aa4'],
  musou: ['https://watchout.tw/', 'https://raw.githubusercontent.com/watchout-tw/watchout-common-assets/master/images/logo/watchout/large.png', 'b73f2f891fc0e0fced20a097caeff227b3e5f4c48597528bcafb977516a99537'],
  news_pchome: ['https://news.pchome.com.tw/', 'https://news.m.pchome.com.tw/img/apple-touch-icon-114x114.png', '6849147d2b2f0c9188adfd4b14840a84f314044db05006825f3b58a64821c05a'],
  nextapple: ['https://news.nextapple.com/', 'https://static.nextapple.tw/web/layout/favicon/android-icon-192x192.png', '2618a52347422834c2ffc7ee4e7eaa035d69930bc0745be8baa92767f044a0a8'],
  nownews: ['https://www.nownews.com/', 'https://www.nownews.com/icon/logo-512x512.png', 'a0de5d7e19b37e81aa2805c3e159441977e48f4e67fa79c7c5f888db6139f41c'],
  peopo: ['https://www.peopo.org/', 'https://www.peopo.org/files/public/logo-peopo.png', '95b8e4e01e4610d85eef30255f0e3409355b026fcd4e15bc824bb81150cd9519'],
  people: ['https://www.peoplenews.tw/', 'https://www.peoplenews.tw/wp-content/uploads/2025/12/Gemini_Generated_Image_28t76z28t76z28t7.jpg', '97cba781fddc91fc1ae637cb08a0de855473c8d213a67ab36380536c4398df7c'],
  pts: ['https://news.pts.org.tw/', 'https://news.pts.org.tw/apple-touch-icon.png', '5d13fb153b6433ab3bbe37a1d81dc76f54d9824a318010493c6e7148d5608054'],
  reporter: ['https://www.twreporter.org/', 'https://www.twreporter.org/images/apple-touch-icon-152x152.png', 'c19179cda55a3b71d44e464622d890412316be84f5b19b915b6435881f7d3d50'],
  storm: ['https://www.storm.mg/', 'https://www.storm.mg/img/touch-icon-retina.png', '6515b5802f0e12b17fde024ed5c1727d32bcc9226ccd24785331b8d27823b1e2'],
  taipeitimes: ['https://www.taipeitimes.com/', 'https://www.taipeitimes.com/assets/images/TT_web_icon-mobile.jpg', '0bc389070318724c42a4a95a6f43e0737eed5f20d219d499dc1375f25760c2eb'],
  taisounds: ['https://www.taisounds.com/', 'https://www.taisounds.com/images/icon180.png', '56561645a66ac20bb57706bb0b2906339b6ed1dcc0fcf1c4f9fb3833023db969'],
  taiwanhot: ['https://www.taiwanhot.net/', 'https://www.taiwanhot.net/imgs/logo.png', '6d84228da208f7dbec994f7f692c40e0b349f613e6ac573eb4ee669dfddbd169'],
  taro: ['https://taronews.tw/', 'https://cdn.taronews.tw/files/2018/02/favicon-taronews-144.png', '44b6519ea8d1579b283045418d5d6ec6713167f4ed52f16fcc00a5a049bdc561'],
  today_line_me: ['https://today.line.me/tw/v3/tab', 'https://today.line.me/next/1e81dea8/_next/meta/icon192.png', '8141900c40117dc9d427dc90074b7cb6adc7e559808c256fd1938da711cdf800'],
  ttv: ['https://news.ttv.com.tw/', 'https://news.ttv.com.tw/images/fav_152.png', 'e72c73801793e586e20f83002efa7735a4ce66b2baedb5f99439df65e08256e2'],
  tyenews: ['https://tyenews.com/', 'https://tyenews.com/wp-content/uploads/2025/07/cropped-tyenews-logo--192x192.png', '49ac9c6d79e68d5993431519a9bd55b7901613ff618f2cfceb55a0e202de55cc'],
  udn: ['https://udn.com/news/index', 'https://udn.com/static/img/icons/icon-192x192.png', 'e3d6fbfa0935ff2c9798f8e9c10956ebd62a3c5c8a8f47ce4f8c2109dc906648'],
  udnmoney: ['https://money.udn.com/money/index', 'https://money.udn.com/static/img/icon-512x512.png', '71245e802c5d10cf87d638b476536736eec180e22e88f987a874bbda03028a77'],
  worldjournal: ['https://www.worldjournal.com/wj/index', 'https://www.worldjournal.com/static/img/192x192.webp?1798392996', '722cd0137cbf0a404247c7045b24e6738095afb201de21751223b9c5a43709ef'],
  yahoo: ['https://tw.news.yahoo.com/', 'https://s.yimg.com/cv/apiv2/twapp/apple-touch-icon@167x167.png', 'c0794c26ea9ed517d1a345e987222d7d6549aee6773dc42fa5fc6d3d17b60f74'],
  yam: ['https://n.yam.com/', 'https://n.yam.com/images/520x520.png', '531e8bad0ef8e3a43f9e0171594bb5589e99b8a1f84b965db7667b846a32ad37'],
}

async function original(id: string, url: string, digest: string) {
  const file = dir + '/' + id + '.raw'
  const cached = await readFile(file).catch(() => null)
  if (cached && sha256(cached) === digest) return
  await wait(400)
  const response = await fetch(url, {
    headers: { 'user-agent': 'Lean/1.0 (https://lean.comeout.tw/; publisher icon check)' },
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok || !response.body) throw Error('HTTP ' + response.status)
  const parts: Buffer[] = []
  let size = 0
  const reader = response.body.getReader()
  while (true) {
    const { done, value: chunk } = await reader.read()
    if (done) break
    size += chunk.byteLength
    if (size > 2_000_000) {
      await reader.cancel()
      throw Error('圖示過大')
    }
    parts.push(Buffer.from(chunk))
  }
  const bytes = Buffer.concat(parts)
  if (sha256(bytes) !== digest) throw Error('上游檔案有異動，請重新核對')
  await writeFile(file, bytes, { mode: 0o600 })
}

// Decode only reviewed bytes. Strip metadata and never enlarge the originals.
const normalize = `
import hashlib, json, sys
from pathlib import Path
from PIL import Image, ImageDraw

items = json.load(sys.stdin)
sheet = Image.new('RGB', (1200, ((len(items)+7)//8)*152), '#d9d9d9')
draw = ImageDraw.Draw(sheet)
for i, (key, row) in enumerate(items.items()):
    path = Path(key + '.raw')
    if hashlib.sha256(path.read_bytes()).hexdigest() != row['originalSha256']:
        raise ValueError(key)
    with Image.open(path, formats=['PNG','JPEG','WEBP','ICO']) as image:
        width, height = image.size
        if min(width,height) < 80 or not 96 <= max(width,height) <= 2048 or getattr(image,'is_animated',False):
            raise ValueError(key)
        im = image.convert('RGBA')
    # Reviewed horizontal mastheads. Preserve only the standalone mark.
    crop_width = {'taiwanhot': 96, 'peopo': 275}.get(key)
    if crop_width:
        row['crop'] = [0, 0, crop_width, height]
        im = im.crop(row['crop'])
    if im.width != im.height:
        edge = max(im.size)
        square = Image.new('RGBA', (edge, edge), 'white')
        square.alpha_composite(im, ((edge-im.width)//2, (edge-im.height)//2))
        im = square
    im.info.clear()
    im.thumbnail((256,256), Image.Resampling.LANCZOS)
    target = Path(key + '.png')
    temp = target.with_suffix('.tmp')
    im.save(temp, 'PNG', optimize=True)
    temp.replace(target)
    row.update(width=width, height=height, size=im.width, sha256=hashlib.sha256(target.read_bytes()).hexdigest())
    x, y = (i%8)*150, (i//8)*152
    im.thumbnail((108,108))
    draw.rectangle((x+21,y+4,x+129,y+112),fill='white')
    sheet.paste(im,(x+(150-im.width)//2,y+4+(108-im.height)//2),im)
    draw.text((x+75,y+130), key+' '+str(width), fill='black', anchor='mm')
sheet.save('contact.png')
print(json.dumps(items))
`

if (import.meta.main) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const checked: Record<string, { id: string; page: string; source: string; originalSha256: string }> = {}
  for (const [id, [page, source, originalSha256]] of Object.entries(reviewed)) {
    try {
      await original(id, source, originalSha256)
      checked[id] = { id, page, source, originalSha256 }
    } catch (error) {
      console.warn(id, error instanceof Error ? error.message : '讀取失敗')
    }
  }
  if (!Object.keys(checked).length) throw Error('沒有可用的官網圖示。')
  const rows = JSON.parse(
    execFileSync('python3', ['-c', normalize], {
      cwd: dir,
      input: JSON.stringify(checked),
      encoding: 'utf8',
    }),
  )
  const file = dir + '/manifest.json'
  const manifest = { fetchedAt: new Date().toISOString(), rows }
  await writeFile(file + '.tmp', JSON.stringify(manifest, null, 2), { mode: 0o600 })
  await rename(file + '.tmp', file)
  console.log(file, Object.keys(rows).length, '/', Object.keys(reviewed).length)
}
