"""Models the parachute, a hot-air balloon, and what stands around the landing field. Writes public/art/props.glb.
Run: blender -b --factory-startup -P art/props.py -- public/art/props.glb [review folder]"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
from mathutils import noise
args = sys.argv[sys.argv.index("--") + 1:]
reset(); random.seed(7)
cream = paint("cream", "#f8f0dc", 0.7); green = paint("green", "#2c9152", 0.7); ink = paint("ink", "#14333b", 0.7); cord = paint("cord", "#e9e2cf", 0.8)
red = paint("red", "#d9452b", 0.7); amber = paint("amber", "#ffb81c", 0.7); blue = paint("blue", "#2a66c8", 0.7); wicker = paint("wicker", "#9b6a3a", 0.9)
bark = paint("bark", "#6a4a30", 0.95); leaf = paint("leaf", "#4d8a3a", 0.95); leaf2 = paint("leaf2", "#77a63f", 0.95); wood = paint("barn", "#a83a28", 0.85); roof = paint("roof", "#56636a", 0.7); hay = paint("hay", "#d9b45a", 0.95)
out = []
def place(o, at): o.location = at; out.append(o); return o

# Parachute: twelve gores that billow between their seams, a scalloped hem and a vent. Lines meet at the origin.
G, R = 12, 4.6; verts = []; faces = []; mats = []; rows = 14; per = 6
def canopy(u, v):  # u around in gores, v from the vent (0) to the hem (1)
    f = u % 1; seam = math.sin(math.pi * f); a = u / G * 2 * math.pi; b = 0.10 + v * 1.36
    r = R * math.sin(b) * (1 + 0.075 * seam * v) * (1 - 0.10 * max(0, v - 0.8) * 5 * 0.55); z = 5.5 + R * 0.74 * math.cos(b) + 0.17 * seam * v + (0.30 * seam * max(0, v - 0.86) / 0.14 if v > 0.86 else 0)
    return Vector((r * math.cos(a), r * math.sin(a), z))
cols = G * per
for j in range(rows + 1):
    for i in range(cols): verts.append(canopy(i / per, j / rows))
for j in range(rows):
    for i in range(cols): faces.append((j * cols + i, j * cols + (i + 1) % cols, (j + 1) * cols + (i + 1) % cols, (j + 1) * cols + i)); mats.append((i // per) % 2)
top = new("canopy", verts, faces, [green, cream])
for p, m in zip(top.data.polygons, mats): p.material_index = m
parts = [top]
for g in range(G):
    parts.append(tube("seam", [canopy(g, j / 10) * 1.0 + Vector((0, 0, 0.012)) for j in range(11)], 0.018, ink, 4))
    hem = canopy(g, 1); side = 1 if hem.x > 0 else -1; join_at = Vector((side * 0.16, 0, 0.55))
    parts.append(tube("line", [hem, hem.lerp(join_at, 0.55) + Vector((0, 0, -0.06)), join_at], 0.011, cord, 3))
for s in (-1, 1): parts.append(tube("riser", [(s * 0.16, 0, 0.56), (s * 0.17, 0, -0.25)], 0.028, ink, 6, flat=0.4))
place(join("chute", parts), (0, 0, 0))

# Hot-air balloon.
def balloon(name, bands):
    G = 16; per = 4; cols = G * per; prof = [(0.02, 13.2), (1.6, 13.05), (3.3, 12.4), (4.8, 11.1), (5.6, 9.3), (5.65, 7.6), (5.05, 5.7), (3.9, 3.9), (2.6, 2.3), (1.55, 1.1), (1.25, 0.7)]
    fine = []
    for i in range(len(prof) - 1):
        for k in range(3): t = k / 3; fine.append((prof[i][0] * (1 - t) + prof[i + 1][0] * t, prof[i][1] * (1 - t) + prof[i + 1][1] * t))
    fine.append(prof[-1]); fine = [fine[0]] + [tuple((fine[i - 1][k] + fine[i][k] * 2 + fine[i + 1][k]) / 4 for k in (0, 1)) for i in range(1, len(fine) - 1)] + [fine[-1]]
    v, f, m = [], [], []
    for r, z in fine:
        for i in range(cols): a = i / cols * 2 * math.pi; b = 1 + 0.035 * abs(math.sin(math.pi * (i % per) / per)); v.append(Vector((r * b * math.cos(a), r * b * math.sin(a), z)))
    for j in range(len(fine) - 1):
        for i in range(cols): f.append((j * cols + i, j * cols + (i + 1) % cols, (j + 1) * cols + (i + 1) % cols, (j + 1) * cols + i)); m.append(bands(i // per, j))
    e = new("envelope", v, f, [red, cream, amber, blue, green])
    for p, k in zip(e.data.polygons, m): p.material_index = k
    ps = [e, box("basket", (1.3, 1.3, 0.95), (0, 0, -1.6), wicker, 0.12), tube("rim", [(x * 0.66, y * 0.66, -1.12) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0.07, ink, 6, closed=True), box("burner", (0.5, 0.5, 0.22), (0, 0, -0.1), ink, 0.05)]
    for x in (-1, 1):
        for y in (-1, 1): ps.append(tube("rope", [(x * 0.62, y * 0.62, -1.1), (x * 0.25, y * 0.25, -0.1), (x * 0.86, y * 0.86, 0.75)], 0.025, ink, 4))
    return join(name, ps)
place(balloon("balloon0", lambda g, j: 0 if (g + j // 5) % 4 < 2 else 1), (18, 0, 0))
place(balloon("balloon1", lambda g, j: 1 if 11 <= j <= 15 else 3 if g % 2 else 2), (34, 0, 0))

def tree(name, m1, m2, tall, wide):
    ps = [tube("trunk", [(0, 0, -0.2), (0.05, 0.02, tall * 0.3), (0, 0, tall * 0.62)], lambda t: 0.28 - 0.18 * t, bark, 7)]
    for i in range(9):
        a = i * 2.4; r = wide * (0.62 if i else 0) * (0.6 + 0.4 * random.random()); z = tall * (0.52 + 0.40 * (1 - r / wide) + 0.06 * random.random()); s = wide * random.uniform(0.42, 0.6)
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1); mesh = bpy.data.meshes.new("leaf")
        for v in bm.verts: v.co *= 1 + 0.30 * noise.noise(v.co * 2.2 + Vector((i * 3, 0, 0))); v.co = Vector((v.co.x * s + math.cos(a) * r, v.co.y * s + math.sin(a) * r, v.co.z * s * 0.8 + z))
        bm.to_mesh(mesh); bm.free(); mesh.shade_smooth(); o = bpy.data.objects.new("leaf", mesh); bpy.context.scene.collection.objects.link(o); mesh.materials.append(m1 if i % 3 else m2); ps.append(o)
    return join(name, ps)
place(tree("tree0", leaf, leaf2, 8.5, 3.6), (46, 0, 0)); place(tree("tree1", leaf2, leaf, 6.2, 2.7), (54, 0, 0))
poplar = [tube("trunk", [(0, 0, -0.2), (0, 0, 2.5)], 0.18, bark, 6)]
for i in range(6):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1); mesh = bpy.data.meshes.new("leaf"); w = [0.95, 1.2, 1.2, 1.0, 0.75, 0.42][i]
    for v in bm.verts: v.co *= 1 + 0.28 * noise.noise(v.co * 2.4 + Vector((i * 5, 1, 0))); v.co = Vector((v.co.x * w, v.co.y * w, v.co.z * 1.5 + 2.2 + i * 1.75))
    bm.to_mesh(mesh); bm.free(); mesh.shade_smooth(); o = bpy.data.objects.new("leaf", mesh); bpy.context.scene.collection.objects.link(o); mesh.materials.append(leaf); poplar.append(o)
place(join("tree2", poplar), (60, 0, 0))

# Barn, silo, windsock, bales.
b = [box("walls", (9, 13, 5), (0, 0, 2.5), wood, 0.05)]
prof = [(-4.5, 5), (-3.2, 7.6), (0, 9.1), (3.2, 7.6), (4.5, 5)]
b.append(new("gable", [Vector((x, y, z)) for y in (-6.5, 6.5) for x, z in prof], [(0, 1, 2, 3, 4), (5, 6, 7, 8, 9)], wood, False))
for i in range(4):
    (x0, z0), (x1, z1) = prof[i], prof[i + 1]; n = Vector((-(z1 - z0), 0, x1 - x0)).normalized() * 0.16; e = Vector((x1 - x0, 0, z1 - z0)).normalized() * 0.28
    q = [Vector((x0, 0, z0)) - e, Vector((x1, 0, z1)) + e]; y = 7.1
    b.append(new("roof", [p + o + Vector((0, s * y, 0)) for s in (-1, 1) for o in (Vector(), n) for p in q], [(0, 1, 3, 2), (4, 6, 7, 5), (2, 3, 7, 6), (0, 4, 5, 1), (0, 2, 6, 4), (1, 5, 7, 3)], roof, False))
b += [box("door", (3.6, 0.12, 3.8), (0, -6.52, 1.9), cream, 0.03), box("door in", (3.2, 0.14, 3.4), (0, -6.54, 1.85), wood, 0.03), box("brace", (0.2, 0.18, 4.6), (0, -6.56, 1.85), cream, 0.02, rot=(0, 0.75, 0)), box("brace", (0.2, 0.18, 4.6), (0, -6.56, 1.85), cream, 0.02, rot=(0, -0.75, 0)), box("loft", (1.5, 0.14, 1.5), (0, -6.53, 6.3), cream, 0.03), box("loft in", (1.2, 0.16, 1.2), (0, -6.54, 6.3), ink, 0.03)]
b.append(turn("silo", [(1.9, 0), (1.9, 9), (1.75, 9.9), (1.2, 10.7), (0.02, 11.1)], cream, (7.2, 3, 0)))
for z in (2, 4, 6, 8): b.append(turn("band", [(1.93, -0.07), (1.96, 0), (1.93, 0.07)], roof, (7.2, 3, z)))
place(join("barn", b), (78, 0, 0))
w = [tube("mast", [(0, 0, 0), (0, 0, 6)], 0.07, cream, 8), tube("hoop", [(0.0, math.cos(a) * 0.42, 5.7 + math.sin(a) * 0.42) for a in [i * math.pi / 8 for i in range(16)]], 0.03, ink, 5, closed=True)]
for i in range(5): w.append(loft("sock", [oval(0.05 + k * 0.7, 0, 5.7 - (k * 0.7) ** 2 * 0.045, 0.42 - k * 0.052, 0.42 - k * 0.052, 14, 2, "x") for k in (i, i + 1)], red if i % 2 == 0 else cream, caps=False))
place(join("windsock", w), (92, 0, 0))
h = turn("bale", [(0.02, -0.62), (0.66, -0.62), (0.75, -0.54), (0.77, 0), (0.75, 0.54), (0.66, 0.62), (0.02, 0.62)], hay, (0, 0, 0.74), "X", 22); place(join("bale", [h] + [tube("twine", [(x, math.cos(a) * 0.775, 0.74 + math.sin(a) * 0.775) for a in [i * math.pi / 11 for i in range(22)]], 0.012, ink, 4, closed=True) for x in (-0.3, 0, 0.3)]), (96, 0, 0))
print("triangles", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in out})
for o in out: occlusion([o], 1.2 if o.name != "bale" else 0.4, 24, 0.7)
export(args[0])
if len(args) > 1:
    studio(os.path.join(args[1], "props-air.png"), (17, 0, 6), 62, yaw=-12, pitch=8, size=(1300, 700)); studio(os.path.join(args[1], "props-land.png"), (72, 0, 4), 74, yaw=-25, pitch=12, size=(1500, 600))
