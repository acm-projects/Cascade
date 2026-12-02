"""The CASCADE title card, built in Blender: the word as little floating jungle islands. Each letter is a thick
grassy block (grass on top, a band of dirt, dark rock below) with a dark green rim like a sticker outline, and each
one sits a step lower than the one before, so a turquoise river runs along the letters and pours off each one in a
little waterfall into the next. Low-poly trees, palms, ferns, rocks and orange flowers grow on the grass.

Run it (no Blender window needed):
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python frontend/blender/title_card.py

It makes:
    frontend/blender/title_card.blend                 - open in Blender to look at or edit
    frontend/blender/previews/title-card-dark.png     - on a dark background (like the reference picture)
    frontend/blender/previews/title-card.png          - on a see-through background
It's a picture only: it isn't used in the app.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
# Variations (add after --):  --name NAME  --font trunks|jungle|matcha  --tiles  --river low|mid  --step 0.1
#                            --view steep|front  --plants 1.0  --seed 7
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default


FONTS = {"trunks": "TheLastTrunks.ttf", "jungle": "JungleAdventurer.ttf", "matcha": "MatchaStyle.otf"}
FONT = os.path.join(HERE, "..", "src", "assets", "fonts", FONTS[arg("--font", "trunks")])
NAME = arg("--name", "")
TILES = "--tiles" in ARGS                       # the grass as a checker of little square tiles, like the reference
VIEW = arg("--view", "steep")
PLANTS = float(arg("--plants", "1.0"))
PREVIEW_DIR = os.path.join(HERE, "previews")
BLEND_PATH = os.path.join(HERE, f"title_card{'_' + NAME if NAME else ''}.blend")

WORD = "CASCADE"
DEPTH = 0.62       # how thick each letter block is
STEP = float(arg("--step", "0.1"))   # each letter sits this much lower than the one before
DIRT = 0.2         # the dirt band under the grass
TILE = 0.2         # the size of a grass tile (with --tiles)
# the river runs across each letter between these heights (as a share of the letter's height)
RIVER = {"low": (0.06, 0.27), "mid": (0.38, 0.58)}[arg("--river", "low")]
rng = random.Random(int(arg("--seed", "7")))


# ---------- materials ----------
def srgb(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def material(name, hex_color, roughness=0.75, glow=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    rgb = [srgb(int(hex_color[i:i + 2], 16) / 255) for i in (1, 3, 5)]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    if glow:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1)
        bsdf.inputs["Emission Strength"].default_value = glow
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED" if hasattr(mat, "surface_render_method") else mat.blend_method
    return mat


M = {
    "grass": material("Grass", "#8ed63a", 0.8),
    "grassDark": material("GrassDark", "#6cbf2c", 0.8),
    "rim": material("Rim", "#1f4a19", 0.9),
    "dirt": material("Dirt", "#8a5a2e", 0.9),
    "rock": material("Rock", "#3a2f26", 0.95),
    "water": material("Water", "#3fd0e6", 0.12, glow=0.25),
    "waterLight": material("WaterLight", "#9ff0fa", 0.1, glow=0.35),
    "foam": material("Foam", "#ffffff", 0.5, glow=0.15),
    "trunk": material("Trunk", "#6b4423", 0.85),
    "leaf": material("Leaf", "#6fcf33", 0.8),
    "leafDark": material("LeafDark", "#4fa82a", 0.8),
    "palm": material("Palm", "#5cc236", 0.8),
    "stone": material("Stone", "#9a948a", 0.85),
    "flower": material("Flower", "#ff7a1a", 0.6),
    "flowerMid": material("FlowerMid", "#ffd23a", 0.6),
}


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_from(name, bm, mats):
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    for m in mats:
        data.materials.append(m)
    return link(bpy.data.objects.new(name, data))


# ---------- the letters ----------
_font = None


def text_mesh(body, offset=0.0, extrude=0.0):
    """Some text in the title font as a mesh (lying flat, letters reading along +x)."""
    global _font
    _font = _font or bpy.data.fonts.load(FONT)
    curve = bpy.data.curves.new("Text", "FONT")
    curve.body = body
    curve.font = _font
    curve.size = 2.0
    curve.space_character = 0.95
    curve.offset = offset
    curve.extrude = extrude
    curve.resolution_u = 6
    curve.fill_mode = "BOTH"
    text = link(bpy.data.objects.new("Text", curve))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    data = bpy.data.meshes.new_from_object(text.evaluated_get(depsgraph))
    bpy.data.objects.remove(text)
    bpy.data.curves.remove(curve)
    bm = bmesh.new()
    bm.from_mesh(data)
    bpy.data.meshes.remove(data)
    return bm


def letter_parts(offset, extrude):
    """One mesh per letter, each moved to where it sits in the whole word (made one letter at a time, since the
    font's letters come out as many separate pieces)."""
    parts = []
    for i, char in enumerate(WORD):
        prefix = text_mesh(WORD[:i + 1])
        right = max(v.co.x for v in prefix.verts)
        prefix.free()
        bm = text_mesh(char, offset, extrude)
        alone = text_mesh(char)
        shift = right - max(v.co.x for v in alone.verts)
        alone.free()
        bmesh.ops.translate(bm, verts=bm.verts, vec=(shift, 0, 0))
        parts.append(bm)
    return parts


def build_letters():
    blocks = letter_parts(0.0, DEPTH / 2)
    rims = letter_parts(0.055, 0.05)   # a thin, slightly wider copy: the dark green border round each letter's top
    assert len(blocks) == len(WORD) and len(rims) == len(WORD), (len(blocks), len(rims))
    letters = []
    for i, (bm, rim) in enumerate(zip(blocks, rims)):
        drop = -i * STEP
        top = DEPTH + drop
        # the letter block: stand it on its base, split the sides at the dirt line, colour by which way faces point
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, DEPTH / 2 + drop))
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, top - DIRT), plane_no=(0, 0, 1))
        if TILES:   # cut the top into little squares
            lo_x = min(v.co.x for v in bm.verts)
            hi_x = max(v.co.x for v in bm.verts)
            lo_y = min(v.co.y for v in bm.verts)
            hi_y = max(v.co.y for v in bm.verts)
            for k in range(int(lo_x / TILE) - 1, int(hi_x / TILE) + 2):
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(k * TILE, 0, 0), plane_no=(1, 0, 0))
            for k in range(int(lo_y / TILE) - 1, int(hi_y / TILE) + 2):
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, k * TILE, 0), plane_no=(0, 1, 0))
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            n = f.normal
            if n.z > 0.7:
                c = f.calc_center_median()
                checker = (math.floor(c.x / TILE) + math.floor(c.y / TILE)) % 2 if TILES else 0
                f.material_index = 3 if checker else 0              # grass on top (two greens when tiled)
            elif f.calc_center_median().z > top - DIRT - 0.001:
                f.material_index = 1                                  # dirt band
            else:
                f.material_index = 2                                  # dark rock
        obj = mesh_from(f"Letter{i}_{WORD[i]}", bm, [M["grass"], M["dirt"], M["rock"], M["grassDark"]])
        # the dark green rim, a little wider and set just below the grass
        bmesh.ops.translate(rim, verts=rim.verts, vec=(0, 0, top - 0.075))
        mesh_from(f"Rim{i}_{WORD[i]}", rim, [M["rim"]])
        letters.append({"obj": obj, "top": top})
    bpy.context.view_layer.update()
    return letters


# ---------- the river and waterfalls ----------
def build_river(letters):
    """Water across each letter's grass (where the letter is, between the RIVER heights), falling off its right end."""
    for i, letter in enumerate(letters):
        obj = letter["obj"]
        lo = Vector(obj.bound_box[0])
        hi = Vector(obj.bound_box[6])
        height = hi.y - lo.y
        y0, y1 = lo.y + height * RIVER[0], lo.y + height * RIVER[1]
        # a thin slab across the letter, cut to the letter's shape
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co.x = lo.x - 0.2 if v.co.x < 0 else hi.x + 0.2
            v.co.y = y0 if v.co.y < 0 else y1
            v.co.z = letter["top"] + (0.035 if v.co.z > 0 else -0.05)
        water = mesh_from(f"River{i}", bm, [M["water"]])
        cut = water.modifiers.new("ToLetter", "BOOLEAN")
        cut.operation = "INTERSECT"
        cut.object = obj
        cut.solver = "EXACT"
        bpy.context.view_layer.objects.active = water
        depsgraph = bpy.context.evaluated_depsgraph_get()
        data = bpy.data.meshes.new_from_object(water.evaluated_get(depsgraph))
        water.modifiers.clear()
        old = water.data
        water.data = data
        bpy.data.meshes.remove(old)
        if not data.vertices:
            continue
        xs = [v.co.x for v in data.vertices]
        # a few pale ripple streaks on the water
        for _ in range(3):
            x = rng.uniform(min(xs) + 0.1, max(xs) - 0.1)
            streak = bmesh.new()
            bmesh.ops.create_cube(streak, size=1)
            for v in streak.verts:
                v.co.x = x + v.co.x * 0.22
                v.co.y = (y0 + y1) / 2 + rng.uniform(-0.05, 0.05) + v.co.y * 0.025
                v.co.z = letter["top"] + 0.04 + v.co.z * 0.005
            mesh_from(f"Ripple{i}", streak, [M["waterLight"]])
        if i == len(letters) - 1:
            continue
        # the waterfall: off this letter's right end, down to the next letter (or the ground below it)
        edge = max(xs)
        bottom = letters[i + 1]["top"] - 0.02
        fall = bmesh.new()
        bmesh.ops.create_cube(fall, size=1)
        for v in fall.verts:
            v.co.x = edge + (0.0 if v.co.x < 0 else 0.07)
            v.co.y = y0 + 0.02 if v.co.y < 0 else y1 - 0.02
            v.co.z = letter["top"] + 0.035 if v.co.z > 0 else bottom
        mesh_from(f"Waterfall{i}", fall, [M["waterLight"]])
        for k in range(5):
            puff = bmesh.new()
            bmesh.ops.create_icosphere(puff, subdivisions=1, radius=0.035 + rng.random() * 0.03)
            bmesh.ops.translate(puff, verts=puff.verts, vec=(edge + 0.06 + rng.uniform(0, 0.12), rng.uniform(y0, y1), bottom + 0.02))
            mesh_from(f"Foam{i}_{k}", puff, [M["foam"]])


# ---------- plants and rocks ----------
def ico(name, radius, at, mat, squash=1.0, subdivisions=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    for v in bm.verts:
        v.co.z *= squash
    bmesh.ops.translate(bm, verts=bm.verts, vec=at)
    obj = mesh_from(name, bm, [mat])
    return obj


def cone(name, r1, r2, h, at, mat, tilt=(0, 0, 0), segments=6):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=r1, radius2=r2, depth=h)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, h / 2))
    obj = mesh_from(name, bm, [mat])
    obj.location = at
    obj.rotation_euler = tilt
    return obj


def tree(at, size=1.0):
    cone("Trunk", 0.06 * size, 0.045 * size, 0.42 * size, at, M["trunk"])
    for k, (dx, dy, dz, r) in enumerate([(0, 0, 0.55, 0.26), (-0.17, 0.05, 0.45, 0.18), (0.17, -0.04, 0.47, 0.19)]):
        ico(f"Crown{k}", r * size, (at[0] + dx * size, at[1] + dy * size, at[2] + dz * size), M["leaf"] if k == 0 else M["leafDark"])


def palm(at, size=1.0):
    trunk = cone("PalmTrunk", 0.035 * size, 0.025 * size, 0.45 * size, at, M["trunk"], tilt=(0.12, -0.1, 0))
    top = Vector(at) + Vector((0.02, -0.05, 0.44 * size))
    for k in range(6):
        a = k * math.tau / 6
        frond = cone(f"Frond{k}", 0.05 * size, 0.0, 0.32 * size, top, M["palm"], tilt=(math.radians(110), 0, a), segments=4)
        frond.scale = (1.0, 0.35, 1.0)
    return trunk


def fern(at, size=1.0):
    for k in range(5):
        a = k * math.tau / 5
        leaf = cone(f"Fern{k}", 0.04 * size, 0.0, 0.2 * size, at, M["leafDark"] if k % 2 else M["palm"], tilt=(math.radians(55), 0, a), segments=4)
        leaf.scale = (1.0, 0.4, 1.0)


def flower(at):
    for k in range(4):
        a = k * math.tau / 4
        ico("Petal", 0.03, (at[0] + math.cos(a) * 0.03, at[1] + math.sin(a) * 0.03, at[2] + 0.02), M["flower"], 0.6, 0)
    ico("FlowerMiddle", 0.018, (at[0], at[1], at[2] + 0.035), M["flowerMid"], 1.0, 0)


def decorate(letters):
    """Scatter plants on each letter's grass, away from the river."""
    for i, letter in enumerate(letters):
        obj = letter["obj"]
        depsgraph = bpy.context.evaluated_depsgraph_get()
        tree_bvh = BVHTree.FromObject(obj, depsgraph)
        lo, hi = Vector(obj.bound_box[0]), Vector(obj.bound_box[6])
        height = hi.y - lo.y
        river = (lo.y + height * (RIVER[0] - 0.05), lo.y + height * (RIVER[1] + 0.05))

        def spot(min_y=None):
            for _ in range(60):
                x = rng.uniform(lo.x + 0.08, hi.x - 0.08)
                y = rng.uniform(min_y if min_y else lo.y + 0.05, hi.y - 0.05)
                if river[0] < y < river[1]:
                    continue
                hit, normal, _, _ = tree_bvh.ray_cast(Vector((x, y, 10)), Vector((0, 0, -1)))
                if hit and normal.z > 0.7 and abs(hit.z - letter["top"]) < 0.01:
                    return (hit.x, hit.y, hit.z)
            return None

        # a big tree on the first C and on the D, palms here and there, ferns, rocks and flowers everywhere
        if i in (0, 5):
            at = spot(lo.y + height * 0.55)
            if at:
                tree(at, 0.8)
        if i in (1, 4, 6):
            at = spot(lo.y + height * 0.5)
            if at:
                palm(at, 0.75)
        for _ in range(round(2 * PLANTS)):
            at = spot()
            if at:
                fern(at, rng.uniform(0.8, 1.2))
        at = spot()
        if at:
            ico("Rock", rng.uniform(0.07, 0.11), (at[0], at[1], at[2] + 0.03), M["stone"], 0.7, 0)
        for _ in range(round(2 * PLANTS)):
            at = spot()
            if at:
                flower(at)
        if PLANTS > 1.4 and i not in (0, 5):   # a jungle: a small tree on more letters
            at = spot(lo.y + height * 0.55)
            if at:
                tree(at, 0.6)


# ---------- camera, light, render ----------
def stage_and_render():
    scene = bpy.context.scene
    engines = [item.identifier for item in scene.render.bl_rna.properties["engine"].enum_items]
    scene.render.engine = next(e for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES") if e in engines)
    scene.render.resolution_x, scene.render.resolution_y = 1800, 640
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.75, 0.85, 0.95, 1)
    bg.inputs["Strength"].default_value = 0.9
    sun = link(bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN")))
    sun.data.energy = 3.2
    sun.data.angle = math.radians(8)
    sun.rotation_euler = (math.radians(40), math.radians(12), math.radians(-30))
    # frame the whole word from the front, looking down a little
    points = [o.matrix_world @ Vector(c) for o in scene.objects if o.type == "MESH" for c in o.bound_box]
    lo = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    hi = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    middle = (lo + hi) / 2
    cam = link(bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")))
    cam.data.type = "ORTHO"
    # steep: looking down, so the letters read clearly; front: more from the front, showing off the cliffs and falls
    direction = Vector((0, -0.6, 1.0) if VIEW == "steep" else (0, -1.0, 0.8)).normalized()
    cam.location = middle + direction * 30
    cam.rotation_euler = (middle - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    right = cam.matrix_world.to_3x3() @ Vector((1, 0, 0))
    up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
    span_x = max(p.dot(right) for p in points) - min(p.dot(right) for p in points)
    span_y = max(p.dot(up) for p in points) - min(p.dot(up) for p in points)
    aspect = scene.render.resolution_x / scene.render.resolution_y
    cam.data.ortho_scale = max(span_x, span_y * aspect) * 1.06   # the whole word fits, with a little room
    scene.camera = cam
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    # see-through background
    scene.render.film_transparent = True
    suffix = f"-{NAME}" if NAME else ""
    scene.render.filepath = os.path.join(PREVIEW_DIR, f"title-card{suffix}.png")
    bpy.ops.render.render(write_still=True)
    # dark background, like the reference
    scene.render.film_transparent = False
    bg.inputs["Color"].default_value = (srgb(0x1b / 255), srgb(0x1b / 255), srgb(0x1d / 255), 1)
    world_light = world.node_tree.nodes.new("ShaderNodeBackground")   # keep the lighting bright while the backdrop is dark
    mix = world.node_tree.nodes.new("ShaderNodeMixShader")
    path = world.node_tree.nodes.new("ShaderNodeLightPath")
    world_light.inputs["Color"].default_value = (0.75, 0.85, 0.95, 1)
    world_light.inputs["Strength"].default_value = 0.9
    links = world.node_tree.links
    output = world.node_tree.nodes["World Output"]
    links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(world_light.outputs[0], mix.inputs[1])
    links.new(bg.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], output.inputs["Surface"])
    scene.render.filepath = os.path.join(PREVIEW_DIR, f"title-card{suffix}-dark.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    letters = build_letters()
    build_river(letters)
    decorate(letters)
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            for poly in obj.data.polygons:
                poly.use_smooth = False   # crisp low-poly faces, like the island
    stage_and_render()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print("TITLE_CARD_DONE")
