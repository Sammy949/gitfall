"""Paints public/art/land.webp: 2560 m of farmland from above. The strip in the middle is left plain for your graph.
Run: python art/land.py public/art/land.webp (needs numpy, scipy, pillow)"""
import math, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, zoom, distance_transform_edt

S, METRES = 2048, 2560.0
rng = np.random.default_rng(20)
def fbm(base, octaves, gain=0.5):
    t, a = np.zeros((S, S), np.float32), 1.0
    for o in range(octaves):
        k = min(S, base * 2 ** o); t += a * zoom(rng.random((k, k), dtype=np.float32), S / k, order=1, mode="grid-wrap", grid_mode=True)[:S, :S]; a *= gain
    t -= t.min(); return t / t.max()
hexa = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
bend = (fbm(3, 3) - 0.5) * 90, (fbm(3, 3) - 0.5) * 90
u, v = xx + bend[0], yy + bend[1]

# Fields: split the land again and again, never evenly.
crops = [("#d8b45c", .30), ("#c99f49", .5), ("#e2c878", .25), ("#8fa647", .55), ("#6f963f", .7), ("#a9b257", .5), ("#8a6a42", .8), ("#a57f4e", .8), ("#5c8440", .5), ("#c4b768", .4)]
colour = np.zeros((S, S, 3), np.float32); edge = np.full((S, S), 99.0, np.float32); lane = np.full((S, S), 99.0, np.float32)
def split(x0, y0, x1, y1, depth, mask):
    if not mask.any(): return
    w, h = x1 - x0, y1 - y0
    if depth > 3 and (w * h < 13000 or (w * h < 34000 and rng.random() < 0.42)):
        c, rows = crops[rng.integers(len(crops))]; a = rng.choice([0, math.pi / 2]) + rng.normal() * 0.06; period = rng.uniform(5.5, 10)
        line = np.sin((u[mask] * math.cos(a) + v[mask] * math.sin(a)) * 2 * math.pi / period)
        tram = (np.abs(((u[mask] * math.cos(a) + v[mask] * math.sin(a)) % 34) - 17) < 1.0)
        colour[mask] = hexa(c) * (rng.uniform(0.9, 1.08) + line[:, None] * 0.055 * rows - tram[:, None] * 0.07)
        d = np.minimum(np.minimum(u[mask] - x0, x1 - u[mask]), np.minimum(v[mask] - y0, y1 - v[mask])); edge[mask] = d
        return
    t = rng.uniform(0.34, 0.66); tilt = rng.normal() * 0.0
    if w * rng.uniform(0.8, 1.25) > h:
        m = x0 + w * t; near = np.abs(u - m); one = mask & (u < m); two = mask & ~one; boxes = (x0, y0, m, y1), (m, y0, x1, y1)
    else:
        m = y0 + h * t; near = np.abs(v - m); one = mask & (v < m); two = mask & ~one; boxes = (x0, y0, x1, m), (x0, m, x1, y1)
    if depth < 3: lane[mask] = np.minimum(lane[mask], near[mask])
    split(*boxes[0], depth + 1, one); split(*boxes[1], depth + 1, two)
split(-80, -80, S + 80, S + 80, 0, np.ones((S, S), bool))
fine, mid, big = fbm(512, 3), fbm(64, 4), fbm(6, 4)
colour *= (0.86 + 0.20 * mid + 0.10 * fine)[..., None]

light = np.array([-0.62, -0.78]) # shadows fall down and right, the sun is up and left
def stamp(mask, tone, shadow=5, dark=0.42):
    """Raised things: they cast a shadow, then get painted."""
    global colour
    cast = np.zeros_like(mask)
    for k in range(1, shadow + 1): cast = np.maximum(cast, np.roll(mask, (round(k * 0.8), round(k * 0.62)), (0, 1)))
    colour = colour * (1 - dark * gaussian_filter(np.clip(cast - mask, 0, 1), 0.6))[..., None]
    colour = colour * (1 - mask[..., None]) + tone * mask[..., None]
hedge_noise = fbm(300, 2)
hedge = np.clip((2.6 + 2.6 * (mid - 0.35) - edge) * 1.2, 0, 1) * (hedge_noise > 0.30)
stamp(gaussian_filter(hedge.astype(np.float32), 0.5), hexa("#3c5f33") * (0.75 + 0.6 * fine)[..., None], 3)
road = np.clip(4.6 - lane, 0, 1); verge = np.clip(7.5 - lane, 0, 1)
colour = colour * (1 - verge[..., None]) + hexa("#93a159") * verge[..., None]; colour = colour * (1 - road[..., None]) + hexa("#d9cba4") * (0.93 + 0.1 * fine)[..., None] * road[..., None]
# River, with sandbanks, through the north; a second bend in the south.
wet = np.zeros((S, S), bool)
for base, amp, width in ((430, 120, 25), (1720, 150, 19)):
    path = base + amp * np.sin(xx * 2 * math.pi / S + base) + 46 * np.sin(xx * 6 * math.pi / S + 1.3) + (big - 0.5) * 60
    d = np.abs(yy - path); w = width * (0.8 + 0.5 * mid)
    bank = np.clip((w + 9 - d) / 4, 0, 1)[..., None]; colour = colour * (1 - bank) + hexa("#d9c48f") * bank
    water = np.clip((w - d) / 2.5, 0, 1)[..., None]; deep = np.clip((w - d) / 16, 0, 1)[..., None]
    colour = colour * (1 - water) + (hexa("#5fb0ae") * (1 - deep) + hexa("#23718a") * deep) * (0.95 + 0.1 * fine)[..., None] * water
    river = d < w + 12
    lane[river] = 99; wet |= river
# Woods and lone trees: crowns packed by blue noise, each with its own light side.
wood = (big > 0.64) & ~wet & (np.abs(yy - S / 2) > 210)
crowns = np.zeros((S, S), np.float32); lit = np.zeros((S, S), np.float32)
def crown(cx, cy, r):
    x0, x1, y0, y1 = int(max(0, cx - r - 1)), int(min(S, cx + r + 2)), int(max(0, cy - r - 1)), int(min(S, cy + r + 2))
    if x1 <= x0 or y1 <= y0: return
    dx, dy = xx[y0:y1, x0:x1] - cx, yy[y0:y1, x0:x1] - cy; q = 1 - (dx * dx + dy * dy) / (r * r); inside = q > 0
    crowns[y0:y1, x0:x1][inside] = 1; lit[y0:y1, x0:x1][inside] = (0.78 + 0.45 * (dx * light[0] + dy * light[1]) / r + rng.uniform(-0.12, 0.12))[inside]
for _ in range(42000):
    x, y = rng.random(2) * S
    if wood[int(y), int(x)]: crown(x, y, rng.uniform(3.2, 6.4))
    elif edge[int(y), int(x)] < 5 and rng.random() < 0.05 and not wet[int(y), int(x)] and abs(y - S / 2) > 150: crown(x, y, rng.uniform(2.6, 5))
stamp(crowns, (hexa("#4c7a37") * lit[..., None]) * (0.85 + 0.35 * mid)[..., None], 6, 0.5)
# Villages where lanes cross.
houses = Image.new("L", (S, S), 0); hd = ImageDraw.Draw(houses); tint = Image.new("RGB", (S, S)); td = ImageDraw.Draw(tint)
for _ in range(26):
    ys, xs = np.nonzero(lane < 2); i = rng.integers(len(xs)); cx, cy = xs[i], ys[i]
    if abs(cy - S / 2) < 230: continue
    for _ in range(rng.integers(7, 20)):
        x, y = rng.normal([cx, cy], 34); a = rng.choice([0, math.pi / 2]) + rng.normal() * 0.2; w, h = rng.uniform(3.4, 5), rng.uniform(5, 9.5)
        if not (0 <= int(x) < S and 0 <= int(y) < S) or lane[int(y), int(x)] < 9 or wet[int(y), int(x)]: continue
        c, s = math.cos(a), math.sin(a); q = lambda px, py: (x + px * c - py * s, y + px * s + py * c)
        roof = [(178, 82, 56), (196, 104, 70), (120, 118, 116), (150, 72, 52)][rng.integers(4)]; hd.polygon([q(-w, -h), q(w, -h), q(w, h), q(-w, h)], 255)
        td.polygon([q(-w, -h), q(0, -h), q(0, h), q(-w, h)], tuple(int(k * 1.14) for k in roof)); td.polygon([q(0, -h), q(w, -h), q(w, h), q(0, h)], tuple(int(k * 0.78) for k in roof))
stamp(np.asarray(houses, np.float32) / 255, np.asarray(tint, np.float32) / 255, 6, 0.5)
# Slow light over the whole land, so it doesn't look printed.
colour *= (0.90 + 0.22 * gaussian_filter(big, 20))[..., None]
grey = colour.mean(-1, keepdims=True); colour = grey + (colour - grey) * 1.12
Image.fromarray((np.clip(colour, 0, 1) * 255).astype(np.uint8)).save(sys.argv[1], quality=82, method=6)
