#!/usr/bin/env python3
"""Turn the cut-out vehicle photographs into the layered vector drawings used on the home page.

    python3 tools/vehicles/trace.py

Reads tools/vehicles/cutouts/*.png (photographs with the background removed) and writes
site/assets/img/vehicles/*.svg. Needs Pillow, NumPy and the potrace program.

Each drawing is a stack of flat grey shapes: the silhouette first, then one shape for every
brightness level, darkest last. The numbered pins are not part of the drawings. They are in
site/_partials/veh*.html, in the coordinates of the drawing (900 units wide).
"""
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(__file__).resolve().parent / "cutouts"
OUT = ROOT / "site" / "assets" / "img" / "vehicles"

WIDTH = 900
TONES = ["#f1f1ef", "#cfd1d5", "#a3a6ad", "#6d7078", "#3b3d43", "#17171a"]
LEVELS = [205, 160, 115, 72, 36]  # a layer holds every pixel darker than its level

# flop: mirror the photograph so that the vehicle faces right.
# gamma: above 1 darkens the middle tones.
# wipe: areas to smooth before tracing, as fractions of the picture (left, top, right, bottom).
#       Used for a face behind a windscreen, and for names, makers and sponsors.
JOBS = {
    "moto": {"flop": True, "gamma": 1.15},
    "car": {"gamma": 1.1, "wipe": [(0.28, 0.10, 0.62, 0.36)]},
    "kart": {
        "gamma": 0.9,
        "wipe": [  # the maker's name, wherever it appears
            (0.63, 0.26, 0.78, 0.44),  # number panel
            (0.14, 0.51, 0.30, 0.69),  # side pod
            (0.52, 0.10, 0.64, 0.20),  # steering wheel
            (0.49, 0.35, 0.61, 0.53),  # fuel tank
            (0.84, 0.74, 0.99, 0.89),  # front bumper
            (0.60, 0.64, 0.73, 0.73),  # floor tray
        ],
    },
}


def potrace(bitmap, speckle):
    """Trace a boolean array and return the opening <g> tag (without '>') and its paths."""
    with tempfile.TemporaryDirectory() as tmp:
        pbm = Path(tmp) / "layer.pbm"
        Image.fromarray(np.where(bitmap, 0, 255).astype("uint8")).convert("1").save(pbm)
        command = ["potrace", "-s", "-t", str(speckle), "-a", "1.0", "-O", "0.6", "-u", "4", str(pbm), "-o", "-"]
        svg = subprocess.run(command, capture_output=True, text=True, check=True).stdout
    match = re.search(r'(<g transform=[^>]*)\s*fill="#000000" stroke="none">(.*)</g>', svg, re.S)
    return match.group(1), re.sub(r"\s+", " ", match.group(2)).strip()


def trace(source, flop=False, gamma=1.0, wipe=()):
    image = Image.open(source).convert("RGBA")
    image = image.crop(image.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox())
    if flop:
        image = ImageOps.mirror(image)
    image = image.resize((WIDTH, round(image.height * WIDTH / image.width)), Image.LANCZOS)
    inside = np.array(image.getchannel("A")) > 128

    grey = image.convert("L")
    for left, top, right, bottom in wipe:
        box = (round(left * image.width), round(top * image.height), round(right * image.width), round(bottom * image.height))
        grey.paste(grey.crop(box).filter(ImageFilter.MedianFilter(27)).filter(ImageFilter.GaussianBlur(7)), box)
    grey = grey.filter(ImageFilter.MedianFilter(5))

    # Stretch the tones of the vehicle over the whole range, so a black bike and a silver car
    # both use every grey.
    values = np.array(grey).astype(float)
    low, high = np.percentile(values[inside], [1.5, 98.5])
    values = np.clip((values - low) / (high - low), 0, 1) ** gamma * 255

    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {image.width} {image.height}">']
    head, paths = potrace(inside, 40)
    parts.append(f'{head} fill="{TONES[0]}" stroke="#0c0c0d" stroke-width="18" stroke-linejoin="round">{paths}</g>')
    for level, tone in zip(LEVELS, TONES[1:]):
        head, paths = potrace(inside & (values < level), 10)
        parts.append(f'{head} fill="{tone}">{paths}</g>')
    parts.append("</svg>")
    return "\n".join(parts) + "\n", image.size


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, options in JOBS.items():
        source = SRC / f"{name}.png"
        if not source.exists():  # the kart cut-out is not in the repository
            print(f"{name}: no cut-out, drawing left as it is")
            continue
        svg, size = trace(source, **options)
        (OUT / f"{name}.svg").write_text(svg, encoding="utf-8")
        print(f"{name}: {size[0]} x {size[1]}, {len(svg) // 1024} KB")


if __name__ == "__main__":
    main()
