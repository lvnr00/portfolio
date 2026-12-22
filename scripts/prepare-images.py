"""Prepare email designs for the site.

Usage:  python3 scripts/prepare-images.py <source-folder>

For every image in <source-folder> it writes three files to public/work/:
  <slug>.webp      full-size version shown in the project view
  <slug>-cover.webp  top of the email, the part a carousel card shows at rest
  <slug>-tex.webp  version used as a WebGL texture (max 4096 px tall,
                   the safe texture limit on phones), loaded on hover
The slug is the file name in lower case with spaces turned into dashes.
Then add an entry with that slug to src/projects.js.
Requires Pillow (pip install pillow).
"""
import sys
from pathlib import Path
from PIL import Image

MAX_TEX = 4096
COVER_RATIO = 1.65  # height / width of a card, see cardW and cardH in src/carousel.js
OUT = Path(__file__).resolve().parent.parent / "public" / "work"


def slugify(name: str) -> str:
    return "-".join(name.lower().replace("_", " ").split())


def main(src: Path) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for f in sorted(src.iterdir()):
        if f.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}:
            continue
        im = Image.open(f).convert("RGB")
        slug = slugify(f.stem)
        im.save(OUT / f"{slug}.webp", "WEBP", quality=88, method=6)
        w, h = im.size
        cover = im.crop((0, 0, w, min(h, round(w * COVER_RATIO))))
        cover.save(OUT / f"{slug}-cover.webp", "WEBP", quality=82, method=6)
        scale = min(1.0, MAX_TEX / h, MAX_TEX / w)
        tex = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS) if scale < 1 else im
        tex.save(OUT / f"{slug}-tex.webp", "WEBP", quality=82, method=6)
        print(f"{slug}: {w}x{h} -> tex {tex.size[0]}x{tex.size[1]}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
