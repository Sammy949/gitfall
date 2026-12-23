"""Bakes public/art/clouds.webp: cloud volumes with sunlight marched through them.
Top row: seen from the side. Bottom row: the same kind of cloud seen from above, which is how you mostly meet them.
Run: python art/clouds.py public/art/clouds.webp (needs numpy, scipy, pillow)"""
import sys
import numpy as np
from PIL import Image
from scipy.fft import irfftn, rfftn
from scipy.ndimage import gaussian_filter, shift

W, H, Z, OUT = 240, 240, 90, 512
kz, ky, kx = np.meshgrid(np.fft.fftfreq(Z, 1 / 2) , np.fft.fftfreq(H, 1 / 4), np.fft.rfftfreq(W, 1 / 4), indexing="ij")
K = np.sqrt((kz * Z / 2) ** 2 * 1.0 + (ky * H / 4) ** 2 + (kx * W / 4) ** 2).astype(np.float32) + 1e-3  # cycles across the box
del kz, ky, kx

def turbulence(rng, low, high, slope):
    """Smooth random field with detail between two scales, mean 0, spread 1."""
    f = rfftn(rng.standard_normal((Z, H, W), dtype=np.float32), workers=3)
    f *= np.where((K > low) & (K < high), K ** -slope, 0)
    n = irfftn(f, s=(Z, H, W), workers=3).astype(np.float32)
    return n / n.std()

def cloud(seed, above):
    rng = np.random.default_rng(seed)
    z = np.linspace(-0.5, 0.5, Z, dtype=np.float32)[:, None, None]
    y = np.linspace(-1, 1, H, dtype=np.float32)[None, :, None]; x = np.linspace(-1, 1, W, dtype=np.float32)[None, None, :]
    warp = turbulence(rng, 0.5, 5, 2.2)
    px, py = x + warp * 0.05, y + np.roll(warp, 40, 1) * 0.05
    body = np.full((Z, H, W), -9.0, np.float32)
    n = rng.integers(7, 11)
    for i in range(n):
        a = (i + 0.5) / n * 2 - 1 + rng.uniform(-0.1, 0.1)
        if above:
            t = rng.uniform(0, 6.283); far = 0.46 * np.sqrt(rng.random()); cx, cy, r = np.cos(t) * far * 1.15, np.sin(t) * far * 0.85, rng.uniform(0.2, 0.36)
        else:
            r = rng.uniform(0.17, 0.27) + 0.14 * (1 - a * a); cx, cy = a * 0.62, 0.34 - r * 0.75 - (1 - a * a) * rng.uniform(0, 0.34)
        d = r - np.sqrt((px - cx) ** 2 + (py - cy) ** 2 + (z * 0.95 - rng.uniform(-0.12, 0.12)) ** 2)
        body = np.logaddexp(body * 16, d * 16) / 16
    billow = np.abs(turbulence(rng, 2, 11, 1.7)); fine = np.abs(turbulence(rng, 9, 38, 1.35)); wisp = turbulence(rng, 1.5, 60, 1.75)
    field = body + 0.075 - billow * 0.085 - fine * 0.036 + wisp * 0.028
    if not above: field -= np.clip((y - 0.33) / 0.1, 0, 1) * 0.35 + 0.02 * np.clip((y - 0.2) * 5, 0, 1) * np.abs(wisp)
    # Dense hearts, torn edges.
    density = np.clip(field / 0.085, 0, 1) ** 1.4 + 0.10 * np.clip((field + 0.05) / 0.06, 0, 1) ** 2
    rim = np.clip((0.96 - np.maximum(abs(x), abs(y))) / 0.14, 0, 1) * np.clip((0.49 - abs(z)) / 0.05, 0, 1)
    density = (density * rim).astype(np.float32); del body, billow, fine, wisp, warp, field
    # Sunlight, marched slice by slice from the front, down and to the right.
    lean = (1.15, 0.8) if not above else (0.8, 0.7)
    depth = np.zeros((H, W), np.float32); colour = np.zeros((H, W, 3), np.float32); through = np.ones((H, W), np.float32)
    warm = np.array([1.0, 0.965, 0.885], np.float32); cool = np.array([0.50, 0.65, 0.80], np.float32)
    height = np.broadcast_to(np.clip(0.55 - y[0] * 0.6, 0, 1) if not above else np.float32(0.72), (H, W))
    for i in range(Z):
        depth = shift(depth, lean, order=1); depth += density[i] * 0.30; here = density[i]
        lit = 0.66 * np.exp(-depth * 0.85) + 0.34 * np.exp(-depth * 0.17)
        a = 1 - np.exp(-here * 0.62)
        c = warm * (lit * 1.02)[..., None] + cool * ((0.30 + 0.42 * height) * (1 - lit * 0.62))[..., None]
        colour += (through * a)[..., None] * c; through *= 1 - a
    alpha = 1 - through; rgb = colour / np.maximum(alpha, 1e-3)[..., None]
    # Thin edges borrow the colour around them, or they turn blocky when a cloud passes close.
    w = gaussian_filter(alpha, 7) + 1e-5; fill = np.stack([gaussian_filter(colour[..., k], 7) / w for k in range(3)], -1)
    n = gaussian_filter(alpha, 0.5) + 1e-4; rgb = np.stack([gaussian_filter(colour[..., k], 0.5) / n for k in range(3)], -1)
    k = np.clip((alpha - 0.05) / 0.3, 0, 1)[..., None]; rgb = np.where(w[..., None] < 2e-4, 0.93, np.clip(rgb * k + fill * (1 - k), 0, 1))
    rgb = np.clip((rgb - 0.60) * 1.22 + 0.60, 0, 1)
    out = np.concatenate([rgb, np.clip(alpha, 0, 1)[..., None]], -1)
    return Image.fromarray((out * 255).astype(np.uint8)).resize((OUT, OUT), Image.LANCZOS)

if __name__ == "__main__":
    side = [3, 11, 24, 37]; top = [5, 14, 29, 41]
    if len(sys.argv) > 2: side, top = side[:1], top[:1]
    sheet = Image.new("RGBA", (OUT * 4, OUT * 2))
    for i, s in enumerate(side): sheet.paste(cloud(s, False), (i * OUT, 0))
    for i, s in enumerate(top): sheet.paste(cloud(s, True), (i * OUT, OUT))
    sheet.save(sys.argv[1], quality=88, alpha_quality=100, method=5, exact=True)
