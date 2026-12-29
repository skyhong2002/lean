"""Build local-only thumbnails for the default reference articles. No browser requests."""
import base64
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPSConnection, HTTPException
from io import BytesIO
import json
from pathlib import Path
import time
from urllib.parse import quote, unquote, urlsplit

from PIL import Image, ImageOps

SOURCE = Path("private/play-coverage.json")
OUTPUT = Path("private/play-photos.json")
MAX_BYTES = 5 * 1024 * 1024
MAX_THUMB = 26 * 1024

# Reviewed publisher image roots from the public metadata. Each prefix
# includes the slash after the entire authority. Do not allow a whole shared CDN.
# Site-wide placeholders (e.g. CNA's pic_fb.jpg) aren't article photos.
ROOTS = {
    "anntw": ("assets.anntw.com/assets/images/",),
    "bccnews": ("bccnews.com.tw/wp-content/uploads/",),
    "businesstoday": ("doqvf81n9htmm.cloudfront.net/data/crop_article/",),
    "cdns": ("d1j71ui15yt4f9.cloudfront.net/wp-content/uploads/",),
    "chinatimes": ("images.chinatimes.com/newsphoto/",),
    "civilmedia": ("www.civilmedia.tw/wp-content/uploads/",),
    "cmmedia": ("www.cmmedia.com.tw/file/",),
    "cna": ("imgcdn.cna.com.tw/www/WebPhotos/",),
    "cnews": ("cnews.com.tw/wp-content/uploads/",),
    "cnyes": ("cimg.cnyes.cool/prod/news/",),
    "coolloud": ("www.coolloud.org.tw/sites/default/files/images/",),
    "ctitv": ("storage.ctinews.com/compression/files/",),
    "cts": ("www.cts.com.tw/data/news/photo/", "www.cts.com.tw/data/images/"),
    "ctwant": ("static.ctwant.com/images/cover/",),
    "ebc": ("img.news.ebc.net.tw/EbcNews/news/",),
    "einfo": ("e-info.org.tw/images/",),
    "epochtimes": ("i.epochtimes.com/assets/uploads/",),
    "eracom": ("image.nexttv.com.tw/material/news/",),
    "ettoday": ("cdn2.ettoday.net/images/",),
    "fountmedia": ("fountmedia.s3.ap-northeast-1.amazonaws.com/article/",),
    "ftnn": ("i01.ftnn.com.tw/a/",),
    "ftv": ("cdn.ftvnews.com.tw/manasystem/FileData/News/",),
    "gvm": ("imgs.gvm.com.tw/upload/gallery/",),
    "i_meihua": ("www.i-meihua.com/FileUploads/ArticlePhoto/",),
    "knews": ("static.kmedia.com.tw/prd/",),
    "ksnews": ("www.ksnews.com.tw/wp-content/uploads/",),
    "ltn": ("img.ltn.com.tw/Upload/",),
    "matsu_news": ("www.matsu-news.gov.tw/uploads/news/",),
    "mirror": ("v3-statics.mirrormedia.mg/images/",),
    "mirrordaily": ("statics-prod.mirrordaily.news/images/",),
    "mnews": ("statics.mnews.tw/images/",),
    "musou": ("storage.googleapis.com/core-v24-uploads/uploads/",),
    "newtalk": ("s.newtalk.tw/album/",),
    "nextapple": ("static-cdn.nextapple.tw/prod/",),
    "nexttv": ("image.nexttv.com.tw/material/news/",),
    "nownews": ("media.nownews.com/nn_media/",),
    "people": ("www.peoplenews.tw/wp-content/uploads/",),
    "pts": ("news-data.pts.org.tw/media/",),
    "reporter": ("www.twreporter.org/images/",),
    "rti": ("d1qd3zoyy91a2c.cloudfront.net/image/rti/",),
    "setn": ("attach.setn.com/newsimages/",),
    "storm": ("images.storm.mg/cloud/",),
    "taipeitimes": ("img.taipeitimes.com/images/",),
    "taisounds": ("cdn.taisounds.com/newsimages/",),
    "taiwanplus": ("prod-img.taiwanplus.com/img/resize/",),
    "taro": ("cdn.taronews.tw/files/",),
    "tnl": ("bucket-image.inkmaginecms.com/version/social/",),
    "today_line_me": ("today-obs.line-scdn.net/",),
    "ttv": ("cdn.ttv.com.tw/manasystem/FileData/News/",),
    "tvbs": ("news-images.tvbs.com.tw/api/v1/image/",),
    "tyenews": ("i0.wp.com/tyenews.com/wp-content/uploads/", "tyenews.com/wp-content/uploads/"),
    "udn": ("pgw.udn.com.tw/gw/photo.php?u=https://uc.udn.com.tw/photo/",),
    "upmedia": ("cdn.upmedia.mg/upfile/img/",),
    "worldjournal": ("pgw.worldjournal.com/gw/photo.php?u=https://uc.udn.com.tw/photo/",),
    "yahoo": ("s.yimg.com/lo/mysterio/api/",),
    "ydn": ("www.ydn.com.tw/api/ugc_imagehandler.ashx?NFID=",),
    "yam": ("ni.yam.com/",),
}


def thumbnail(raw):
    with Image.open(BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as image:
        # Request decoder-level downsampling before loading large JPEGs.
        image.draft("RGB", (512, 320))
        if (image.width * image.height > 16_000_000 or min(image.size) < 100
                or getattr(image, "is_animated", False)):
            return None
        image = ImageOps.exif_transpose(image)
        image.thumbnail((512, 320), Image.Resampling.LANCZOS)
        image.info.clear()
        for quality in (72, 60, 48, 36, 25):
            result = BytesIO()
            image.save(result, "WEBP", quality=quality)
            if result.tell() <= MAX_THUMB:
                return "data:image/webp;base64," + base64.b64encode(result.getvalue()).decode("ascii")


def fetch(media, url):
    if len(url) > 4096 or "\\" in url or any(ord(c) <= 32 or ord(c) == 127 for c in url):
        return None
    if not any(url.startswith("https://" + root) for root in ROOTS.get(media, ())):
        return None
    source = urlsplit(url)
    if source.path.startswith("//") or source.fragment or ".." in unquote(source.path).split("/"):
        return None
    target = quote(source.path + ("?" + source.query if source.query else ""), safe="/?:@%&=+$,;!()*'~-")
    deadline = time.monotonic() + 12
    # One direct connection, no redirects, cookies, proxy configuration or referer.
    connection = HTTPSConnection(source.hostname, timeout=7)
    try:
        connection.request("GET", target, headers={
            "User-Agent": "Lean/1.0 (https://lean.comeout.tw/; local reference thumbnails)",
            "Accept": "image/webp,image/jpeg,image/png",
        })
        with connection.getresponse() as response:
            # Some GVM photos declare 'jpg'. Pillow also checks the actual file.
            mime = response.getheader("Content-Type", "").split(";")[0].strip().lower()
            if response.status != 200 or mime not in {"image/jpeg", "image/jpg", "image/webp", "image/png", "jpg"}:
                return None
            if int(response.getheader("Content-Length", "0")) > MAX_BYTES:
                return None
            raw = bytearray()
            while chunk := response.read1(65536):
                raw.extend(chunk)
                if len(raw) > MAX_BYTES or time.monotonic() > deadline:
                    return None
            return raw
    finally:
        connection.close()


def collect(item):
    media, groups = item
    articles = next((groups[q]["articles"] for q in ("立院", "立委", "政治", "")
                     if groups.get(q) and groups[q].get("articles")), [])
    photos = {}
    fetched = {}
    for article in articles[:5]:
        key, url, image = article.get("id"), article.get("url"), article.get("image")
        if (type(key) is not int or key <= 0
                or not isinstance(url, str) or not isinstance(image, str)):
            continue
        try:
            if image not in fetched:
                data = fetch(media, image)
                fetched[image] = data and thumbnail(data)
            thumb = fetched[image]
        except (HTTPException, OSError, ValueError, SyntaxError, Image.DecompressionBombError):
            continue
        if thumb:
            photos[str(key)] = {"url": url, "image": image, "thumbnail": thumb}
    return photos


def main():
    rows = json.loads(SOURCE.read_text(encoding="utf-8"))["rows"]
    photos = {}
    with ThreadPoolExecutor(max_workers=4) as workers:
        for group in workers.map(collect, rows.items()):
            photos.update(group)
    temp = OUTPUT.with_suffix(".tmp")
    temp.write_text(json.dumps(photos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temp.replace(OUTPUT)
    print(f"{len(photos)} article thumbnails, {OUTPUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
