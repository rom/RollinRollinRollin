#!/usr/bin/env python3
"""Turns the PNGs of tools/pictures.mjs into the WebP files in web/static/img."""
import glob, os, sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "web/static/img"
os.makedirs(dst + "/chars", exist_ok=True)
for f in glob.glob(src + "/*.png"):
    n = os.path.basename(f)[:-4]
    if n.startswith("face-"):
        Image.open(f).convert("RGB").save(f"{dst}/chars/{n[5:]}.webp", quality=86, method=6)
    elif n.startswith("world-") or n in ("story", "race", "bowling", "target", "fight", "things"):
        Image.open(f).convert("RGB").save(f"{dst}/{n}.webp", quality=80, method=6)
fight = Image.open(src + "/fight.png").convert("RGB")
fight.save(dst + "/party.webp", quality=80, method=6)
