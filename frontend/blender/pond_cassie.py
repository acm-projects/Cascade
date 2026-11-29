"""Cassie, the pond frog, remastered in Blender (she used to be built from three.js spheres and boxes in
scripts/build-reference-frog.mjs + scripts/build-pond-cassie.mjs). Same shape, colours, part names and animations,
so the website code doesn't change - just smooth, properly modelled and bevelled.

Run it (no Blender window needed):
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python frontend/blender/pond_cassie.py
    (add  -- --preview  to also render preview pictures into frontend/blender/previews/)

It makes:
    frontend/blender/pond_cassie.blend            - open this in Blender to look at or edit her
    frontend/public/models/frog_pond_diver.glb    - the file the website loads:
        features/howItWorks/pondScene.js (hopping on the lily pads, no gear)
        features/landing3d/swimmerScene.js (swimming on the Projects page, all her gear on)

What the website relies on (keep these when editing):
    - parts named Body, Head, EyeLeft/EyeRight, HindLegLeft/HindLegRight, ArmLeft/ArmRight
    - the dive gear groups (DivingGoggles, DivingSnorkel, DivingHarness, DivingAirTank, DiveFinsLeft/Right) have the
      custom property divingGear = True (it reaches the website as userData.divingGear)
    - two animations, each an NLA track: "Idle" (4 s loop: breathing and a blink) and
      "Leap" (0.8 s: crouch, kick, fly, land; the website moves her through the air in time with it)
She faces -Y in Blender (toward you on the website), stands on Z = 0 and is about 1 tall.

The measurements below are the old three.js ones (x right, y up, z toward you); P() and S() turn them into Blender's.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
BLEND_PATH = os.path.join(HERE, "pond_cassie.blend")
GLB_PATH = os.path.join(HERE, "..", "public", "models", "frog_pond_diver.glb")
PREVIEW_DIR = os.path.join(HERE, "previews")
FPS = 30


def P(x, y, z):
    """A three.js position (y up, z toward you) as a Blender one (z up, -y toward you)."""
    return (x, -z, y)


def S(x, y, z):
    """A three.js size or scale as a Blender one."""
    return (x, z, y)


# ---------- materials ----------
def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def material(name, hex_color, roughness=0.7, alpha=1.0, glow=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    rgb = [srgb_to_linear(int(hex_color[i:i + 2], 16) / 255) for i in (1, 3, 5)]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    if glow:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1)
        bsdf.inputs["Emission Strength"].default_value = glow
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        else:
            mat.blend_method = "BLEND"
        mat.use_backface_culling = False
    return mat


M = {
    "skin": material("Skin", "#83ee24", 0.62),
    "head": material("HeadSkin", "#87f32b", 0.6),
    "dark": material("DarkSkin", "#56bd27", 0.68),
    "feet": material("Feet", "#a2f72e", 0.6),
    "spot": material("Spots", "#72d834", 0.7),
    "cream": material("Belly", "#f7ffce", 0.65),
    "white": material("EyeWhite", "#ffffff", 0.18),
    "pupil": material("Pupil", "#102d38", 0.1),
    "pink": material("Cheeks", "#f99abd", 0.6),
    "smile": material("Smile", "#24522e", 0.6),
    "aqua": material("Aqua", "#20c5d8", 0.3),
    "yellow": material("Yellow", "#ffd53a", 0.4),
    "navy": material("Navy", "#1d4355", 0.6),
    "silver": material("Silver", "#d0e4e7", 0.3),
    "red": material("Red", "#ff4d4d", 0.45),
    "blue": material("Blue", "#3d9be0", 0.4),
    "glass": material("MaskGlass", "#9fe4ff", 0.06, alpha=0.38),
    "glint": material("Glint", "#ffffff", 0.2, glow=0.6),
}


# ---------- building blocks ----------
def link(obj, parent, location=(0, 0, 0)):
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = location
    return obj


def group(name, parent, at=(0, 0, 0)):
    """An empty that parts hang off (three.js: a Group). at: three.js position."""
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_size = 0.05
    return link(empty, parent, P(*at))


def mesh_object(name, bm, mat, parent, at=(0, 0, 0), smooth=True, crease=None):
    """crease: smooth, but keep edges sharper than this many degrees crisp (for boxes and cylinders)."""
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    for poly in data.polygons:
        poly.use_smooth = smooth
    if crease is not None and hasattr(data, "set_sharp_from_angle"):
        data.set_sharp_from_angle(angle=math.radians(crease))
    data.materials.append(mat)
    return link(bpy.data.objects.new(name, data), parent, P(*at))


def orb(name, parent, at, scale, mat, stretch_back=None):
    """A smooth ball. scale: its three.js radii. stretch_back: make the back half this much deeper."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=1)
    if stretch_back:
        for v in bm.verts:
            if v.co.y > 0:
                v.co.y *= stretch_back
    sx, sy, sz = S(*scale)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    return mesh_object(name, bm, mat, parent, at)


def block(name, parent, at, size, mat, radius=0.04):
    """A box with softly rounded edges. size: three.js width, height, depth."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    sx, sy, sz = S(*size)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    radius = min(radius, min(sx, sy, sz) * 0.49)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=radius, segments=5, profile=0.5, affect="EDGES")
    return mesh_object(name, bm, mat, parent, at, crease=35)


def cylinder(name, parent, at, radius_top, radius_bottom, height, mat, segments=40):
    """Standing up (three.js y). Ends slightly rounded."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments, radius1=radius_bottom, radius2=radius_top, depth=height)
    rims = [e for e in bm.edges if len(e.link_faces) == 2 and any(len(f.verts) > 4 for f in e.link_faces)]
    bmesh.ops.bevel(bm, geom=rims, offset=min(radius_top, radius_bottom) * 0.15, segments=3, profile=0.5, affect="EDGES")
    return mesh_object(name, bm, mat, parent, at, crease=35)


def tube(name, parent, points, radius, mat, cyclic=False, at=(0, 0, 0)):
    """A smooth round tube along three.js points (the smile, straps, snorkel, hose)."""
    curve = bpy.data.curves.new(name + "Curve", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 4
    curve.use_fill_caps = True
    spline = curve.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for point, p in zip(spline.points, points):
        point.co = (*P(*p), 1)
    spline.use_endpoint_u = not cyclic
    spline.use_cyclic_u = cyclic
    spline.order_u = min(4, len(points))
    spline.resolution_u = 16
    temp = bpy.data.objects.new(name + "Temp", curve)
    bpy.context.scene.collection.objects.link(temp)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    data = bpy.data.meshes.new_from_object(temp.evaluated_get(depsgraph))
    bpy.data.objects.remove(temp)
    bpy.data.curves.remove(curve)
    data.name = name
    for poly in data.polygons:
        poly.use_smooth = True
    data.materials.clear()
    data.materials.append(mat)
    return link(bpy.data.objects.new(name, data), parent, P(*at))


def rounded_rect(w, h, r, steps=10):
    """The outline of a rounded rectangle, as (u, v) points going round."""
    out = []
    for cx, cy, start in [(w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)]:
        for i in range(steps + 1):
            a = math.radians(start + 90 * i / steps)
            out.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return out


def gear(name, parent, at=(0, 0, 0)):
    """A piece of dive gear: the website shows it underwater only (userData.divingGear)."""
    g = group(name, parent, at)
    g["divingGear"] = True
    return g


# ---------- Cassie ----------
def build():
    root = bpy.data.objects.new("Frog", None)
    bpy.context.scene.collection.objects.link(root)
    body = group("Body", root, (0, 0.12, 0))
    orb("Torso", body, (0, 0.19, -0.03), (0.285, 0.255, 0.23), M["skin"])
    block("CreamBelly", body, (0, 0.19, 0.185), (0.40, 0.245, 0.10), M["cream"], 0.05)
    orb("RoundedRump", body, (0, 0.17, -0.16), (0.285, 0.235, 0.21), M["skin"])
    for i, (x, y, z, r) in enumerate([(-0.12, 0.24, -0.325, 0.034), (0.12, 0.24, -0.325, 0.034), (0, 0.30, -0.29, 0.045), (-0.07, 0.14, -0.36, 0.025), (0.07, 0.14, -0.36, 0.025)]):
        orb(f"BackMark{i}", body, (x, y, z), (r, r, 0.012), M["spot"])

    head = group("Head", body, (0, 0.48, 0.015))
    orb("RoundHead", head, (0, 0, 0), (0.46, 0.245, 0.29), M["head"], stretch_back=1.42)
    eyes = []
    for side in (-1, 1):
        label = "Left" if side < 0 else "Right"
        eye = group("Eye" + label, head, (side * 0.205, 0.19, 0.04))
        eyes.append(eye)
        orb("EyeSocket" + label, eye, (0, 0, -0.025), (0.208, 0.22, 0.205), M["skin"])
        orb("EyeWhite" + label, eye, (0, 0.012, 0.052), (0.187, 0.198, 0.185), M["white"])
        orb("GlossyPupil" + label, eye, (-0.022, -0.018, 0.205), (0.112, 0.128, 0.067), M["pupil"])
        orb("LargeHighlight" + label, eye, (-0.055, 0.043, 0.266), (0.035, 0.038, 0.014), M["white"])
        orb("SmallHighlight" + label, eye, (0.005, -0.072, 0.271), (0.017, 0.018, 0.01), M["white"])
        orb("Blush" + label, head, (side * 0.325, -0.085, 0.224), (0.057, 0.032, 0.022), M["pink"])
    smile = [(-0.05 * math.cos(math.pi * i / 12), -0.065 - 0.038 * math.sin(math.pi * i / 12), 0.294) for i in range(13)]
    tube("HappySmile", head, smile, 0.012, M["smile"])

    legs, arms = [], []
    for side in (-1, 1):
        label = "Left" if side < 0 else "Right"
        leg = group("HindLeg" + label, root, (side * 0.245, 0.19, -0.055))
        legs.append(leg)
        orb("FoldedThigh" + label, leg, (side * 0.045, -0.025, 0), (0.14, 0.18, 0.18), M["dark"])
        orb("Shin" + label, leg, (side * 0.03, -0.09, 0.14), (0.10, 0.10, 0.12), M["skin"])
        block("Foot" + label, leg, (side * 0.025, -0.155, 0.22), (0.17, 0.07, 0.23), M["feet"], 0.03)
        arm = group("Arm" + label, body, (side * 0.255, 0.23, 0.06))
        arms.append(arm)
        orb("UpperArm" + label, arm, (side * 0.055, -0.035, 0.025), (0.075, 0.105, 0.075), M["skin"])
        block("LittleHand" + label, arm, (side * 0.025, -0.11, 0.13), (0.12, 0.105, 0.12), M["feet"], 0.04)
    return {"root": root, "body": body, "head": head, "eyes": eyes, "legs": legs, "arms": arms}


def add_gear(parts):
    head, body = parts["head"], parts["body"]
    # The dive mask: one rounded yellow frame with pale-blue glass across both eyes, just in front of them
    goggles = gear("DivingGoggles", head)
    mx, my, mz, mw, mh, mr, rim = 0, 0.23, 0.35, 0.8, 0.34, 0.15, 0.04
    outline = rounded_rect(mw - rim, mh - rim, mr - rim / 2)
    tube("MaskFrame", goggles, [(mx + u, my + v, mz) for u, v in outline], rim / 2 + 0.006, M["yellow"], cyclic=True)
    bm = bmesh.new()
    verts = [bm.verts.new(P(mx + u, my + v, mz - 0.006)) for u, v in rounded_rect(mw - rim * 1.6, mh - rim * 1.6, mr - rim)]
    bm.faces.new(verts)
    glass = mesh_object("MaskGlass", bm, M["glass"], goggles)
    glass.data.polygons[0].use_smooth = False
    for i, (u, v, w, h) in enumerate([(-0.22, 0.10, 0.1, 0.022), (-0.25, 0.06, 0.05, 0.018), (0.16, 0.10, 0.1, 0.022), (0.13, 0.06, 0.05, 0.018)]):
        bm = bmesh.new()
        corners = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
        c, s = math.cos(0.55), math.sin(0.55)
        bm.faces.new([bm.verts.new(P(mx + u + a * c - b * s, my + v + a * s + b * c, mz + 0.004)) for a, b in corners])
        mesh_object(f"MaskGlint{i}", bm, M["glint"], goggles, smooth=False)
    for side in (-1, 1):
        block(f"MaskStrapClip{'Left' if side < 0 else 'Right'}", goggles, (side * (mw / 2 + 0.005), my, mz - 0.05), (0.05, 0.09, 0.09), M["navy"], 0.015)
    strap = [(0.42, 0.23, 0.3), (0.44, 0.22, 0.1), (0.41, 0.2, -0.12), (0.3, 0.18, -0.29), (0, 0.17, -0.37),
             (-0.3, 0.18, -0.29), (-0.41, 0.2, -0.12), (-0.44, 0.22, 0.1), (-0.42, 0.23, 0.3)]
    tube("MaskStrap", goggles, strap, 0.026, M["navy"])

    # The snorkel: yellow tube clipped to the right of the mask, red cap, blue mouthpiece by her mouth
    snorkel = gear("DivingSnorkel", head)
    tube("YellowSnorkel", snorkel, [(0.2, -0.1, 0.33), (0.4, -0.1, 0.3), (0.53, -0.02, 0.24), (0.54, 0.2, 0.2), (0.53, 0.42, 0.17)], 0.03, M["yellow"])
    cylinder("SnorkelCap", snorkel, (0.53, 0.45, 0.17), 0.042, 0.038, 0.07, M["red"])
    block("SnorkelMouthpiece", snorkel, (0.17, -0.1, 0.335), (0.1, 0.06, 0.05), M["blue"], 0.02)
    ring = [(0.54 + math.cos(a) * 0.04, 0.2, 0.2 + math.sin(a) * 0.04) for a in [i * math.tau / 12 for i in range(12)]]
    tube("SnorkelClip", snorkel, ring, 0.012, M["blue"], cyclic=True)

    # Harness straps over her shoulders, and the air tank on her back with a hose
    harness = gear("DivingHarness", body)
    for side in (-1, 1):
        label = "Left" if side < 0 else "Right"
        block("ScubaShoulderStrap" + label, harness, (side * 0.18, 0.22, 0.22), (0.036, 0.29, 0.025), M["navy"], 0.01)
        block("ScubaBuckle" + label, harness, (side * 0.18, 0.15, 0.244), (0.052, 0.05, 0.018), M["silver"], 0.008)
    tank = gear("DivingAirTank", body, (0, 0.18, -0.37))
    cylinder("TankCylinder", tank, (0, 0, 0), 0.10, 0.10, 0.30, M["aqua"])
    for y in (-0.15, 0.15):
        orb(f"TankCap{'Top' if y > 0 else 'Bottom'}", tank, (0, y, 0), (0.10, 0.06, 0.10), M["aqua"])
    cylinder("TankBand", tank, (0, -0.025, 0), 0.104, 0.104, 0.048, M["navy"])
    block("AirValve", tank, (0, 0.22, 0), (0.06, 0.06, 0.06), M["navy"], 0.01)
    tube("AirHose", tank, [(0.01, 0.20, -0.01), (0.18, 0.28, 0), (0.30, 0.24, 0.25), (0.28, 0.22, 0.49)], 0.014, M["navy"])

    # Yellow fins on her feet
    for side, leg in zip((-1, 1), parts["legs"]):
        label = "Left" if side < 0 else "Right"
        fin = gear("DiveFins" + label, leg, (side * 0.025, -0.15, 0.26))
        block("FinShoe" + label, fin, (0, 0, 0), (0.18, 0.08, 0.17), M["yellow"], 0.022)
        # the blade: a flat paddle reaching forward, thin, with rounded edges
        bm = bmesh.new()
        shape = [(-0.075, 0.0), (-0.13, 0.30)] + [((1 - t) ** 2 * -0.13 + 2 * (1 - t) * t * 0 + t * t * 0.13, (1 - t) ** 2 * 0.30 + 2 * (1 - t) * t * 0.33 + t * t * 0.30) for t in [i / 10 for i in range(1, 10)]] + [(0.13, 0.30), (0.075, 0.0)]
        top = [bm.verts.new((x, -y, 0)) for x, y in shape]
        face = bm.faces.new(top)
        extruded = bmesh.ops.extrude_face_region(bm, geom=[face])
        moved = [g for g in extruded["geom"] if isinstance(g, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, verts=moved, vec=(0, 0, -0.018))
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.5], offset=0.006, segments=2, profile=0.5, affect="EDGES")
        mesh_object("FinBlade" + label, bm, M["yellow"], fin, (0, -0.015, 0.04), crease=35)
    return parts


# ---------- animation (each clip becomes an NLA track, so the website gets one clip per name) ----------
def key(obj, path, frame, value):
    setattr(obj, path, value)
    obj.keyframe_insert(path, frame=frame)


def store_clip(objects, name):
    for obj in objects:
        anim = obj.animation_data
        if not anim or not anim.action:
            continue
        action = anim.action
        action.name = f"{name}_{obj.name}"
        track = anim.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, int(action.frame_range[0]), action)
        strip.name = name
        anim.action = None


def reset(parts):
    for obj in [parts["body"], *parts["eyes"], *parts["legs"], *parts["arms"]]:
        obj.rotation_euler = (0, 0, 0)
        obj.scale = (1, 1, 1)
    parts["body"].location = P(0, 0.12, 0)


def animate(parts):
    body, eyes, legs, arms = parts["body"], parts["eyes"], parts["legs"], parts["arms"]
    # Idle (4 s): she breathes in twice and blinks once
    for t, up in [(0, 1), (1, 1.025), (2, 1), (3, 1.025), (4, 1)]:
        key(body, "scale", t * FPS, S(1, up, 1))
    for eye in eyes:
        for t, squash in [(0, 1), (2.8, 1), (2.93, 0.08), (3.06, 1), (4, 1)]:
            key(eye, "scale", t * FPS, S(1, squash, 1))
    store_clip([body, *eyes], "Idle")
    reset(parts)
    # Leap (0.8 s): crouch, kick, stretch out in the air, tuck and land
    times = [0, 0.13, 0.27, 0.46, 0.64, 0.8]
    scales = [(1, 1, 1), (1.08, 0.8, 1.02), (0.94, 1.12, 1), (0.96, 1.04, 1), (1.08, 0.84, 1), (1, 1, 1)]
    heights = [0.12, 0.08, 0.15, 0.15, 0.08, 0.12]
    for t, s, h in zip(times, scales, heights):
        key(body, "scale", t * FPS, S(*s))
        key(body, "location", t * FPS, P(0, h, 0))
    for leg in legs:
        for t, a in zip(times, [0, -0.2, -1.1, -0.8, 0.1, 0]):
            key(leg, "rotation_euler", t * FPS, (a, 0, 0))
    for arm in arms:
        for t, a in zip(times, [0, 0.1, -0.65, -0.4, 0.1, 0]):
            key(arm, "rotation_euler", t * FPS, (a, 0, 0))
    store_clip([body, *legs, *arms], "Leap")
    reset(parts)


# ---------- preview pictures and export ----------
def preview(parts):
    scene = bpy.context.scene
    engines = [item.identifier for item in scene.render.bl_rna.properties["engine"].enum_items]
    scene.render.engine = next(e for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES") if e in engines)
    scene.render.resolution_x, scene.render.resolution_y = 560, 520
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.42, 0.66, 0.74, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.1
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(50), math.radians(-15), math.radians(25))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.lens = 60
    scene.collection.objects.link(cam)
    scene.camera = cam
    gear_groups = [o for o in bpy.data.objects if o.get("divingGear")]
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    for with_gear in (False, True):
        for o in gear_groups:
            for part in [o, *o.children_recursive]:
                part.hide_render = not with_gear
        for name, position in [("front", (0.2, -4.2, 1.3)), ("angle", (2.6, -3.3, 1.5))]:
            target = Vector((0, 0, 0.55))
            cam.location = position
            cam.rotation_euler = (target - Vector(position)).to_track_quat("-Z", "Y").to_euler()
            scene.render.filepath = os.path.join(PREVIEW_DIR, f"pond-cassie-{'gear' if with_gear else 'plain'}-{name}.png")
            bpy.ops.render.render(write_still=True)
    for o in gear_groups:
        for part in [o, *o.children_recursive]:
            part.hide_render = False
    for obj in (sun, cam):
        bpy.data.objects.remove(obj)


def export():
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(GLB_PATH),
        export_format="GLB",
        export_apply=True,
        export_extras=True,                  # divingGear = True reaches the website as userData.divingGear
        export_animations=True,
        export_animation_mode="NLA_TRACKS",  # one clip per track name: "Idle" and "Leap"
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
    )


if __name__ == "__main__":
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    bpy.context.scene.render.fps = FPS
    parts = add_gear(build())
    animate(parts)
    if "--preview" in sys.argv:
        preview(parts)
    export()
    print("POND_CASSIE_DONE", os.path.abspath(GLB_PATH), os.path.getsize(GLB_PATH))
