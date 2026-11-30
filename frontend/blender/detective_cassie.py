"""Cassie the detective, built in Blender: the smooth pond Cassie (pond_cassie.py) in a deerstalker hat and a little
brown cape, holding a magnifying glass. She finds the best moments in your videos, so she's in the AI Studio chat's
header (features/studio/ChatPanel.jsx, components/Mascot.jsx "detective").

Run it (no Blender window needed):
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python frontend/blender/detective_cassie.py -- --preview

It makes:
    frontend/blender/detective_cassie.blend          - open in Blender to look at or edit
    frontend/public/models/cassie_detective.glb      - the file the website loads
    frontend/blender/previews/detective-cassie-*.png - preview pictures (with --preview)

One animation, "Idle" (4 s loop): she breathes, blinks, and sweeps her magnifying glass across, looking for clues.
She faces -Y in Blender (toward you on the website); the floor is Z = 0.
"""
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pond_cassie as pc         # noqa: E402  (her body, materials and helpers)
import director_cassie as dc     # noqa: E402  (the empty() and preview() helpers)

BLEND_PATH = os.path.join(HERE, "detective_cassie.blend")
GLB_PATH = os.path.join(HERE, "..", "public", "models", "cassie_detective.glb")
FPS = pc.FPS

TWEED = pc.material("Tweed", "#a87a4a", 0.85)
TWEED_DARK = pc.material("TweedDark", "#7d5733", 0.85)
CAPE = pc.material("Cape", "#9b6b3d", 0.8)
BRASS = pc.material("Brass", "#d9a441", 0.35)
HANDLE = pc.material("Handle", "#5a3a22", 0.6)
LENS = pc.material("Lens", "#cdeff7", 0.05, alpha=0.45)


def add_hat(parts):
    """A deerstalker: a round tweed crown on the back of her head (behind her big eyes), a peak at the front and back,
    ear flaps tied up on top with a little bow, and a button on the very top."""
    head = parts["head"]
    hat = pc.group("Deerstalker", head, (0.02, 0.24, -0.15))
    hat.rotation_euler = (math.radians(-8), math.radians(-5), 0)
    pc.orb("HatCrown", hat, (0, 0.04, 0), (0.31, 0.15, 0.28), TWEED)
    pc.orb("HatBand", hat, (0, -0.03, 0), (0.32, 0.05, 0.29), TWEED_DARK)
    pc.orb("HatPeakBack", hat, (0, -0.04, -0.24), (0.17, 0.025, 0.12), TWEED)
    pc.orb("HatPeakFront", hat, (0, -0.02, 0.24), (0.15, 0.022, 0.1), TWEED)
    for side in (-1, 1):
        label = "Left" if side < 0 else "Right"
        flap = pc.orb(f"EarFlap{label}", hat, (side * 0.25, 0.1, 0), (0.06, 0.1, 0.11), TWEED)
        flap.rotation_euler = (0, math.radians(side * 25), 0)
    pc.orb("FlapBow", hat, (0, 0.2, 0), (0.05, 0.025, 0.035), TWEED_DARK)
    pc.orb("HatButton", hat, (0, 0.19, 0.04), (0.025, 0.02, 0.025), TWEED_DARK)


def add_cape(parts):
    """A short brown cape over her shoulders (the Sherlock look), done up at the front with a brass button."""
    body = parts["body"]
    pc.orb("Cape", body, (0, 0.33, -0.02), (0.33, 0.12, 0.27), CAPE)
    pc.orb("CapeCollar", body, (0, 0.4, 0.04), (0.22, 0.05, 0.18), TWEED_DARK)
    pc.orb("CapeButton", body, (0, 0.32, 0.25), (0.03, 0.03, 0.02), BRASS)


def add_magnifier(parts):
    """A magnifying glass in her right hand: a brass ring with a pale glass lens, on a dark wooden handle."""
    arm = parts["arms"][1]
    arm.rotation_euler = (-0.45, 0, 0.18)   # held up, out to the side
    glass = pc.group("MagnifyingGlass", arm, (0.06, -0.06, 0.2))
    glass.rotation_euler = (math.radians(-10), 0, math.radians(-25))
    pc.cylinder("Handle", glass, (0, 0.0, 0), 0.022, 0.026, 0.16, HANDLE, segments=14)
    ring = [(math.cos(a) * 0.1, 0.18 + math.sin(a) * 0.1, 0) for a in [i * math.tau / 24 for i in range(24)]]
    pc.tube("LensRing", glass, ring, 0.016, BRASS, cyclic=True)
    pc.orb("LensGlass", glass, (0, 0.18, 0), (0.092, 0.092, 0.012), LENS)
    pc.orb("LensShine", glass, (-0.03, 0.21, 0.014), (0.022, 0.012, 0.004), pc.M["glint"])
    parts["magnifier"] = glass
    return parts


def animate_idle(parts):
    """Breathe, blink, and sweep the magnifying glass slowly across and back, looking for clues."""
    body, eyes, arm = parts["body"], parts["eyes"], parts["arms"][1]
    for t, up in [(0, 1), (1, 1.025), (2, 1), (3, 1.025), (4, 1)]:
        pc.key(body, "scale", t * FPS, pc.S(1, up, 1))
    for eye in eyes:
        for t, squash in [(0, 1), (2.8, 1), (2.93, 0.08), (3.06, 1), (4, 1)]:
            pc.key(eye, "scale", t * FPS, pc.S(1, squash, 1))
    for t, sweep in [(0, 0.18), (1.4, -0.05), (2.2, -0.05), (3.4, 0.18), (4, 0.18)]:
        pc.key(arm, "rotation_euler", t * FPS, (-0.45, 0, sweep))
    pc.store_clip([body, *eyes, arm], "Idle")
    body.scale = (1, 1, 1)
    for eye in eyes:
        eye.scale = (1, 1, 1)
    arm.rotation_euler = (-0.45, 0, 0.18)


if __name__ == "__main__":
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    bpy.context.scene.render.fps = FPS
    root = dc.empty("DetectiveCassie")
    parts = pc.build()
    parts["root"].parent = root
    add_hat(parts)
    add_cape(parts)
    add_magnifier(parts)
    animate_idle(parts)
    if "--preview" in sys.argv:
        dc.POSE = "detective"   # preview pictures are named detective-cassie-*.png
        dc.preview(root)
        for name in ("front", "angle"):
            old = os.path.join(pc.PREVIEW_DIR, f"director-cassie-detective-{name}.png")
            if os.path.exists(old):
                os.replace(old, os.path.join(pc.PREVIEW_DIR, f"detective-cassie-{name}.png"))
    pc.BLEND_PATH, pc.GLB_PATH = BLEND_PATH, GLB_PATH
    pc.export()
    print("DETECTIVE_CASSIE_DONE", os.path.abspath(GLB_PATH), os.path.getsize(GLB_PATH))
