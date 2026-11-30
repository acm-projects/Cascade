"""Cassie the director, built in Blender: the smooth pond Cassie (pond_cassie.py) with a director's beret, a
clapperboard in her hand, and a director's chair. Two versions:
    sit   - Cassie sitting in the chair (used in the Editor's chat header, see components/Mascot.jsx "director")
    stand - Cassie standing next to the chair

Run it (no Blender window needed), once per version:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python frontend/blender/director_cassie.py -- --pose sit --preview
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python frontend/blender/director_cassie.py -- --pose stand --preview

It makes:
    frontend/blender/director_cassie_<pose>.blend           - open in Blender to look at or edit
    frontend/public/models/cassie_director_<pose>.glb       - the file the website loads
    frontend/blender/previews/director-cassie-<pose>-*.png  - preview pictures (with --preview)

One animation, "Idle" (4 s loop): she breathes, blinks, and snaps the clapperboard shut once.
She faces -Y in Blender (toward you on the website); the floor is Z = 0.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pond_cassie as pc   # noqa: E402  (her body, materials and helpers)

POSE = sys.argv[sys.argv.index("--pose") + 1] if "--pose" in sys.argv else "sit"
BLEND_PATH = os.path.join(HERE, f"director_cassie_{POSE}.blend")
GLB_PATH = os.path.join(HERE, "..", "public", "models", f"cassie_director_{POSE}.glb")
FPS = pc.FPS

WOOD = pc.material("ChairWood", "#c98d52", 0.55)
WOOD_DARK = pc.material("ChairWoodDark", "#a8703c", 0.6)
CANVAS = pc.material("ChairCanvas", "#d24a3c", 0.8)
BERET = pc.material("Beret", "#8e2433", 0.85)   # deep red, so it reads against her green
SLATE = pc.material("Slate", "#22262b", 0.5)
CHALK = pc.material("Chalk", "#f4f4f0", 0.55)


# ---------- Blender-space helpers for the chair (z up, -y toward you) ----------
def box(name, parent, location, dims, mat, bevel=0.012):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= dims[0]
        v.co.y *= dims[1]
        v.co.z *= dims[2]
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(dims) * 0.45), segments=3, profile=0.5, affect="EDGES")
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    for poly in data.polygons:
        poly.use_smooth = True
    if hasattr(data, "set_sharp_from_angle"):
        data.set_sharp_from_angle(angle=math.radians(35))
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = location
    return obj


def rod(name, parent, a, b, radius, mat):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=radius, radius2=radius, depth=(b - a).length)
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    for poly in data.polygons:
        poly.use_smooth = True
    if hasattr(data, "set_sharp_from_angle"):
        data.set_sharp_from_angle(angle=math.radians(35))
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = (a + b) / 2
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference((b - a).normalized())
    return obj


def empty(name, parent=None, location=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = location
    return obj


# ---------- the director's chair ----------
SEAT = 0.56     # seat height
HALF_W = 0.45   # half its width (to the side rails)
HALF_D = 0.25   # half its depth


def build_chair(parent):
    chair = empty("DirectorsChair", parent)
    for x in (-HALF_W, HALF_W):
        side = "Left" if x < 0 else "Right"
        # four straight legs; the back ones carry on up to hold the backrest, the front ones hold the armrests
        rod(f"FrontLeg{side}", chair, (x, -HALF_D, 0), (x, -HALF_D, SEAT + 0.24), 0.026, WOOD)
        rod(f"BackLeg{side}", chair, (x, HALF_D, 0), (x, HALF_D, SEAT + 0.62), 0.026, WOOD)
        box(f"Armrest{side}", chair, (x, -0.01, SEAT + 0.25), (0.075, 0.6, 0.035), WOOD)
        box(f"SeatRail{side}", chair, (x, 0, SEAT - 0.03), (0.05, 2 * HALF_D + 0.04, 0.05), WOOD_DARK)
        box(f"Runner{side}", chair, (x, 0, 0.02), (0.05, 2 * HALF_D + 0.06, 0.04), WOOD_DARK)
        pc_cap = bpy.data.meshes.new(f"PostCap{side}")
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.034)
        bm.to_mesh(pc_cap)
        bm.free()
        for poly in pc_cap.polygons:
            poly.use_smooth = True
        pc_cap.materials.append(WOOD)
        cap = bpy.data.objects.new(f"PostCap{side}", pc_cap)
        bpy.context.scene.collection.objects.link(cap)
        cap.parent = chair
        cap.location = (x, HALF_D, SEAT + 0.63)
    # the folding X under the seat, front and back
    for y in (-HALF_D, HALF_D):
        label = "Front" if y < 0 else "Back"
        rod(f"Cross{label}A", chair, (-HALF_W, y, 0.05), (HALF_W, y, SEAT - 0.05), 0.02, WOOD_DARK)
        rod(f"Cross{label}B", chair, (HALF_W, y, 0.05), (-HALF_W, y, SEAT - 0.05), 0.02, WOOD_DARK)
    # red canvas seat and backrest
    box("SeatCanvas", chair, (0, 0, SEAT), (2 * HALF_W - 0.05, 2 * HALF_D, 0.03), CANVAS, 0.01)
    box("BackCanvas", chair, (0, HALF_D, SEAT + 0.44), (2 * HALF_W - 0.04, 0.025, 0.24), CANVAS, 0.01)
    return chair


# ---------- her director's things ----------
def add_beret(parts):
    """A soft beret tilted on the back of her head, between and behind her big eyes, with a little stalk on top."""
    head = parts["head"]
    # sits snugly on her crown, behind her big eyes (the band touches her head), slouched a little back and to one side
    beret = pc.group("Beret", head, (0.03, 0.255, -0.16))
    beret.rotation_euler = (math.radians(-10), math.radians(-7), 0)
    pc.orb("BeretBand", beret, (0, -0.01, 0), (0.27, 0.045, 0.25), BERET)       # the snug ring around her head
    pc.orb("BeretTop", beret, (0.04, 0.04, -0.01), (0.37, 0.075, 0.33), BERET)  # the soft, floppy top, pushed to one side
    pc.cylinder("BeretStalk", beret, (0.05, 0.115, -0.01), 0.013, 0.019, 0.045, BERET, segments=12)


def add_clapper(parts):
    """A clapperboard in her right hand: black slate with chalk lines, a striped clapstick that opens and snaps shut."""
    arm = parts["arms"][1]
    arm.rotation_euler = (-0.32, 0, 0.12)   # held up a little, in front of her chest
    clapper = pc.group("Clapperboard", arm, (0.06, -0.05, 0.26))
    clapper.rotation_euler = (math.radians(8), 0, math.radians(-10))
    clapper.scale = (1.35, 1.35, 1.35)
    pc.block("Slate", clapper, (0, 0, 0), (0.27, 0.19, 0.022), SLATE, 0.012)
    for i, y in enumerate((0.02, -0.025, -0.07)):
        pc.block(f"ChalkLine{i}", clapper, (-0.02 + (0.03 if i == 2 else 0), y, 0.0125), (0.18 - (0.06 if i == 2 else 0), 0.01, 0.004), CHALK, 0.003)
    pc.block("SlateTopBar", clapper, (0, 0.075, 0.0), (0.27, 0.035, 0.026), SLATE, 0.008)
    for i in range(4):
        pc.block(f"TopStripe{i}", clapper, (-0.1 + i * 0.065, 0.075, 0.014), (0.028, 0.03, 0.004), CHALK, 0.002)
    hinge = pc.group("ClapStick", clapper, (-0.135, 0.095, 0))   # turns on the hinge at the top left
    pc.block("Stick", hinge, (0.135, 0.022, 0), (0.27, 0.04, 0.024), SLATE, 0.008)
    for i in range(4):
        pc.block(f"StickStripe{i}", hinge, (0.035 + i * 0.065, 0.022, 0.013), (0.028, 0.034, 0.004), CHALK, 0.002)
    parts["clap_stick"] = hinge
    return parts


# ---------- animation: breathe, blink, clap ----------
OPEN = -0.24   # the clapstick open (Blender rotation about Y)


def animate_idle(parts):
    body, eyes, stick = parts["body"], parts["eyes"], parts["clap_stick"]
    for t, up in [(0, 1), (1, 1.025), (2, 1), (3, 1.025), (4, 1)]:
        pc.key(body, "scale", t * FPS, pc.S(1, up, 1))
    for eye in eyes:
        for t, squash in [(0, 1), (2.8, 1), (2.93, 0.08), (3.06, 1), (4, 1)]:
            pc.key(eye, "scale", t * FPS, pc.S(1, squash, 1))
    for t, angle in [(0, OPEN), (1.7, OPEN), (1.86, 0), (2.25, 0), (2.7, OPEN), (4, OPEN)]:
        pc.key(stick, "rotation_euler", t * FPS, (0, angle, 0))
    pc.store_clip([body, *eyes, stick], "Idle")
    body.scale = (1, 1, 1)
    for eye in eyes:
        eye.scale = (1, 1, 1)
    stick.rotation_euler = (0, OPEN, 0)


# ---------- preview pictures ----------
def preview(root):
    scene = bpy.context.scene
    engines = [item.identifier for item in scene.render.bl_rna.properties["engine"].enum_items]
    scene.render.engine = next(e for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES") if e in engines)
    scene.render.resolution_x, scene.render.resolution_y = 640, 600
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.62, 0.84, 0.9, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), math.radians(-15), math.radians(25))
    scene.collection.objects.link(sun)
    floor = bpy.data.objects.new("PreviewFloor", bpy.data.meshes.new("PreviewFloor"))
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=6)
    bm.to_mesh(floor.data)
    bm.free()
    floor.data.materials.append(pc.material("PreviewFloor", "#9fd9e6", 0.9))
    scene.collection.objects.link(floor)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.lens = 50
    scene.collection.objects.link(cam)
    scene.camera = cam
    bpy.context.view_layer.update()   # so everything's position is current (she was just moved onto the seat)
    points = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == "MESH" and o is not floor for c in o.bound_box]
    low = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    high = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    middle = (low + high) / 2
    # far enough back that everything fits (the 50 mm lens sees about 40 degrees across)
    reach = (high - low).length / (2 * math.tan(math.radians(17))) * 1.05
    os.makedirs(pc.PREVIEW_DIR, exist_ok=True)
    scene.frame_set(0)
    for name, direction in [("front", Vector((0.12, -1, 0.32))), ("angle", Vector((0.75, -0.9, 0.42)))]:
        cam.location = middle + direction.normalized() * reach
        cam.rotation_euler = (middle - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(pc.PREVIEW_DIR, f"director-cassie-{POSE}-{name}.png")
        bpy.ops.render.render(write_still=True)
    for obj in (sun, cam, floor):
        bpy.data.objects.remove(obj)


if __name__ == "__main__":
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    bpy.context.scene.render.fps = FPS
    root = empty("DirectorCassie")
    parts = pc.build()
    parts["root"].parent = root
    add_beret(parts)
    add_clapper(parts)
    chair = build_chair(root)
    if POSE == "sit":
        parts["root"].location = (0, -0.1, SEAT + 0.02)    # on the seat, a little forward of the backrest
    else:
        chair.location = (-0.95, 0.12, 0)                   # beside her, on her right as you look, turned toward you
        chair.rotation_euler = (0, 0, math.radians(28))
    animate_idle(parts)
    if "--preview" in sys.argv:
        preview(root)
    pc.BLEND_PATH, pc.GLB_PATH = BLEND_PATH, GLB_PATH
    pc.export()
    print("DIRECTOR_CASSIE_DONE", POSE, os.path.abspath(GLB_PATH), os.path.getsize(GLB_PATH))
