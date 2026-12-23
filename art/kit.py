"""Shared helpers for the Blender models. Units are metres, Z up, facing -Y (glTF turns that into Y up, facing +Z)."""
import math, os, sys
import bpy, bmesh
from mathutils import Matrix, Vector

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def paint(name, colour, rough=0.6, metal=0.0, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    c = tuple(int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    lin = tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)
    b.inputs["Base Color"].default_value = (*lin, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if glow:
        b.inputs["Emission Color"].default_value = (*lin, 1)
        b.inputs["Emission Strength"].default_value = glow
    m.diffuse_color = (*lin, 1)
    return m

def new(name, verts, faces, material, smooth=True, parent=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.validate(); mesh.update()
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    for m in material if isinstance(material, (list, tuple)) else [material]: mesh.materials.append(m)
    for p in mesh.polygons: p.use_smooth = smooth
    if parent: o.parent = parent
    bm = bmesh.new(); bm.from_mesh(mesh); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(mesh); bm.free()
    return o

def loft(name, rings, material, caps=True, smooth=True, closed=False):
    """Skin a list of rings, each with the same number of points."""
    n = len(rings[0]); verts = [p for r in rings for p in r]; faces = []
    count = len(rings)
    for i in range(count if closed else count - 1):
        for k in range(n):
            a, b = i * n, ((i + 1) % count) * n
            faces.append((a + k, a + (k + 1) % n, b + (k + 1) % n, b + k))
    if caps and not closed:
        faces.append(tuple(range(n))[::-1]); faces.append(tuple(range((count - 1) * n, count * n)))
    return new(name, verts, faces, material, smooth)

def oval(cx, cy, cz, rx, rz, n=32, power=2.0, axis="y"):
    """A superellipse ring. power 2 is an ellipse, higher is boxier."""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n; c, s = math.cos(a), math.sin(a)
        u = math.copysign(abs(c) ** (2 / power), c) * rx; v = math.copysign(abs(s) ** (2 / power), s) * rz
        out.append(Vector((cx + u, cy, cz + v)) if axis == "y" else Vector((cx + u, cy + v, cz)) if axis == "z" else Vector((cx, cy + u, cz + v)))
    return out

def tube(name, points, radius, material, n=10, closed=False, flat=1.0):
    """Sweep a circle (or a flat strap) along points."""
    pts = [Vector(p) for p in points]; rings = []; up = None; count = len(pts)
    for i, p in enumerate(pts):
        a = pts[(i - 1) % count] if closed or i else p; b = pts[(i + 1) % count] if closed or i < count - 1 else p
        t = (b - a).normalized()
        if up is None: up = t.orthogonal().normalized()
        up = (up - t * up.dot(t)).normalized(); side = t.cross(up)
        r = radius(i / max(1, count - 1)) if callable(radius) else radius
        rings.append([p + (up * math.cos(k * 2 * math.pi / n) * flat + side * math.sin(k * 2 * math.pi / n)) * r for k in range(n)])
    return loft(name, rings, material, closed=closed)

def box(name, size, at, material, bevel=0.03, segments=3, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:] , offset=min(bevel, min(size) * 0.49), segments=segments, affect="EDGES", profile=0.6)
    mesh = bpy.data.meshes.new(name); bm.to_mesh(mesh); bm.free()
    o = bpy.data.objects.new(name, mesh); bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(material); o.location = at; o.rotation_euler = rot
    for p in mesh.polygons: p.use_smooth = True
    apply(o); soften(o)
    return o

def turn(name, profile, material, at=(0, 0, 0), axis="Z", n=28):
    """Lathe a profile of (radius, height)."""
    rings = [[Vector((r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n), h)) for k in range(n)] for r, h in profile]
    o = loft(name, rings, material)
    if axis == "X": o.rotation_euler = (0, math.pi / 2, 0)
    if axis == "Y": o.rotation_euler = (math.pi / 2, 0, 0)
    o.location = at; apply(o); soften(o)
    return o

def apply(o):
    m = o.matrix_basis.copy(); o.data.transform(m); o.matrix_basis = Matrix()

def modify(o, kind, **settings):
    m = o.modifiers.new(kind, kind)
    for k, v in settings.items(): setattr(m, k, v)
    bpy.context.view_layer.objects.active = o
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    old = o.data; o.modifiers.clear(); o.data = mesh; bpy.data.meshes.remove(old)
    return o

def soften(o, angle=38):
    bpy.context.view_layer.objects.active = o
    o.data.set_sharp_from_angle(angle=math.radians(angle))

def join(name, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects: o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
    return o

def occlusion(objects, distance=0.6, samples=48, strength=0.85):
    """Contact shading into vertex colours, so creases and undersides read in any light."""
    from mathutils.bvhtree import BVHTree
    import random
    verts, faces = [], []
    for o in objects:
        base = len(verts); verts += [o.matrix_world @ v.co for v in o.data.vertices]; faces += [tuple(base + i for i in p.vertices) for p in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, faces); random.seed(4)
    rays = []
    for i in range(samples):
        z = 1 - (i + 0.5) / samples; r = math.sqrt(1 - z * z); a = i * 2.399963
        rays.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    for o in objects:
        layer = o.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER"); shade = []
        for v in o.data.vertices:
            n = (o.matrix_world.to_3x3() @ v.normal).normalized(); p = o.matrix_world @ v.co + n * 0.004
            q = Vector((0, 0, 1)).rotation_difference(n); dark = total = 0.0
            for ray in rays:
                hit = tree.ray_cast(p, q @ ray, distance); w = ray.z + 0.15; total += w
                if hit[0]: dark += w * (1 - hit[3] / distance) ** 0.6
            shade.append(1 - strength * min(1, dark / total * 1.25))
        for i, l in enumerate(o.data.loops):
            s = shade[l.vertex_index]; layer.data[i].color = (s, s, s, 1)

def studio(path, target, distance, yaw=35, pitch=14, size=(1100, 800), lens=50, samples=10):
    """A review render: warm sun, blue sky fill, plain backdrop."""
    s = bpy.context.scene
    s.render.engine = "CYCLES"; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.device = "CPU"
    s.render.resolution_x, s.render.resolution_y = size; s.render.filepath = path
    s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"
    w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.25, 0.50, 0.72, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.75
    if "sun" not in bpy.data.objects:
        l = bpy.data.lights.new("sun", "SUN"); l.energy = 4.2; l.angle = 0.03; l.color = (1, 0.9, 0.74)
        o = bpy.data.objects.new("sun", l); s.collection.objects.link(o); o.rotation_euler = (math.radians(48), 0, math.radians(-38))
        c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); s.collection.objects.link(c); s.camera = c
    c = s.camera; c.data.lens = lens; t = Vector(target); a, b = math.radians(yaw), math.radians(pitch)
    c.location = t + Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b))) * distance
    c.rotation_euler = (t - c.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.render.render(write_still=True)

def export(path, **more):
    """Call before studio(): the camera and sun it adds are for review only."""
    for name in ("sun", "cam"):
        if name in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[name])
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, **more)
