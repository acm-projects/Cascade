"""Cassie the data analyst, built in Blender: the smooth pond Cassie (pond_cassie.py), no clothes, in round glasses,
pointing a long pointer at the easel beside her, which shows a bar chart with a trend line going up. She reads the
trends, so she's on the Trend Analysis page (components/Mascot.jsx "analyst").

Run it (no Blender window needed):
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python frontend/blender/analyst_cassie.py -- --preview

It makes:
    frontend/blender/analyst_cassie.blend           - open in Blender to look at or edit
    frontend/public/models/cassie_analyst.glb       - the file the website loads
    frontend/blender/previews/analyst-cassie-*.png  - preview pictures (with --preview)

One animation, "Idle" (4 s loop): she breathes, blinks, and taps the top of the trend line with her pointer.
She faces -Y in Blender (toward you on the website); the floor is Z = 0.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pond_cassie as pc         # noqa: E402  (her body, materials and helpers)
import director_cassie as dc     # noqa: E402  (the empty() and preview() helpers)

BLEND_PATH = os.path.join(HERE, "analyst_cassie.blend")
GLB_PATH = os.path.join(HERE, "..", "public", "models", "cassie_analyst.glb")
FPS = pc.FPS

PAPER = pc.material("Paper", "#ffffff", 0.7)
INK = pc.material("Ink", "#3b4a59", 0.6)
BAR_A = pc.material("BarBlue", "#3d9be0", 0.5)
BAR_B = pc.material("BarGreen", "#5cc236", 0.5)
BAR_C = pc.material("BarOrange", "#ff9a3c", 0.5)
WOOD_EASEL = pc.material("EaselWood", "#c08a55", 0.7)
TREND = pc.material("TrendLine", "#e0483b", 0.5)
FRAME = pc.material("GlassesFrame", "#2b3f6b", 0.4)
POINTER = pc.material("PointerStick", "#8a5a32", 0.55)
POINTER_TIP = pc.material("PointerTip", "#e0483b", 0.45)

# where the pointer touches: just in front of the top dot of the trend line (Blender coordinates, see add_easel)
CHART_TOP = Vector((-0.6, 0.0, 0.9))


def snug_blush(parts):
    """Her blush ovals float a little off her cheeks (they sit flat, in front of a cheek that curves away). Press each
    one onto the head's surface and tilt it to lie along the cheek."""
    a, b, c = 0.46, 0.245, 0.29                     # RoundHead's radii (three.js x, y, z)
    for obj in parts["head"].children:
        if not obj.name.startswith("Blush"):
            continue
        x, y = (-0.325 if "Left" in obj.name else 0.325), -0.085
        z = c * math.sqrt(max(0.0, 1 - (x / a) ** 2 - (y / b) ** 2))        # the cheek's surface there
        normal = Vector((x / a ** 2, y / b ** 2, z / c ** 2)).normalized()     # three.js axes
        normal_b = Vector((normal.x, -normal.z, normal.y))                    # Blender axes
        obj.location = Vector(pc.P(x, y, z)) - normal_b * 0.006                       # sunk a touch so no gap shows
        obj.rotation_euler = normal_b.to_track_quat("-Y", "Z").to_euler()


def add_easel(root):
    """An easel to her left (your left as you look at her): three wooden legs, a ledge, and a white board showing a bar
    chart with a red trend line going up. Built in Blender's own coordinates (z up, -y toward you)."""
    easel = dc.empty("Easel", root, (-0.82, 0.08, 0))
    easel.rotation_euler = (0, 0, math.radians(18))      # turned a little toward her
    top = (0, 0.02, 1.08)
    for name, foot in [("LegLeft", (-0.3, -0.12, 0)), ("LegRight", (0.3, -0.12, 0)), ("LegBack", (0, 0.32, 0))]:
        dc.rod(name, easel, top, foot, 0.022, WOOD_EASEL)
    dc.box("Ledge", easel, (0, -0.1, 0.45), (0.64, 0.1, 0.035), WOOD_EASEL)
    dc.box("BoardFrame", easel, (0, -0.075, 0.74), (0.6, 0.03, 0.5), WOOD_EASEL)
    dc.box("BoardFace", easel, (0, -0.095, 0.745), (0.54, 0.012, 0.44), PAPER, 0.004)
    # the chart: three bars going up, and a red trend line with dots over them
    for i, (h, mat) in enumerate([(0.12, BAR_A), (0.2, BAR_B), (0.29, BAR_C)]):
        dc.box(f"ChartBar{i}", easel, (-0.15 + i * 0.15, -0.104, 0.57 + h / 2), (0.09, 0.008, h), mat, 0.003)
    dc.box("ChartAxis", easel, (0, -0.104, 0.565), (0.46, 0.008, 0.01), INK, 0.002)
    points = [(-0.2, 0.7), (-0.07, 0.76), (0.06, 0.8), (0.2, 0.92)]
    for i in range(len(points) - 1):
        (x0, z0), (x1, z1) = points[i], points[i + 1]
        dc.rod(f"TrendLine{i}", easel, (x0, -0.11, z0), (x1, -0.11, z1), 0.008, TREND)
    for i, (x, z) in enumerate(points):
        dc.box(f"TrendDot{i}", easel, (x, -0.112, z), (0.028, 0.01, 0.028), TREND, 0.008)


def add_glasses(parts):
    """Round navy glasses: a ring in front of each of her big eyes, a little bridge between them, and short arms going
    back into the sides of her eye bumps. On her head (not her eyes), so they don't squash when she blinks."""
    head = parts["head"]
    r, z = 0.172, 0.262                                # ring radius; how far in front of her head's centre they sit
    for side in (-1, 1):
        cx, cy = side * 0.205, 0.2
        ring = [(cx + r * math.cos(2 * math.pi * i / 32), cy + r * math.sin(2 * math.pi * i / 32), z) for i in range(32)]
        pc.tube("GlassesRim" + ("Left" if side < 0 else "Right"), head, ring, 0.014, FRAME, cyclic=True)
        pc.tube("GlassesArm" + ("Left" if side < 0 else "Right"), head,
                [(side * (0.205 + r), 0.2, z - 0.01), (side * 0.395, 0.19, 0.12), (side * 0.40, 0.18, 0.0)], 0.011, FRAME)
    pc.tube("GlassesBridge", head, [(-0.205 + r - 0.005, 0.215, z), (0, 0.235, z + 0.012), (0.205 - r + 0.005, 0.215, z)], 0.011, FRAME)


def add_pointer(parts, root):
    """Her left arm (the easel side) reaches out and up, holding a long wooden pointer with a red tip that rests on the
    top of the chart's trend line. Kept on her arm, so it moves when she taps."""
    arm = parts["arms"][0]
    arm.rotation_euler = (-0.25, 1.15, 0)
    bpy.context.view_layer.update()
    hand = next(c for c in arm.children if c.name.startswith("LittleHand"))
    grip = sum((hand.matrix_world @ Vector(c) for c in hand.bound_box), Vector()) / 8
    way = (CHART_TOP - grip).normalized()
    pointer = dc.empty("Pointer", root)
    dc.rod("PointerStick", pointer, grip - way * 0.07, CHART_TOP - way * 0.03, 0.012, POINTER)
    dc.rod("PointerTip", pointer, CHART_TOP - way * 0.035, CHART_TOP, 0.016, POINTER_TIP)
    bpy.context.view_layer.update()
    world = pointer.matrix_world.copy()
    pointer.parent = arm
    pointer.matrix_world = world
    parts["pointer_arm"] = arm


def animate_idle(parts):
    """Breathe, blink, and tap the chart twice with the pointer."""
    body, eyes, arm = parts["body"], parts["eyes"], parts["pointer_arm"]
    rest = tuple(arm.rotation_euler)
    for t, up in [(0, 1), (1, 1.025), (2, 1), (3, 1.025), (4, 1)]:
        pc.key(body, "scale", t * FPS, pc.S(1, up, 1))
    for eye in eyes:
        for t, squash in [(0, 1), (2.8, 1), (2.93, 0.08), (3.06, 1), (4, 1)]:
            pc.key(eye, "scale", t * FPS, pc.S(1, squash, 1))
    for t, lift in [(0, 0), (0.6, 0), (0.75, -0.06), (0.9, 0), (1.05, -0.06), (1.2, 0), (4, 0)]:
        pc.key(arm, "rotation_euler", t * FPS, (rest[0], rest[1] + lift, rest[2]))
    pc.store_clip([body, *eyes, arm], "Idle")
    body.scale = (1, 1, 1)
    for eye in eyes:
        eye.scale = (1, 1, 1)
    arm.rotation_euler = rest


if __name__ == "__main__":
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    bpy.context.scene.render.fps = FPS
    root = dc.empty("AnalystCassie")
    parts = pc.build()
    parts["root"].parent = root
    snug_blush(parts)
    add_glasses(parts)
    add_easel(root)
    add_pointer(parts, root)
    animate_idle(parts)
    if "--preview" in sys.argv:
        dc.POSE = "analyst"
        dc.preview(root)
        for name in ("front", "angle"):
            old = os.path.join(pc.PREVIEW_DIR, f"director-cassie-analyst-{name}.png")
            if os.path.exists(old):
                os.replace(old, os.path.join(pc.PREVIEW_DIR, f"analyst-cassie-{name}.png"))
    pc.BLEND_PATH, pc.GLB_PATH = BLEND_PATH, GLB_PATH
    pc.export()
    print("ANALYST_CASSIE_DONE", os.path.abspath(GLB_PATH), os.path.getsize(GLB_PATH))
