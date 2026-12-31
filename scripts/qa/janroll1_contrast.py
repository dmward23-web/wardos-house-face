#!/usr/bin/env python3
"""JANROLL1 chore-text contrast over every kid phase background (non-browser, ffmpeg decode).
Stack per pixel, bottom to top (1920x1080 design space, sampled at 960x540):
  kid phase bg (opaque) -> far, mid, near layers (normal) -> chore glow at full progress (screen)
  -> snow-far, snow-near, kid motes (normal) -> week sprites for weeks 1..4 (normal)
  -> kb3 glass block: >=1000px wide, #sec-musts is transparent and #sec-kc > .kc-block gets the glass;
     in January janroll1.css sets it to linear-gradient(158deg, rgba(16,20,30,.72), rgba(9,12,20,.80)); worst = .72 end.
     The glass alpha is read from janroll1.css so a weaker rule fails here. (--baseline uses the shipped .48 glass.)
  -> chore row rgba(255,255,255,.08)
Text: #ffffff normal rows; missed rows multiply by opacity .62 (reported separately).
Region: the chore cards as laid out on the 1920x1080 kid board (left column + middle column,
x 30..1415, y 290..1040), measured from the existing kid-board screenshots.
Pass: minimum contrast of normal chore text >= 4.5:1 in every kid x phase x week."""
import subprocess, json, sys, os, re
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
J = os.path.join(ROOT, "assets/month-theme/january")
W, H = 960, 540
SX, SY = W / 1920, H / 1080
REGION = (30, 290, 1415, 1040)

import shutil
HAVE_FFMPEG = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))
try:
    from PIL import Image
    HAVE_PIL = True
except ImportError:
    HAVE_PIL = False

def dec(path, w, h):
    if HAVE_FFMPEG:
        return subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"scale={w}:{h}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], capture_output=True, check=True).stdout
    im = Image.open(path).convert("RGBA")
    if im.size != (w, h):
        im = im.resize((w, h), Image.Resampling.BOX)
    return im.tobytes()

def dims(path):
    if HAVE_FFMPEG:
        o = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path], capture_output=True, text=True, check=True).stdout.strip().split(",")
        return int(o[0]), int(o[1])
    im = Image.open(path)
    return int(im.size[0]), int(im.size[1])

if not HAVE_FFMPEG and not HAVE_PIL:
    print("SKIP janroll1 contrast: neither ffmpeg/ffprobe nor Pillow is installed, so the January art cannot be decoded", file=sys.stderr)
    sys.exit(77)
if not HAVE_FFMPEG:
    print("janroll1 contrast: ffmpeg not found; decoding with Pillow", file=sys.stderr)

def lum(r, g, b):
    def f(c):
        c = max(0.0, min(255.0, c)) / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)

def over(d, s, a):
    return [s[k] * a + d[k] * (1 - a) for k in range(3)]

def screen(d, s, a):
    sc = [255 - (255 - d[k]) * (255 - s[k]) / 255 for k in range(3)]
    return [sc[k] * a + d[k] * (1 - a) for k in range(3)]

def full(path, blend="normal"):
    return (dec(os.path.join(J, path), W, H), blend)

def sprite_canvas(path, x, y, w, h, anchor):
    nw, nh = dims(os.path.join(J, path))
    if w is None and h is None: w, h = nw, nh
    elif w is None: w = h * nw / nh
    elif h is None: h = w * nh / nw
    if anchor == "bottomcenter": left, top = x - w / 2, y - h
    else: left, top = x, y
    sw, sh = max(1, round(w * SX)), max(1, round(h * SY))
    img = dec(os.path.join(J, path), sw, sh)
    canvas = bytearray(W * H * 4)
    ox, oy = round(left * SX), round(top * SY)
    for yy in range(sh):
        ty = oy + yy
        if ty < 0 or ty >= H: continue
        for xx in range(sw):
            tx = ox + xx
            if tx < 0 or tx >= W: continue
            so, to = (yy * sw + xx) * 4, (ty * W + tx) * 4
            canvas[to:to + 4] = img[so:so + 4]
    return (bytes(canvas), "normal")

css = open(os.path.join(ROOT, "janroll1/janroll1.css")).read()
m = re.search(r'html\[data-janroll="jan"\] body\.kb3-board #sec-kc > \.kc-block \{\s*background: linear-gradient\(158deg, rgba\(16, 20, 30, ([0-9.]+)\)', css)
GLASS = 0.48 if "--baseline" in sys.argv else (float(m.group(1)) if m else 0.48)
out, worst, worst_missed = {}, 99, 99
rx0, ry0, rx1, ry1 = [round(v * SX) for v in REGION]
for kid in ["ainsley", "hayes", "harris"]:
    base_layers = [full(f"layers/{kid}/2-far.webp"), full(f"layers/{kid}/3-mid.webp"), full(f"layers/{kid}/4-near.webp"),
                   full(f"layers/{kid}/glow.webp", "screen"), full("layers/snow-far.webp"), full("layers/snow-near.webp"),
                   full("layers/motes-" + {"ainsley": "plum", "hayes": "green", "harris": "blue"}[kid] + ".webp")]
    for week in [1, 2, 3, 4]:
        smH = [86, 104, 108, 114][week - 1]
        spr = [sprite_canvas(f"sprites/snowman-{week}.webp", 808, 1076, None, smH, "bottomcenter")]
        if kid == "hayes": spr.append(sprite_canvas("sprites/basketball.webp", 1300, 954, 118, 118, "topleft"))
        if kid == "harris": spr.append(sprite_canvas("sprites/soccerball.webp", 1392, 920, 146, 146, "topleft"))
        for ph in ["morning", "day", "afterschool", "evening", "night"]:
            base = dec(os.path.join(J, f"bg/kid-{kid}-world-{ph}.webp"), W, H)
            ratios, mratios = [], []
            for y in range(ry0, ry1):
                for x in range(rx0, rx1):
                    o = (y * W + x) * 4
                    px = [base[o], base[o + 1], base[o + 2]]
                    for img, blend in base_layers + spr:
                        a = img[o + 3] / 255
                        if a:
                            px = screen(px, img[o:o + 3], a) if blend == "screen" else over(px, img[o:o + 3], a)
                    px = over(px, (16, 20, 30), GLASS)
                    px = over(px, (255, 255, 255), 0.08)
                    l = lum(*px)
                    ratios.append(1.05 / (l + 0.05))
                    m = [c * 0.62 + b * 0.38 for c, b in zip((255, 255, 255), px)]
                    mratios.append((lum(*m) + 0.05) / (l + 0.05))
            ratios.sort(); mratios.sort()
            mn = ratios[0]; mm = mratios[0]
            worst = min(worst, mn); worst_missed = min(worst_missed, mm)
            out[f"{kid}.w{week}.{ph}"] = {"min": round(mn, 2), "p1": round(ratios[len(ratios) // 100], 2), "missed_min": round(mm, 2), "pass": mn >= 4.5}
res = {"glass_alpha": GLASS, "threshold": 4.5, "cases": len(out), "worst_min": round(worst, 2), "worst_missed_row_min": round(worst_missed, 2),
       "fails": [k for k, v in out.items() if not v["pass"]], "detail": out}
print(json.dumps(res, indent=1))
sys.exit(0 if worst >= 4.5 else 1)
