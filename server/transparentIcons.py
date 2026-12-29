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


def pair_udn():
    """Pair the reviewed UDN icon and name once, without changing other mastheads."""
    wide = ROOT.with_name("lean-wordmarks")
    manifest = wide / "manifest.json"
    if not manifest.exists():
        return
    data = json.loads(manifest.read_text())
    row = next((r for r in data["rows"] if r["id"] == "udn"), None)
    # A new source may already include the icon. Only compose the known name-only SVG export.
    if not row or row["sha256"] != "1107cf9a7981d30b9f4c13a41f8c85d00480fbd39f29db60a548edc76e73936f":
        return
    icons = json.loads((ROOT / "manifest.json").read_text())
    icon = next((r for r in icons["rows"] if r["id"] == "udn"), None)
    if not icon or icon["sha256"] != "d71b04494843d0e5524004d5fe08087499fc85636ef9bb18ae605cb5d670eb8c":
        return
    path = wide / "udn.png"
    symbol = ROOT / "udn.png"
    for source, entry in ((path, row), (symbol, icon)):
        if hashlib.sha256(source.read_bytes()).hexdigest() != entry["sha256"]:
            raise ValueError("UDN source does not match its manifest")
    # 126px icon, 18px clear space and 496px lettering. Keep the face opaque.
    result = Image.new("RGBA", (640, 126))
    with Image.open(symbol) as face, Image.open(path) as name:
        # The 192px app icon has a dark shadow along two outside edges.
        # Keep the antialiased contour but use the flat orange of the masthead.
        flat = face.convert("RGBA")
        rim = Image.new("RGBA", flat.size, (244, 108, 0))
        rim.putalpha(flat.getchannel("A"))
        rim.paste(flat.crop((20, 20, 172, 172)), (20, 20))
        result.alpha_composite(rim.resize((126, 126), Image.Resampling.LANCZOS))
        result.alpha_composite(name.convert("RGBA").resize((496, 90), Image.Resampling.LANCZOS), (144, 18))
    tmp = path.with_suffix(".tmp")
    result.save(tmp, "PNG", optimize=True)
    row.update(sourceSha256=row["sha256"], symbolUrl=icon["url"], symbolSha256=icon["sha256"],
               sha256=hashlib.sha256(tmp.read_bytes()).hexdigest(), height=result.height)
    meta = manifest.with_suffix(".tmp")
    meta.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(path)
    meta.replace(manifest)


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
    pair_udn()


if __name__ == "__main__":
    main()
