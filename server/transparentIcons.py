"""Remove the matte from reviewed local play icons. Originals stay in the source caches."""
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageOps, ImageDraw

ROOT = Path("private/lean-logos")
# Remove every white pixel only on marks with no white lettering or white details.
FLAT = set("""
    tvbs storm today_line_me worldjournal ftnn pts tnl reporter ttv tyenews matsu_news
    peopo more_news cnyes hakkatv taiwanplus einfo newsmarket bccnews
""".split())
# Other marks have white lettering or highlights. Only clear connected exterior pixels.
EXTERIOR = set("""
    mirror mirrordaily mnews yam taiwanhot merit_times news98 taipeitimes ydn
    chinatimes nexttv upmedia
""".split())


def transparent(icon, name):
    # A mask with a one-pixel frame connects every side of the image to the exterior.
    matte = {"upmedia": 238, "ydn": 250, "nexttv": 209}.get(name, 255)
    mask = Image.new("L", icon.size)
    mask.putdata([255 if min(r, g, b) > matte - 25 or a < 10 else 0
                  for r, g, b, a in icon.getdata()])
    if name in EXTERIOR:
        frame = ImageOps.expand(mask, 1, fill=255)
        ImageDraw.floodfill(frame, (0, 0), 128)
        mask = frame.crop((1, 1, icon.width + 1, icon.height + 1)).point(
            lambda x: 255 if x == 128 else 0)
    # Preserve the stroke edges while undoing antialiasing against the light matte.
    pixels = []
    for (r, g, b, a), outside in zip(icon.getdata(), mask.getdata()):
        if outside:
            pixels.append((0, 0, 0, 0))
        elif name in FLAT and min(r, g, b) > 150:
            opacity = (255 - min(r, g, b)) / 105
            rgb = [round(255 - (255 - c) / opacity) for c in (r, g, b)]
            pixels.append((*rgb, round(a * opacity)))
        else:
            pixels.append((r, g, b, a))
    icon.putdata(pixels)
    return icon


def main():
    manifest = ROOT / "manifest.json"
    data = json.loads(manifest.read_text())
    for row in data["rows"]:
        name = row["id"]
        if name not in FLAT | EXTERIOR or "sourceSha256" in row:
            continue
        path = ROOT / (name + ".png")
        if hashlib.sha256(path.read_bytes()).hexdigest() != row["sha256"]:
            raise ValueError(name)
        with Image.open(path, formats=["PNG"]) as img:
            result = transparent(img.convert("RGBA"), name)
        tmp = path.with_suffix(".tmp")
        result.save(tmp, "PNG", optimize=True)
        tmp.replace(path)
        row["sourceSha256"] = row["sha256"]
        row["sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
    temp = manifest.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    temp.replace(manifest)


if __name__ == "__main__":
    main()
