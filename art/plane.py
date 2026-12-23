"""Models the jump plane and writes public/art/plane.glb.
Run: blender -b --factory-startup -P art/plane.py -- public/art/plane.glb [review folder]"""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from kit import *

args = sys.argv[sys.argv.index("--") + 1:]
reset()
cream = paint("cream", "#f3ead2", 0.42); green = paint("green", "#1f7a4a", 0.42); dark = paint("dark", "#14333b", 0.55)
steel = paint("steel", "#8d989a", 0.35, 0.75); rubber = paint("rubber", "#1b2022", 0.85); glass = paint("glass", "#0d2a36", 0.08, 0.3)
yellow = paint("yellow", "#ffc21f", 0.5); web = paint("web", "#c8452c", 0.8); cabin = paint("cabin", "#b7a27a", 0.75); floor = paint("floor", "#39464a", 0.7, 0.2)
lamp = paint("lamp", "#ffe2a6", 0.5, 0, 3.0)

# Nose towards +Y in Blender, so -Z in the game. The hold is 3.7 m wide inside, its floor at z = -1.92.
FLOOR, REAR, WIDE = -1.92, 3.3, 2.05   # REAR: hinge line, at y = -REAR... the tail is towards -Y
def hull(y, w, bottom, top, power): return oval(0, y, (top + bottom) / 2, w, (top - bottom) / 2, 40, power)
sections = [(-3.3, 2.12, -2.12, 1.78, 5.0), (-2.6, 2.16, -2.16, 1.86, 4.6), (0, 2.2, -2.2, 1.95, 4.2), (4.6, 2.2, -2.2, 1.98, 4.0), (6.8, 2.12, -2.15, 1.95, 3.4),
            (8.2, 1.92, -2.0, 1.72, 2.9), (9.3, 1.55, -1.75, 1.12, 2.5), (10.1, 1.08, -1.4, 0.45, 2.3), (10.6, 0.6, -1.08, -0.08, 2.1), (10.82, 0.12, -0.72, -0.5, 2.0)]
outer = [hull(*s) for s in sections]
inner = [[Vector((p.x * 0.925, p.y, (p.z + 0.1) * 0.925 - 0.1)) for p in hull(y, w, b, t, k)] for y, w, b, t, k in sections[:6]]
body = loft("hull", outer, [cream, green, dark], caps=False)
for p in body.data.polygons:
    c = p.center
    # Livery: a green belly that sweeps up at the nose.
    if c.z < -1.05 + max(0, c.y - 5.5) * 0.12: p.material_index = 1
lining = loft("lining", inner[::-1], cabin, caps=False)
rim = loft("rim", [outer[0], inner[0]], dark, caps=False, smooth=False)
bulk = new("bulkhead", inner[-1], [tuple(range(40))], cabin)
parts = [body, lining, rim, bulk]
# Hoops and stringers in the hold: the thing you look at while the ramp drops.
for i in range(8):
    y = -2.9 + i * 1.35
    s = 0.905
    parts.append(tube(f"hoop{i}", [Vector((p.x * s, y, (p.z + 0.1) * s - 0.1)) for p in hull(y, 2.17, -2.17, 1.88, 4.5)], 0.055, steel, 6, closed=True))
for side in (-1, 1):
    for z in (-0.7, 0.15, 0.95): parts.append(box("stringer", (0.05, 10.6, 0.07), (side * 1.93, 2.4, z), steel, 0.015))
    # Webbing seats on a tube frame.
    parts.append(box("seat", (0.62, 6.4, 0.05), (side * 1.52, 1.6, FLOOR + 0.62), web, 0.02))
    parts.append(tube("frame", [(side * 1.2, -1.6, FLOOR + 0.6), (side * 1.2, 4.8, FLOOR + 0.6)], 0.032, steel, 8))
    for k in range(5):
        y = -1.5 + k * 1.55
        parts.append(tube("leg", [(side * 1.2, y, FLOOR + 0.6), (side * 1.26, y, FLOOR + 0.02)], 0.024, steel, 6))
        parts.append(box("back", (0.03, 0.09, 1.15), (side * 1.86, y, FLOOR + 1.25), web, 0.01))
        parts.append(box("back", (0.03, 0.09, 1.15), (side * 1.86, y + 0.6, FLOOR + 1.25), web, 0.01))
    parts.append(tube("static line", [(side * 0.8, -3.1, 1.42), (side * 0.8, 7.4, 1.42)], 0.018, yellow, 6))
parts.append(box("deck", (3.5, 11.0, 0.08), (0, 2.25, FLOOR - 0.04), floor, 0.02))
for x in (-1.0, -0.34, 0.34, 1.0): parts.append(box("track", (0.09, 10.9, 0.02), (x, 2.2, FLOOR + 0.008), steel, 0.005))
for y in (-1.6, 1.2, 4.0): parts.append(box("ceiling lamp", (0.7, 0.16, 0.05), (0, y, 1.6), lamp, 0.02))
parts.append(box("edge", (3.5, 0.14, 0.02), (0, -3.2, FLOOR + 0.012), yellow, 0.005))

# Tail boom above the ramp, fin and tailplane.
boom = loft("boom", [oval(0, y, z, w, h, 28, p) for y, z, w, h, p in [(-2.4, 1.42, 1.9, 0.42, 3.2), (-3.4, 1.62, 1.75, 0.36, 3.0), (-5.2, 1.98, 1.15, 0.34, 2.6), (-7.4, 2.35, 0.6, 0.3, 2.2), (-9.0, 2.6, 0.24, 0.2, 2.0), (-9.4, 2.66, 0.05, 0.06, 2.0)]], cream)
def wing(name, stations, material, up=(0, 0, 1)):
    """Stations: (span, leading y, chord, height, thickness). An aerofoil at each."""
    shape = [(0, 0), (0.02, 0.32), (0.10, 0.62), (0.28, 0.9), (0.5, 0.78), (0.75, 0.42), (1, 0.03), (0.75, -0.1), (0.5, -0.18), (0.28, -0.24), (0.10, -0.24), (0.02, -0.16)]
    rings = []
    for span, lead, chord, height, thick in stations:
        ring = [Vector((span, lead - u * chord, height + v * thick)) if up[2] else Vector((height + (v - 0.3) * thick * 0.8, lead - u * chord, span)) for u, v in shape]
        rings.append(ring)
    o = loft(name, rings, material); soften(o, 30); return o
fin = wing("fin", [(2.0, -4.6, 4.9, 0, 0.34), (2.9, -6.1, 3.4, 0, 0.3), (5.6, -8.2, 2.0, 0, 0.2), (5.9, -8.5, 1.5, 0, 0.1)], green, (0, 1, 0))
tail = wing("tailplane", [(-4.3, -8.9, 0.9, 5.62, 0.1), (-4.0, -8.5, 1.4, 5.62, 0.18), (0, -7.7, 2.3, 5.62, 0.26), (4.0, -8.5, 1.4, 5.62, 0.18), (4.3, -8.9, 0.9, 5.62, 0.1)], cream)
stripe = wing("fin stripe", [(4.15, -7.05, 2.62, 0, 0.27), (4.65, -7.42, 2.42, 0, 0.255)], cream, (0, 1, 0))
parts += [boom, fin, tail, stripe]

# High wing with flaps, tips and struts.
W = 2.08
main = wing("wing", [(-12.4, 3.2, 1.0, W + 0.36, 0.1), (-12.0, 3.7, 1.75, W + 0.34, 0.26), (-5, 4.5, 2.7, W + 0.12, 0.44), (0, 4.6, 2.95, W, 0.5), (5, 4.5, 2.7, W + 0.12, 0.44), (12.0, 3.7, 1.75, W + 0.34, 0.26), (12.4, 3.2, 1.0, W + 0.36, 0.1)], cream)
parts.append(main)
for side in (-1, 1):
    parts.append(wing("tip", [(side * 10.4, 3.9, 1.99, W + 0.293, 0.312), (side * 12.03, 3.72, 1.77, W + 0.343, 0.27)][::side], green))
    parts.append(tube("strut", [(side * 2.05, 2.9, -1.5), (side * 6.6, 3.1, W + 0.14)], 0.1, cream, 10, flat=0.45))
    parts.append(tube("strut", [(side * 2.05, 2.1, -1.5), (side * 6.6, 2.4, W + 0.14)], 0.07, cream, 10, flat=0.45))
    for a, b in ((2.6, 6.0), (6.2, 10.0)):
        parts.append(box("flap line", (b - a, 0.035, 0.02), (side * (a + b) / 2, 2.35, W + 0.33), dark, 0.004))
    # Turboprop: cowling, intake, exhaust, spinner.
    x, z = side * 4.7, W - 0.32
    parts.append(loft("cowling", [oval(x, y, z + dz, w, h, 24, 2.6) for y, dz, w, h in [(1.6, 0.18, 0.1, 0.1), (2.3, 0.1, 0.42, 0.36), (3.6, 0, 0.6, 0.6), (5.2, -0.02, 0.62, 0.64), (6.0, -0.02, 0.52, 0.55), (6.35, 0, 0.36, 0.38)]], cream))
    parts.append(loft("band", [oval(x, y, z - 0.02, w, h, 24, 2.6) for y, w, h in [(5.35, 0.628, 0.645), (5.8, 0.57, 0.595)]], green, caps=False))
    parts.append(box("intake", (0.5, 0.3, 0.16), (x, 6.0, z - 0.5), dark, 0.07))
    parts.append(tube("exhaust", [(x + side * 0.5, 5.3, z + 0.05), (x + side * 0.72, 4.9, z + 0.05), (x + side * 0.76, 4.3, z + 0.04)], 0.12, steel, 10))
    # Main wheels in sponsons.
    parts.append(loft("sponson", [oval(side * 2.25, y, -1.75, w, h, 20, 2.6) for y, w, h in [(0.3, 0.05, 0.08), (0.9, 0.36, 0.36), (2.2, 0.48, 0.48), (3.6, 0.42, 0.42), (4.7, 0.06, 0.1)]], green))
    for y in (1.7, 2.8):
        parts.append(turn("tyre", [(0.2, -0.17), (0.42, -0.17), (0.5, -0.1), (0.52, 0), (0.5, 0.1), (0.42, 0.17), (0.2, 0.17)], rubber, (side * 2.42, y, -2.42), "X"))
        parts.append(turn("hub", [(0.02, -0.19), (0.2, -0.19), (0.24, 0), (0.2, 0.19), (0.02, 0.19)], steel, (side * 2.42, y, -2.42), "X", 16))
parts.append(turn("nose tyre", [(0.12, -0.12), (0.3, -0.12), (0.36, 0), (0.3, 0.12), (0.12, 0.12)], rubber, (0, 8.4, -2.55), "X"))
parts.append(tube("nose leg", [(0, 8.4, -2.5), (0, 8.5, -1.8)], 0.07, steel, 8))
# Cockpit glass and cabin windows.
for i, (x0, x1) in enumerate([(-1.18, -0.62), (-0.56, -0.03), (0.03, 0.56), (0.62, 1.18)]):
    def skin(x, y, z): return Vector((x, y, z))
    bend = lambda x: 0.52 * (x / 1.2) ** 2
    parts.append(new("windscreen", [skin(x0, 9.12 - bend(x0), 0.98 - bend(x0) * 0.1), skin(x1, 9.12 - bend(x1), 0.98 - bend(x1) * 0.1), skin(x1 * 0.92, 8.42 - bend(x1), 1.64 - bend(x1) * 0.32), skin(x0 * 0.92, 8.42 - bend(x0), 1.64 - bend(x0) * 0.32)], [(0, 1, 2, 3)], glass, False))
for side in (-1, 1):
    for y in (-1.2, 0.2, 1.6, 5.3, 6.5):
        parts.append(turn("frame", [(0.31, -0.02), (0.31, 0.03), (0.25, 0.045)], steel, (side * 2.17, y, 0.42), "X", 20) if side > 0 else turn("frame", [(0.25, -0.045), (0.31, -0.03), (0.31, 0.02)], steel, (side * 2.17, y, 0.42), "X", 20))
        parts.append(turn("pane", [(0.001, 0), (0.25, 0), (0.25, 0.012), (0.001, 0.012)], glass, (side * 2.2, y, 0.42), "X", 20))
# Rivet lines and a beacon keep the skin from looking like plastic.
for y in (-1.9, 0.9, 3.2, 6.1):
    parts.append(tube("seam", [p * 1.0 + Vector((p.x * 0.003, 0, p.z * 0.003)) for p in hull(y, 2.2, -2.2, 1.95 if y > -1 else 1.88, 4.2 if y > -1 else 4.5)], 0.009, dark, 4, closed=True))
parts.append(turn("beacon", [(0.1, 0), (0.1, 0.06), (0.07, 0.14), (0.01, 0.17)], web, (0, 1.4, 1.98)))
parts.append(tube("aerial", [(0, 6.4, 1.95), (0, 6.1, 2.55)], 0.03, dark, 6))

# Moving parts keep their own origins.
def blade_set(side):
    x, y, z = side * 4.7, 6.45, W - 0.32
    out = [turn("spinner", [(0.36, -0.1), (0.34, 0.1), (0.24, 0.38), (0.1, 0.58), (0.01, 0.64)], green, (0, 0, 0), "Y", 24)]
    out[0].data.transform(Matrix.Rotation(math.pi, 4, "X")); out[0].data.transform(Matrix.Rotation(0, 4, "X"))
    for k in range(4):
        rings = []
        for r, chord, twist in [(0.2, 0.12, 60), (0.55, 0.24, 48), (1.1, 0.27, 34), (1.55, 0.22, 26), (1.72, 0.1, 24)]:
            t = math.radians(twist); d = Vector((math.cos(t), math.sin(t), 0)); up = Vector((-math.sin(t), math.cos(t), 0)) * 0.03
            rings.append([d * -chord / 2 + Vector((0, 0, r)), up + Vector((0, 0, r)), d * chord / 2 + Vector((0, 0, r)), -up + Vector((0, 0, r))])
        b = loft("blade", rings, dark); b.data.transform(Matrix.Rotation(k * math.pi / 2, 4, "Y")); out.append(b)
        t = new("tip", [v.co * 1.004 for v in b.data.vertices][12:], [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], yellow); out.append(t)
    o = join("prop_l" if side < 0 else "prop_r", out); o.location = (x, y, z); return o
props = [blade_set(-1), blade_set(1)]
ramp = [box("ramp skin", (3.86, 0.14, 3.6), (0, 0, 1.8), cream, 0.05), box("ramp deck", (3.4, 0.05, 3.4), (0, 0.085, 1.75), floor, 0.02)]
for z in (0.35, 0.85, 1.35, 1.85, 2.35, 2.85, 3.3): ramp.append(box("tread", (3.0, 0.03, 0.06), (0, 0.12, z), steel, 0.01))
for x in (-1.78, 1.78): ramp.append(box("ramp rail", (0.1, 0.12, 3.5), (x, 0.12, 1.78), yellow, 0.03))
ramp = join("ramp", ramp); ramp.location = (0, -REAR, FLOOR - 0.1)

# A rolled lip and rubber seal round the mouth the ramp closes against.
parts.append(tube("lip", [Vector((p.x * 0.985, p.y - 0.02, (p.z + 0.1) * 0.985 - 0.1)) for p in outer[0]], 0.1, cream, 10, closed=True))
parts.append(tube("seal", [Vector((p.x * 0.935, p.y - 0.05, (p.z + 0.1) * 0.935 - 0.1)) for p in outer[0]], 0.045, rubber, 8, closed=True))
# The front wall: a cockpit door with a porthole, a first-aid box, an extinguisher and coiled ropes.
wall = sections[5][0] - 0.06
parts.append(box("door", (1.15, 0.08, 2.35), (0, wall, FLOOR + 1.3), cream, 0.05)); parts.append(box("door step", (1.4, 0.1, 0.1), (0, wall, FLOOR + 0.08), steel, 0.02))
parts.append(turn("porthole", [(0.001, 0), (0.2, 0), (0.2, -0.03), (0.27, -0.05), (0.27, 0.02)], glass, (0, wall - 0.05, FLOOR + 1.85), "Y", 24))
parts.append(box("handle", (0.05, 0.08, 0.22), (0.42, wall - 0.08, FLOOR + 1.2), steel, 0.02))
parts.append(box("aid", (0.42, 0.16, 0.36), (1.12, wall - 0.05, FLOOR + 1.7), green, 0.04))
for w, h in ((0.24, 0.07), (0.07, 0.24)): parts.append(box("cross", (w, 0.02, h), (1.12, wall - 0.14, FLOOR + 1.7), cream, 0.004))
parts.append(tube("extinguisher", [(-1.05, wall - 0.12, FLOOR + 0.95), (-1.05, wall - 0.12, FLOOR + 1.5)], 0.1, web, 14))
for side in (-1, 1): parts.append(tube("ram", [(side * 1.86, -2.7, 0.2), (side * 1.86, -3.2, -0.6)], 0.045, steel, 8))
shell = join("shell", parts)
everything = [shell, ramp, *props]
occlusion(everything, 1.1, 40, 0.8)
print("triangles", sum(len(p.vertices) - 2 for o in everything for p in o.data.polygons))
export(args[0])
if len(args) > 1:
    ramp.rotation_euler = (math.radians(95), 0, 0)
    studio(os.path.join(args[1], "plane-back.png"), (0, -1, 0.6), 22, yaw=24, pitch=10)
    studio(os.path.join(args[1], "plane-front.png"), (0, 1, 0.6), 27, yaw=145, pitch=16)
    ramp.rotation_euler = (0, 0, 0)
