"""Models the skydiver and writes public/art/diver.glb.
Standing, facing -Y. Joints sit where src/diver.ts puts its bones, so the game can pose it.
Run: blender -b --factory-startup -P art/diver.py -- public/art/diver.glb [review folder]"""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
from mathutils import noise

args = sys.argv[sys.argv.index("--") + 1:]
reset()
suit = paint("suit", "#ffb81c", 0.78); panel = paint("panel", "#12323b", 0.8); trim = paint("trim", "#f6eedb", 0.75)
shell = paint("shell", "#f4efe2", 0.22); visor = paint("visor", "#0a1c26", 0.05, 0.6); rubber = paint("rubber", "#172226", 0.75)
webbing = paint("webbing", "#1d2b30", 0.85); steel = paint("steel", "#aeb8ba", 0.3, 0.8); red = paint("handle", "#d8412a", 0.6)
g1, g2, g3 = paint("g1", "#b4dc7f", 0.7), paint("g2", "#4fae55", 0.7), paint("g3", "#17694a", 0.7)
SPREAD, STRIDE = 0.8, 0.12
def limb(origin, angle, side):
    """A point t along a limb hanging from origin, spread out from straight down."""
    o = Vector(origin); d = Vector((-side * math.sin(angle), 0, -math.cos(angle)))
    return lambda t, out=0.0, back=0.0: o + d * t + Vector((-side * math.cos(angle), 0, math.sin(angle))) * out + Vector((0, back, 0))
arms = {s: limb((-s * 0.27, 0.03, 0.30), SPREAD, s) for s in (-1, 1)}
legs = {s: limb((-s * 0.15, 0.0, -0.45), STRIDE, s) for s in (-1, 1)}

def sleeve(at, stations, n=20):
    """Rings across a limb: (t, half width, half depth, back)."""
    a, b = at(0), at(1); d = (b - a).normalized(); across = d.cross(Vector((0, 1, 0))).normalized()
    return [[at(t, 0, back) + across * math.cos(k * 2 * math.pi / n) * w + Vector((0, 1, 0)) * math.sin(k * 2 * math.pi / n) * h for k in range(n)] for t, w, h, back in stations]

torso = loft("torso", [oval(0, cy, z, w, h, 28, p, "z") for z, w, h, cy, p in [
    (-0.66, 0.10, 0.12, 0.0, 2.2), (-0.60, 0.25, 0.19, 0.01, 2.4), (-0.48, 0.315, 0.225, 0.015, 2.4), (-0.34, 0.30, 0.205, 0.005, 2.4), (-0.18, 0.27, 0.185, -0.01, 2.4),
    (0.0, 0.30, 0.205, -0.015, 2.5), (0.16, 0.335, 0.225, -0.005, 2.6), (0.29, 0.345, 0.205, 0.015, 2.5), (0.38, 0.27, 0.165, 0.02, 2.3), (0.45, 0.185, 0.15, 0.015, 2.0), (0.545, 0.15, 0.155, 0.0, 2.0)]], suit)
pieces = [torso]
for s in (-1, 1):
    pieces.append(loft("arm", sleeve(arms[s], [(-0.09, 0.08, 0.10, 0), (0.0, 0.135, 0.145, 0), (0.12, 0.132, 0.135, 0), (0.28, 0.118, 0.118, 0), (0.40, 0.112, 0.115, 0), (0.46, 0.115, 0.122, 0.006), (0.54, 0.112, 0.112, 0), (0.68, 0.098, 0.098, 0), (0.80, 0.088, 0.088, 0), (0.86, 0.072, 0.072, 0)]), suit))
    pieces.append(loft("leg", sleeve(legs[s], [(-0.10, 0.13, 0.17, 0), (0.0, 0.175, 0.20, 0.01), (0.14, 0.178, 0.19, 0.005), (0.32, 0.158, 0.168, 0), (0.48, 0.142, 0.15, -0.004), (0.56, 0.142, 0.152, -0.01), (0.66, 0.146, 0.156, 0.012), (0.80, 0.150, 0.158, 0.02), (0.94, 0.138, 0.142, 0.012), (1.03, 0.108, 0.115, 0.004)]), suit))
body = join("body", pieces)
modify(body, "REMESH", mode="VOXEL", voxel_size=0.013)
modify(body, "SMOOTH", factor=0.6, iterations=9)

# Cloth: folds gather at the joints and pull across the chest and seat.
def folds(p):
    push = 0.0
    for at, joint, reach in [(arms[-1], 0.46, 0.2), (arms[1], 0.46, 0.2), (legs[-1], 0.56, 0.22), (legs[1], 0.56, 0.22), (arms[-1], 0.80, 0.13), (arms[1], 0.80, 0.13), (legs[-1], 0.98, 0.15), (legs[1], 0.98, 0.15), (legs[-1], 0.05, 0.2), (legs[1], 0.05, 0.2)]:
        a, d = at(0), (at(1) - at(0)).normalized(); t = (p - a).dot(d); off = (p - a - d * t)
        if off.length > 0.24: continue
        near = max(0, 1 - abs(t - joint) / reach)
        if near: push += near * (0.0125 * math.sin(t * 78 + off.x * 13 + off.y * 21 + noise.noise(p * 7) * 3.2))
    waist = max(0, 1 - abs(p.z + 0.2) / 0.16) * (1 if abs(p.x) < 0.33 else 0)
    push += waist * 0.009 * math.sin(p.z * 66 + p.x * 9 + noise.noise(p * 6) * 3)
    return push + 0.006 * noise.noise(p * 9) + 0.003 * noise.noise(p * 21)
for v, n in [(v, v.normal.copy()) for v in body.data.vertices]: v.co += n * folds(v.co)
modify(body, "DECIMATE", ratio=0.36)

# Panels, cut along clean seams.
bm = bmesh.new(); bm.from_mesh(body.data)
def cut(point, normal, keep):
    faces = [f for f in bm.faces if keep(f.calc_center_median())]
    geom = list({e for f in faces for e in f.edges} | {v for f in faces for v in f.verts}) + faces
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=point, plane_no=normal, dist=0.0008)
def along(at, p): a = at(0); return (p - a).dot((at(1) - a).normalized())
def on_arm(s): return lambda p: abs(p.x) > 0.3 and p.x * -s > 0 and p.z > -0.55 and along(arms[s], p) > 0.06
def on_leg(s): return lambda p: p.z < -0.5 and p.x * -s > 0
for s in (-1, 1):
    axis = (arms[s](1) - arms[s](0)).normalized()
    for t in (0.17, 0.235, 0.265, 0.79): cut(arms[s](t), axis, on_arm(s))
    axis = (legs[s](1) - legs[s](0)).normalized()
    for t in (0.42, 0.70, 0.97): cut(legs[s](t), axis, on_leg(s))
    cut(Vector((-s * 0.215, 0, 0)), Vector((1, 0, 0.0)), lambda p: p.z < 0.24 and p.z > -0.6 and abs(p.x) < 0.36 and p.x * -s > 0)
cut(Vector((0, 0, 0.215)), Vector((0, 0, 1)), lambda p: abs(p.x) < 0.33 and p.z > 0); cut(Vector((0, 0, 0.245)), Vector((0, 0, 1)), lambda p: abs(p.x) < 0.33 and p.z > 0)
cut(Vector((0, 0, 0.47)), Vector((0, 0, 1)), lambda p: p.z > 0.3); cut(Vector((0, 0, -0.5)), Vector((0, 0, 1)), lambda p: abs(p.x) < 0.4)
for f in bm.faces:
    p = f.calc_center_median(); m = 0; f.smooth = True
    for s in (-1, 1):
        if on_arm(s)(p):
            t = along(arms[s], p); m = 1 if t < 0.17 else 0 if t < 0.235 else 2 if t < 0.265 else 0 if t < 0.79 else 1; break
        if on_leg(s)(p):
            t = along(legs[s], p); m = 1 if 0.42 < t < 0.70 or t > 0.97 else 0; break
    else:
        m = 1 if p.z > 0.245 else 2 if p.z > 0.215 else 1 if abs(p.x) > 0.215 and p.z > -0.5 else 0
    f.material_index = m
while len(body.data.materials) > 1: body.data.materials.pop()
for m in (panel, trim): body.data.materials.append(m)
bm.to_mesh(body.data); bm.free()

# Gloves and boots follow the forearm and the shin.
limbs = {}
for s in (-1, 1):
    at = arms[s]; hand = []
    hand.append(loft("palm", sleeve(at, [(0.82, 0.062, 0.062, 0), (0.86, 0.078, 0.07, 0), (0.90, 0.07, 0.055, 0), (0.95, 0.082, 0.05, 0), (1.00, 0.078, 0.045, 0), (1.03, 0.05, 0.034, 0)], 14), rubber))
    for k in range(4):
        o = (k - 1.5) * 0.036
        hand.append(tube("finger", [at(0.99, o, 0), at(1.05, o * 1.15, -0.012), at(1.105 - abs(k - 1.4) * 0.012, o * 1.2, -0.034)], lambda t: 0.0205 - 0.005 * t, rubber, 8))
    hand.append(tube("thumb", [at(0.90, -0.05, -0.01), at(0.955, -0.108, -0.03), at(1.0, -0.118, -0.045)], lambda t: 0.024 - 0.006 * t, rubber, 8))
    hand.append(tube("cuff", [at(0.855, math.cos(a) * 0.082, math.sin(a) * 0.082) for a in [i * math.pi / 8 for i in range(16)]], 0.014, trim, 6, closed=True))
    if s == 1:
        c = at(0.76, 0, 0.1); d = turn("altimeter", [(0.001, 0.05), (0.05, 0.05), (0.062, 0.035), (0.062, 0.0)], rubber, (0, 0, 0)); d.data.transform(Matrix.Translation(c) @ Matrix.Rotation(-math.pi / 2, 4, "X")); hand.append(d)
        d = turn("dial", [(0.001, 0.053), (0.044, 0.053), (0.044, 0.05), (0.001, 0.05)], trim, (0, 0, 0)); d.data.transform(Matrix.Translation(c) @ Matrix.Rotation(-math.pi / 2, 4, "X")); hand.append(d)
    limbs[f"fore{(s + 1) // 2}"] = join(f"hand{(s + 1) // 2}", hand)
    at = legs[s]; ankle = at(1.08)
    foot = [loft("boot", [oval(ankle.x, ankle.y + dy, ankle.z + dz, w, h, 18, 2.4, "z") for dz, dy, w, h in [(0.10, 0.0, 0.09, 0.10), (0.03, -0.0, 0.088, 0.10), (-0.03, -0.035, 0.092, 0.145), (-0.075, -0.06, 0.098, 0.185), (-0.11, -0.065, 0.098, 0.192)]], rubber),
            loft("sole", [oval(ankle.x, ankle.y - 0.065, ankle.z + dz, w, h, 18, 2.6, "z") for dz, w, h in [(-0.105, 0.106, 0.2), (-0.14, 0.108, 0.203), (-0.15, 0.1, 0.195)]], trim)]
    for k in range(3): foot.append(tube("lace", [(ankle.x - 0.045, ankle.y - 0.10 - k * 0.035, ankle.z + 0.035 - k * 0.024), (ankle.x + 0.045, ankle.y - 0.10 - k * 0.035, ankle.z + 0.035 - k * 0.024)], 0.008, trim, 5))
    limbs[f"shin{(s + 1) // 2}"] = join(f"boot{(s + 1) // 2}", foot)

# A full-face helmet.
H = Vector((0, -0.012, 0.70))
def dome(a, b, grow=0.0):
    """Helmet surface: a around from the front, b up from the horizon."""
    c = math.cos(b); front = max(0, math.cos(a)); low = max(0, -math.sin(b))
    rx, ry, rz = 0.205 + grow, 0.245 + grow + front * low * 0.03, 0.225 + grow
    return H + Vector((math.sin(a) * c * rx, -math.cos(a) * c * ry, math.sin(b) * rz))
top = [[dome(k * 2 * math.pi / 40, b) for k in range(40)] for b in [math.radians(d) for d in range(-52, 90, 8)]]
helmet = loft("helmet", top, shell)
lid = [[dome(a, b, 0.012 * min(1, 6 * min(i, 16 - i) / 16, 6 * min(j, 8 - j) / 8 + 0.15)) for i in range(17) for a in [math.radians(-74 + i * 9.25)]] for j in range(9) for b in [math.radians(-20 + j * 5.6 )]]
n = 17
glass = new("visor", [p for r in lid for p in r], [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(8) for i in range(16)], visor)
ring = [dome(math.radians(-76 + i * 9.5), math.radians(-23), 0.008) for i in range(17)] + [dome(math.radians(76 - i * 9.5), math.radians(28), 0.008) for i in range(17)]
head = [helmet, glass, tube("seal", ring, 0.0115, rubber, 6, closed=True), tube("neck roll", [dome(k * 2 * math.pi / 28, math.radians(-50), 0.006) for k in range(28)], 0.026, rubber, 8, closed=True)]
for a0, m in ((0, g2), (-0.034, trim), (0.034, trim)):
    w = 0.026 if m is g2 else 0.007; strip = []
    for i in range(24):
        b = math.radians(31 + i * 6.6); q = b if b < math.pi / 2 else math.pi - b; back = 0 if b < math.pi / 2 else math.pi
        p = dome(back, q, 0.004); strip += [p + Vector((a0 - w, 0, 0)), p + Vector((a0 + w, 0, 0))]
    head.append(new("stripe", strip, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(23)], m))
for s in (-1, 1):
    head.append(turn("hinge", [(0.001, 0.018), (0.03, 0.018), (0.036, 0.006), (0.036, 0)], rubber, (0, 0, 0))); head[-1].data.transform(Matrix.Translation(H + Vector((s * 0.203, -0.035, 0.02))) @ Matrix.Rotation(s * math.pi / 2, 4, "Y"))
for x in (-0.05, 0, 0.05): head.append(box("vent", (0.03, 0.02, 0.012), H + Vector((x, -0.232, -0.125)), rubber, 0.004))
head = join("head", head)

# The container: reserve above, main below, all rounded nylon with flaps.
def flap(name, w0, w1, z0, z1, y, d, m, soft=0.05):
    return loft(name, [oval(0, y + dy, z, w, dd, 28, 3.6, "z") for z, w, dd, dy in [(z0, w0 * 0.86, d * 0.55, 0), (z0 + soft * 0.35, w0 * 0.97, d * 0.86, 0), (z0 + soft, w0, d, 0), (z1 - soft, w1, d, 0), (z1 - soft * 0.35, w1 * 0.97, d * 0.86, 0), (z1, w1 * 0.86, d * 0.55, 0)]], m)
pack = [flap("main", 0.215, 0.235, -0.36, 0.02, 0.29, 0.125, panel), flap("reserve", 0.235, 0.215, 0.0, 0.36, 0.28, 0.12, suit),
        flap("back pad", 0.2, 0.2, -0.34, 0.34, 0.2, 0.05, webbing)]
pack.append(box("main flap", (0.27, 0.035, 0.27), (0, 0.405, -0.15), panel, 0.016)); pack.append(box("reserve flap", (0.29, 0.035, 0.24), (0, 0.392, 0.19), suit, 0.016))
pack.append(box("piping", (0.44, 0.03, 0.016), (0, 0.385, 0.01), trim, 0.006))
for i, (x, z, m) in enumerate([(-1, 1, g1), (0, 1, g3), (1, 1, g2), (-1, 0, g3), (0, 0, g2), (1, 0, g1), (-1, -1, g2), (0, -1, g1), (1, -1, g3)]):
    pack.append(box("day", (0.052, 0.014, 0.052), (x * 0.063, 0.428, -0.15 + z * 0.063), m, 0.008))
pack.append(tube("closing loop", [(-0.03, 0.415, 0.2), (0, 0.425, 0.17), (0.03, 0.415, 0.2)], 0.006, steel, 6)); pack.append(box("pin cover", (0.09, 0.02, 0.07), (0, 0.414, 0.24), trim, 0.008))
pack.append(box("pilot pouch", (0.2, 0.05, 0.09), (0, 0.33, -0.365), webbing, 0.02)); pack.append(turn("hackey", [(0.001, 0.034), (0.02, 0.03), (0.032, 0.012), (0.032, -0.012), (0.02, -0.03), (0.001, -0.034)], red, (0.12, 0.35, -0.385), "X", 14))
pack = join("pack", pack)
straps = []
def strap(points, w=0.027):
    straps.append(tube("strap", points, w, webbing, 10, flat=0.28))
def front(x, z): return -0.235 + abs(x) * 0.16 + max(0, z - 0.2) * 0.25 + max(0, -z - 0.05) * 0.06
for s in (-1, 1):
    strap([(s * 0.13, 0.25, 0.33), (s * 0.155, 0.13, 0.425), (s * 0.165, 0.0, 0.432), (s * 0.17, -0.12, 0.375), (s * 0.172, -0.2, 0.26), (s * 0.172, front(0.17, 0.1) - 0.01, 0.1), (s * 0.18, front(0.18, -0.1) - 0.01, -0.1), (s * 0.205, -0.19, -0.3)])
    strap([(s * 0.205, -0.19, -0.3), (s * 0.3, -0.06, -0.31), (s * 0.29, 0.1, -0.29), (s * 0.19, 0.2, -0.26)])
    at = legs[-s]; strap([at(0.13, math.cos(a) * 0.196, math.sin(a) * 0.206 + 0.004) + Vector((0, 0, math.cos(a) * 0.05)) for a in [i * math.pi / 7 for i in range(15)]])
    straps.append(turn("ring", [(0.02, -0.007), (0.043, -0.007), (0.047, 0), (0.043, 0.007), (0.02, 0.007)], steel, (s * 0.172, -0.222, 0.24), "Y", 18)); straps.append(turn("ring", [(0.012, -0.006), (0.028, -0.006), (0.03, 0), (0.028, 0.006), (0.012, 0.006)], steel, (s * 0.17, -0.19, 0.31), "Y", 16))
    straps.append(box("buckle", (0.06, 0.016, 0.045), (s * 0.176, front(0.176, 0.0) - 0.022, 0.0), steel, 0.006))
strap([(-0.17, front(0.17, 0.12) - 0.014, 0.12), (0, -0.25, 0.115), (0.17, front(0.17, 0.12) - 0.014, 0.12)], 0.02)
straps.append(tube("cutaway handle", [(0.172, -0.235, 0.02), (0.172, -0.275, 0.035), (0.172, -0.275, 0.1), (0.172, -0.235, 0.115)], 0.016, red, 8)); straps.append(tube("reserve handle", [(-0.172, -0.235, 0.02), (-0.172, -0.275, 0.035), (-0.172, -0.275, 0.1), (-0.172, -0.235, 0.115)], 0.013, steel, 8))
harness = join("harness", straps)

everything = [body, head, pack, harness, *limbs.values()]
print("triangles", sum(len(p.vertices) - 2 for o in everything for p in o.data.polygons))
occlusion([body, head, *limbs.values()], 0.35, 40, 0.75); occlusion([pack, harness], 0.25, 32, 0.7)

# Skeleton. Weights fall off across each joint.
JOINTS = {"torso": ((0, 0, -0.45), (0, 0, 0.35))}
for s in (-1, 1):
    k = (s + 1) // 2
    JOINTS[f"arm{k}"] = (arms[s](0), arms[s](0.46)); JOINTS[f"fore{k}"] = (arms[s](0.46), arms[s](0.95)); JOINTS[f"leg{k}"] = (legs[s](0), legs[s](0.56)); JOINTS[f"shin{k}"] = (legs[s](0.56), legs[s](1.1))
data = bpy.data.armatures.new("rig"); rig = bpy.data.objects.new("rig", data); bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="EDIT")
for name, (a, b) in JOINTS.items(): e = data.edit_bones.new(name); e.head, e.tail = a, b
bpy.ops.object.mode_set(mode="OBJECT")
skin = join("skin", [body, *limbs.values()])
groups = {name: skin.vertex_groups.new(name=name) for name in JOINTS}
step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (v - a) / (b - a))))
for v in skin.data.vertices:
    p = v.co; w = {"torso": 1.0}
    for s in (-1, 1):
        k = (s + 1) // 2
        if p.x * -s <= 0: continue
        t, u = along(arms[s], p), along(legs[s], p)
        off = (p - arms[s](t)).length
        if p.z > -0.62 and t > -0.04 and off < 0.2 and abs(p.x) > 0.2:
            a = step(t, -0.03, 0.13) * step(abs(p.x), 0.22, 0.34); f = step(t, 0.36, 0.56); w = {"torso": 1 - a, f"arm{k}": a * (1 - f), f"fore{k}": a * f}
        elif p.z < -0.42:
            a = step(-p.z, 0.44, 0.64); f = step(u, 0.44, 0.68); w = {"torso": 1 - a, f"leg{k}": a * (1 - f), f"shin{k}": a * f}
    for name, value in w.items():
        if value > 0.001: groups[name].add([v.index], value, "REPLACE")
skin.parent = rig; skin.modifiers.new("rig", "ARMATURE").object = rig
export(args[0], export_skins=True, export_animations=False)
if len(args) > 1:
    studio(os.path.join(args[1], "diver-front.png"), (0, 0, -0.35), 6.2, yaw=28, pitch=6, size=(560, 700), lens=60)
    studio(os.path.join(args[1], "diver-back.png"), (0, 0, -0.35), 6.2, yaw=205, pitch=16, size=(560, 700), lens=60)
