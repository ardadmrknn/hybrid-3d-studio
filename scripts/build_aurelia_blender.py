"""Build Aurelia from the verified Corvette mechanical and cockpit asset.

The source GLB supplies the articulated pivots, interior, wheels and underbody.
The exterior is rebuilt as an Aurelia Class-A loft with its own greenhouse,
fascia, doors and rear treatment while preserving the runtime pivot contract.
"""

import hashlib
import json
import math
import os

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
BUILD_DIR = os.environ.get("AURELIA_BUILD_DIR")
ART_DIR = os.path.abspath(BUILD_DIR) if BUILD_DIR else os.path.join(REPO_ROOT, "scratch", "aurelia-build")
MODEL_DIR = ART_DIR if BUILD_DIR else os.path.join(REPO_ROOT, "public", "models")
SOURCE_GLB = os.path.join(REPO_ROOT, "public", "models", "corvette-eray.glb")
GLB_OUT = os.path.join(MODEL_DIR, "aurelia-gt-r.glb")
BLEND_OUT = os.path.join(ART_DIR, "aurelia-gt-r.blend")
EVIDENCE_OUT = os.path.join(ART_DIR, "aurelia-build-evidence.json")

os.makedirs(ART_DIR, exist_ok=True)
os.makedirs(MODEL_DIR, exist_ok=True)


def bsdf_for(material):
    return next((node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED"), None)


def set_color(material, color):
    bsdf = bsdf_for(material)
    if bsdf is not None and bsdf.inputs.get("Base Color") is not None:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)


def set_value(material, name, value):
    bsdf = bsdf_for(material)
    if bsdf is not None and bsdf.inputs.get(name) is not None:
        bsdf.inputs[name].default_value = value


def rename_and_recolor_materials():
    exact_names = {
        "corvette-riptide-blue-metallic": "aurelia-deep-forest-green",
        "corvette-carbon-flash-black": "aurelia-forged-carbon",
        "corvette-tinted-glass": "aurelia-smoked-glass",
        "corvette-tension-blue-leather": "aurelia-seat-leather",
        "corvette-gt2-seat-insert": "aurelia-seat-leather",
        "corvette-interior-charcoal": "aurelia-cabin-graphite",
        "corvette-eray-forged-silver": "aurelia-machined-aluminum",
        "corvette-caliper-red": "aurelia-brake-copper",
        "corvette-michelin-rubber": "aurelia-performance-rubber",
        "corvette-led-drl": "aurelia-led-lamp",
        "corvette-taillight-ruby": "aurelia-tail-lamp",
    }
    for material in bpy.data.materials:
        old_name = material.name
        if old_name.startswith("corvette-gt2-seat-insert") or old_name.startswith("corvette-tension-blue-leather"):
            new_name = "aurelia-seat-leather"
        elif old_name.startswith("corvette-riptide-blue-metallic"):
            new_name = "aurelia-deep-forest-green"
        else:
            new_name = exact_names.get(old_name, old_name.replace("corvette-", "aurelia-"))
        material.name = new_name
        if new_name == "aurelia-deep-forest-green":
            set_color(material, (0.012, 0.145, 0.065))
            set_value(material, "Metallic", 0.62)
            set_value(material, "Roughness", 0.20)
        elif new_name == "aurelia-smoked-glass":
            set_color(material, (0.002, 0.008, 0.012))
            set_value(material, "Metallic", 0.0)
            set_value(material, "Roughness", 0.92)
            set_value(material, "Alpha", 1.0)
            set_value(material, "Transmission Weight", 0.0)
            set_value(material, "Specular IOR Level", 0.0)
            set_value(material, "Coat Weight", 0.0)
        elif new_name == "aurelia-cockpit-display-glass":
            set_color(material, (0.28, 0.10, 0.025))
            set_value(material, "Metallic", 0.10)
            set_value(material, "Roughness", 0.30)
        elif new_name == "aurelia-digital-cluster":
            set_color(material, (0.68, 0.25, 0.04))
            set_value(material, "Emission Color", (0.45, 0.12, 0.02, 1.0))
            set_value(material, "Emission Strength", 0.85)
            set_value(material, "Roughness", 0.28)
        elif new_name == "aurelia-seat-leather":
            set_color(material, (0.012, 0.015, 0.018))
            set_value(material, "Metallic", 0.02)
            set_value(material, "Roughness", 0.46)
    if bpy.data.materials.get("aurelia-green-shadow") is None:
        source = bpy.data.materials.get("aurelia-deep-forest-green")
        if source is not None:
            shadow = source.copy()
            shadow.name = "aurelia-green-shadow"
            set_color(shadow, (0.004, 0.040, 0.018))
            set_value(shadow, "Metallic", 0.42)
            set_value(shadow, "Roughness", 0.25)
    canonical_seat = bpy.data.materials.get("aurelia-seat-leather")
    if canonical_seat is not None:
        for material in list(bpy.data.materials):
            if material is canonical_seat or not material.name.startswith("aurelia-seat-leather."):
                continue
            for obj in bpy.data.objects:
                if obj.type != "MESH":
                    continue
                for index, slot in enumerate(obj.material_slots):
                    if slot.material is material:
                        obj.material_slots[index].material = canonical_seat
            bpy.data.materials.remove(material)


def rename_runtime_nodes():
    rename = {
        "corvette-root": "aurelia-root",
        "corvette-chassis": "aurelia-chassis",
        "corvette-door-l": "aurelia-door-l",
        "corvette-door-r": "aurelia-door-r",
        "corvette-hood": "aurelia-hood",
        "corvette-rear-hatch": "aurelia-hatch",
        "corvette-steer-fl": "aurelia-wheel-fl",
        "corvette-steer-fr": "aurelia-wheel-fr",
        "corvette-wheel-rl": "aurelia-wheel-rl",
        "corvette-wheel-rr": "aurelia-wheel-rr",
    }
    for old_name, new_name in rename.items():
        obj = bpy.data.objects.get(old_name)
        if obj is not None:
            obj.name = new_name


def remove_corvette_identity():
    remove_tokens = (
        "badge", "emblem", "nacelle", "rear-louver", "deck-slat", "deck-vent", "hatch-strut", "rear-deck-skin",
        "rear-deck-liner", "rear-script", "rear-diffuser", "diffuser-fin", "tl-red", "tl-clear", "tl-house", "rear-plate", "rear-plate-rim",
    )
    for obj in list(bpy.data.objects):
        lowered = obj.name.lower()
        if obj.type == "MESH" and lowered.endswith("-spokes"):
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type == "MESH" and any(token in lowered for token in remove_tokens):
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.name in {"Metin", "Text"}:
            bpy.data.objects.remove(obj, do_unlink=True)


def remove_corvette_exterior():
    """Clear Corvette-specific exterior panels before the Aurelia loft is added."""
    remove_tokens = (
        "body-shell", "cabin-bulkhead", "cabin-rear-glass", "a-pillars", "b-pillar", "roof-panel", "roof-headliner", "roof-side-seal",
        "windshield", "wiper", "hood-skin", "hood-liner", "hood-latch", "hood-strut",
        "frunk", "front-lower-cheek", "front-upper-brow", "front-splitter", "front-eblade",
        "front-strut", "grille", "hl-", "headlight", "door-skin", "door-glass",
        "door-aftcap", "door-silltop", "door-spear", "mirror-cap", "mirror-glass", "mirror-stalk",
        "rear-fascia", "rear-vent", "rear-subframe-closeout", "rear-spoiler-base", "rear-louver", "deck-vent", "hatch-strut",
        "rear-plate", "rocker", "rocker-wing", "tl-", "exhaust-bore", "exhaust-outer",
        "underbody-exhaust", "underbody-exhaust-shield", "underbody-lt2-sump",
        "underbody-dct-case", "underbody-dct-reinforcement",
        "nacelle", "scoop-", "steer-shroud", "wheelwell", "interior-mirror", "door-",
    )
    for obj in list(bpy.data.objects):
        if obj.type != "MESH":
            continue
        lowered = obj.name.lower()
        if any(token in lowered for token in remove_tokens):
            bpy.data.objects.remove(obj, do_unlink=True)


def add_local_mesh(name, vertices, faces, material, parent, bevel=0.0, smooth=False):
    mesh = bpy.data.meshes.new(f"{name}-mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = (0.0, 0.0, 0.0)
    if material is not None:
        mesh.materials.append(material)
    if smooth:
        for polygon in mesh.polygons:
            polygon.use_smooth = True
    if bevel > 0.0:
        modifier = obj.modifiers.new("edge-softening", "BEVEL")
        modifier.width = bevel
        modifier.segments = 3
    return obj


def add_aurelia_class_a_body(chassis):
    paint = bpy.data.materials.get("aurelia-deep-forest-green")
    carbon = bpy.data.materials.get("aurelia-forged-carbon")
    glass = bpy.data.materials.get("aurelia-smoked-glass")
    tail = bpy.data.materials.get("aurelia-tail-lamp")
    led = bpy.data.materials.get("aurelia-led-lamp")
    side_glass = glass.copy() if glass is not None else None
    if side_glass is not None:
        side_glass.name = "aurelia-side-window-glass"
        set_value(side_glass, "Alpha", 0.16)
        side_glass.surface_render_method = "DITHERED"
    sections = (
        (-2.44, 0.78, 0.34, 0.55, 0.63),
        (-2.24, 0.98, 0.29, 0.62, 0.74),
        (-1.96, 1.08, 0.25, 0.69, 0.81),
        (-1.30, 1.06, 0.24, 0.73, 0.87),
        (-0.62, 1.14, 0.23, 0.73, 0.89),
        (0.10, 1.18, 0.23, 0.71, 0.90),
        (0.78, 1.13, 0.24, 0.73, 0.88),
        (1.35, 1.14, 0.27, 0.76, 0.89),
        (1.82, 1.12, 0.31, 0.78, 0.92),
        (2.18, 1.02, 0.37, 0.74, 0.82),
        (2.42, 0.84, 0.44, 0.67, 0.72),
    )
    dense_sections = []
    for index, current in enumerate(sections):
        dense_sections.append(current)
        if index + 1 < len(sections):
            following = sections[index + 1]
            dense_sections.append(tuple((a + b) * 0.5 for a, b in zip(current, following)))
    sections = tuple(dense_sections)
    rings = []
    for y, width, bottom, shoulder, crown in sections:
        rings.append([
            (0.0, y, crown),
            (0.46 * width, y, crown - 0.012),
            (0.72 * width, y, shoulder + 0.025),
            (0.90 * width, y, shoulder + 0.015),
            (1.02 * width, y, shoulder - 0.040),
            (1.08 * width, y, bottom + 0.28),
            (1.04 * width, y, bottom + 0.14),
            (0.82 * width, y, bottom + 0.025),
            (0.0, y, bottom),
            (-0.82 * width, y, bottom + 0.025),
            (-1.04 * width, y, bottom + 0.14),
            (-1.08 * width, y, bottom + 0.28),
            (-1.02 * width, y, shoulder - 0.040),
            (-0.90 * width, y, shoulder + 0.015),
            (-0.72 * width, y, shoulder + 0.025),
            (-0.46 * width, y, crown - 0.012),
        ])
    vertices = [point for ring in rings for point in ring]
    faces = []
    ring_size = len(rings[0])
    for index in range(len(rings) - 1):
        start = index * ring_size
        next_start = (index + 1) * ring_size
        y_mid = (sections[index][0] + sections[index + 1][0]) * 0.5
        for edge in range(ring_size):
            if -1.10 <= y_mid <= 1.28 and edge in (0, 1, 2, 3, 12, 13, 14, 15):
                continue
            edge_next = (edge + 1) % ring_size
            faces.append((start + edge, next_start + edge, next_start + edge_next, start + edge_next))
    faces.append(tuple(range(ring_size - 1, -1, -1)))
    end = (len(rings) - 1) * ring_size
    faces.append(tuple(end + edge for edge in range(ring_size)))
    body = add_mesh("aurelia-class-a-body", vertices, faces, paint, chassis, bevel=0.008, smooth=True)
    body.data.update()
    surface = body.modifiers.new("aurelia-class-a-surface", "SUBSURF")
    surface.subdivision_type = "CATMULL_CLARK"
    surface.levels = 1
    surface.render_levels = 1
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(body.data)
    bm.free()
    bpy.context.view_layer.update()
    body_bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())

    def body_outer_point(side, y, z, clearance=0.008):
        hit, _, _, _ = body_bvh.ray_cast(Vector((side * 1.65, y, z)), Vector((-side, 0.0, 0.0)), 1.8)
        if hit is None:
            return (side * 1.24, y, z)
        return (hit.x + side * clearance, y, z)

    # A low, continuous greenhouse with the same shared section curves as the body.
    add_mesh(
        "aurelia-greenhouse-windshield",
        [(-0.68, -1.08, 0.78), (0.68, -1.08, 0.78), (0.54, -0.72, 1.12), (-0.54, -0.72, 1.12)],
        [(0, 1, 2, 3)], glass, chassis, bevel=0.006,
    )
    for side in (-1, 1):
        add_mesh(
            f"aurelia-windshield-frame-{side}",
            [(side * 0.685, -1.09, 0.77), (side * 0.705, -1.08, 0.79),
             (side * 0.605, -0.70, 1.13), (side * 0.585, -0.72, 1.11)],
            [(0, 1, 2, 3) if side > 0 else (3, 2, 1, 0)], carbon, chassis, bevel=0.004,
        )
    roof_rows = [
        (-0.84, 0.51, 1.06), (-0.44, 0.56, 1.12),
        (0.02, 0.59, 1.115), (0.52, 0.56, 1.06), (0.92, 0.52, 0.98),
    ]
    roof_vertices = [point for y, width, z in roof_rows for point in [(-width, y, z), (width, y, z)]]
    roof_faces = [(index * 2, index * 2 + 1, index * 2 + 3, index * 2 + 2) for index in range(len(roof_rows) - 1)]
    add_mesh("aurelia-greenhouse-roof", roof_vertices, roof_faces, glass, chassis, bevel=0.006, smooth=True)
    frame_source = bpy.data.materials.get("aurelia-underbody-matte") or carbon
    frame = frame_source.copy()
    frame.name = "aurelia-greenhouse-frame"
    set_color(frame, (0.004, 0.006, 0.008))
    set_value(frame, "Metallic", 0.02)
    set_value(frame, "Roughness", 0.56)
    set_value(frame, "Coat Weight", 0.0)
    for side, rail_name in ((-1, "aurelia-greenhouse-roof-rail-l"), (1, "aurelia-greenhouse-roof-rail-r")):
        rail_vertices = []
        for y, width, z in roof_rows:
            outer = side * (width + 0.018)
            inner = side * (width - 0.018)
            rail_vertices.extend([(outer, y, z + 0.018), (inner, y, z + 0.018),
                                  (inner, y, z - 0.018), (outer, y, z - 0.018)])
        rail_faces = []
        for index in range(len(roof_rows) - 1):
            start = index * 4
            nxt = (index + 1) * 4
            rail_faces.extend([(start, nxt, nxt + 1, start + 1),
                               (start + 3, start + 2, nxt + 2, nxt + 3)])
        add_mesh(rail_name, rail_vertices, rail_faces, frame, chassis, bevel=0.005, smooth=True)
    add_box("aurelia-greenhouse-header-front", (1.10, 0.045, 0.035), frame, chassis,
            (0.0, -0.82, 1.07), bevel=0.005)
    add_box("aurelia-greenhouse-header-rear", (1.04, 0.045, 0.035), frame, chassis,
            (0.0, 0.92, 0.99), bevel=0.005)
    add_mesh(
        "aurelia-greenhouse-rear-glass",
        [(-0.56, 0.86, 1.04), (0.56, 0.86, 1.04), (0.72, 1.27, 0.84), (-0.72, 1.27, 0.84)],
        [(0, 1, 2, 3)], glass, chassis, bevel=0.006,
    )
    for side in (-1, 1):
        side_window = add_mesh(
            f"aurelia-side-window-{side}",
            [(side * 1.145, -0.94, 0.76), (side * 1.175, -0.86, 1.08),
             (side * 1.225, 0.88, 0.98), (side * 1.205, 1.30, 0.80)],
            [(0, 1, 2, 3)], side_glass, chassis, bevel=0.004,
        )
        door_pivot = bpy.data.objects.get("aurelia-door-l" if side > 0 else "aurelia-door-r")
        if door_pivot is not None:
            window_world = side_window.matrix_world.copy()
            side_window.parent = door_pivot
            side_window.matrix_world = window_world
        add_mesh(f"aurelia-a-pillar-{side}",
                 [(side * 1.265, -1.03, 0.75), (side * 1.265, -0.98, 0.78),
                  (side * 1.265, -0.68, 1.08), (side * 1.265, -0.72, 1.05)],
                 [(0, 1, 2, 3)], carbon, chassis)
        add_mesh(f"aurelia-b-pillar-{side}",
                 [(side * 1.265, -0.03, 0.78), (side * 1.265, 0.05, 0.78),
                  (side * 1.265, 0.05, 1.04), (side * 1.265, -0.03, 1.04)],
                 [(0, 1, 2, 3)], carbon, chassis)
        add_mesh(f"aurelia-c-pillar-{side}",
                 [(side * 1.255, 0.86, 0.98), (side * 1.255, 0.94, 0.96),
                  (side * 1.255, 1.31, 0.79), (side * 1.255, 1.24, 0.81)],
                 [(0, 1, 2, 3)], carbon, chassis)
        add_box(f"aurelia-side-sill-{side}", (0.070, 1.92, 0.055), carbon, chassis,
                (side * 1.245, -0.02, 0.24), bevel=0.008)
        add_box(f"aurelia-mirror-stalk-{side}", (0.026, 0.10, 0.026), carbon, chassis,
                (side * 1.245, -1.02, 0.84), bevel=0.004, rot=(0.0, side * 0.08, side * 0.10))
        add_box(f"aurelia-mirror-cap-{side}", (0.078, 0.15, 0.046), paint, chassis,
                (side * 1.282, -1.08, 0.87), bevel=0.014, rot=(0.0, side * 0.10, side * 0.10))
        add_box(f"aurelia-mirror-glass-{side}", (0.010, 0.105, 0.024), glass, chassis,
                (side * 1.326, -1.08, 0.87), bevel=0.005, rot=(0.0, side * 0.10, side * 0.10))

    # Low, tapered doors follow the new belt line and remain children of the runtime pivots.
    for side, pivot_name in ((1, "aurelia-door-l"), (-1, "aurelia-door-r")):
        pivot = bpy.data.objects.get(pivot_name)
        if pivot is None:
            continue
        px, py, pz = pivot.location
        world = []
        door_rows = ((0.34, 0.004), (0.54, 0.012), (0.72, 0.006))
        door_y = (-0.90, -0.35, 0.20, 0.46)
        door_z = ((0.35, 0.36, 0.38, 0.36), (0.52, 0.55, 0.57, 0.53), (0.70, 0.75, 0.77, 0.71))
        for row, (_, bulge) in enumerate(door_rows):
            for col, y in enumerate(door_y):
                z = door_z[row][col]
                point = body_outer_point(side, y, z)
                world.append((point[0] + side * bulge, y, z))
        local = [(x - px, y - py, z - pz) for x, y, z in world]
        door_faces = [(row * 4 + col, row * 4 + col + 1, (row + 1) * 4 + col + 1, (row + 1) * 4 + col)
                      for row in range(2) for col in range(3)]
        add_local_mesh(f"aurelia-door-skin-{side}", local, door_faces, paint, pivot, bevel=0.012, smooth=True)
        inset_world = [
            body_outer_point(side, -0.52, 0.45, 0.010), body_outer_point(side, 0.22, 0.46, 0.010),
            body_outer_point(side, 0.23, 0.56, 0.010), body_outer_point(side, -0.48, 0.55, 0.010),
        ]
        add_local_mesh(f"aurelia-door-inset-{side}",
                       [(x - px, y - py, z - pz) for x, y, z in inset_world],
                       [(0, 1, 2, 3)], carbon, pivot, bevel=0.004)

        add_mesh(f"aurelia-door-crease-{side}",
                 [(side * 1.238, -0.63, 0.48), (side * 1.238, 0.26, 0.48),
                  (side * 1.238, 0.26, 0.494), (side * 1.238, -0.63, 0.494)],
                 [(0, 1, 2, 3) if side > 0 else (3, 2, 1, 0)], carbon, chassis, bevel=0.002)
        add_box(f"aurelia-door-handle-{side}", (0.022, 0.16, 0.028), carbon, chassis,
                (side * 1.242, 0.06, 0.67), bevel=0.004)

    hood = bpy.data.objects.get("aurelia-hood")
    if hood is not None:
        hx, hy, hz = hood.location
        hood_world = [
            (-0.48, -2.35, 0.62), (0.48, -2.35, 0.62),
            (0.98, -1.02, 0.76), (-0.98, -1.02, 0.76),
            (-0.48, -2.35, 0.60), (0.48, -2.35, 0.60),
            (0.98, -1.02, 0.74), (-0.98, -1.02, 0.74),
        ]
        hood_local = [(x - hx, y - hy, z - hz) for x, y, z in hood_world]
        add_local_mesh("aurelia-hood-panel", hood_local,
                       [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1),
                        (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], paint, hood, bevel=0.008, smooth=True)

    hatch = bpy.data.objects.get("aurelia-hatch")
    if hatch is not None:
        hx, hy, hz = hatch.location
        hatch_world = [
            (-0.70, 1.10, 0.88), (0.70, 1.10, 0.88),
            (0.76, 2.30, 0.66), (-0.76, 2.30, 0.66),
            (-0.70, 1.10, 0.84), (0.70, 1.10, 0.84),
            (0.76, 2.30, 0.62), (-0.76, 2.30, 0.62),
        ]
        hatch_local = [(x - hx, y - hy, z - hz) for x, y, z in hatch_world]
        add_local_mesh("aurelia-hatch-panel", hatch_local,
                       [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1),
                        (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], paint, hatch, bevel=0.008, smooth=True)

    # Front signature, headlamps, and splitter.
    add_mesh("aurelia-front-grille", [(-0.64, -2.46, 0.29), (0.64, -2.46, 0.29),
                                      (0.58, -2.49, 0.45), (-0.58, -2.49, 0.45)],
             [(0, 1, 2, 3)], carbon, chassis, bevel=0.008)
    add_mesh("aurelia-front-splitter",
             [(-0.86, -2.54, 0.245), (0.86, -2.54, 0.245),
              (0.76, -2.34, 0.275), (-0.76, -2.34, 0.275),
              (-0.86, -2.54, 0.210), (0.86, -2.54, 0.210),
              (0.76, -2.34, 0.240), (-0.76, -2.34, 0.240)],
             [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1),
              (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], carbon, chassis, bevel=0.006)
    for side in (-1, 1):
        quad = (0, 1, 2, 3) if side > 0 else (3, 2, 1, 0)
        add_mesh(f"aurelia-headlamp-housing-{side}",
                 [(side * 0.24, -2.49, 0.625), (side * 0.98, -2.30, 0.63),
                  (side * 0.94, -2.28, 0.675), (side * 0.30, -2.49, 0.67)],
                 [quad], carbon, chassis, bevel=0.004)
        add_mesh(f"aurelia-headlamp-{side}",
                 [(side * 0.30, -2.505, 0.635), (side * 0.96, -2.325, 0.64),
                  (side * 0.92, -2.31, 0.657), (side * 0.33, -2.505, 0.652)],
                 [quad], led, chassis, bevel=0.003)
        add_mesh(f"aurelia-side-intake-{side}",
                 [(side * 1.165, -1.68, 0.44), (side * 1.195, -1.28, 0.50),
                  (side * 1.195, -1.32, 0.69), (side * 1.175, -1.64, 0.65)],
                 [quad], carbon, chassis, bevel=0.006)
        for fin_index, y in enumerate((-1.58, -1.46, -1.34)):
            add_mesh(f"aurelia-side-intake-fin-{side}-{fin_index}",
                     [(side * 1.212, y - 0.055, 0.555 + 0.02 * fin_index),
                      (side * 1.212, y + 0.055, 0.555 + 0.02 * fin_index),
                      (side * 1.212, y + 0.055, 0.568 + 0.02 * fin_index),
                      (side * 1.212, y - 0.055, 0.568 + 0.02 * fin_index)],
                     [quad], carbon, chassis, bevel=0.002)

    for bar_index, z in enumerate((0.32, 0.355, 0.39, 0.425)):
        add_box(f"aurelia-front-grille-bar-{bar_index}", (1.18, 0.025, 0.010), carbon, chassis,
                (0.0, -2.505, z), bevel=0.002)

    # Split corner lamps and a tapered diffuser follow the rear reference.
    for side in (-1, 1):
        add_box(f"aurelia-tail-housing-{side}", (0.64, 0.040, 0.072), carbon, chassis,
                (side * 0.52, 2.44, 0.78), bevel=0.010)
        add_box(f"aurelia-tail-light-{side}", (0.50, 0.050, 0.030), tail, chassis,
                (side * 0.52, 2.465, 0.79), bevel=0.006)
    add_mesh("aurelia-rear-diffuser",
             [(-0.84, 2.44, 0.38), (0.84, 2.44, 0.38),
              (0.64, 2.46, 0.23), (-0.64, 2.46, 0.23)],
             [(0, 1, 2, 3)], carbon, chassis, bevel=0.010)
    for index, x in enumerate((-0.46, 0.0, 0.46)):
        add_box(f"aurelia-diffuser-fin-{index}", (0.035, 0.14, 0.16), carbon, chassis,
                (x, 2.47, 0.30), bevel=0.006)

    battery = bpy.data.materials.get("aurelia-undertray-molded-graphite") or carbon
    battery_metal = bpy.data.materials.get("aurelia-underbody-cast-aluminum") or bpy.data.materials.get("aurelia-underbody-heat-shield") or battery
    add_box("aurelia-ev-battery-tray", (0.64, 2.05, 0.075), battery_metal, chassis,
            (0.0, 0.02, 0.135), bevel=0.012)
    for rib_index, x in enumerate((-0.24, -0.08, 0.08, 0.24)):
        add_box(f"aurelia-battery-rib-{rib_index}", (0.026, 1.94, 0.026), battery, chassis,
                (x, 0.02, 0.187), bevel=0.004)
    for seam_index, y in enumerate((-0.78, -0.46, -0.14, 0.18, 0.50, 0.82)):
        add_box(f"aurelia-battery-cross-rib-{seam_index}", (0.60, 0.022, 0.018), battery, chassis,
                (0.0, y, 0.178), bevel=0.003)
    spring_material = bpy.data.materials.get("aurelia-copper-accent") or carbon
    for side in (-1, 1):
        for y, tag in ((-1.37, "front"), (1.36, "rear")):
            for ring_index in range(6):
                bpy.ops.mesh.primitive_torus_add(
                    major_radius=0.055,
                    minor_radius=0.009,
                    major_segments=16,
                    minor_segments=6,
                    location=(side * 0.54, y, 0.29 + ring_index * 0.030),
                )
                spring = bpy.context.object
                spring.name = f"aurelia-{tag}-spring-{side}-{ring_index}"
                spring.parent = chassis
                spring.data.materials.append(spring_material)
    for side in (-1, 1):
        add_box(f"aurelia-rear-exhaust-{side}", (0.26, 0.045, 0.11), carbon, chassis,
                (side * 0.65, 2.47, 0.51), bevel=0.014)

    for side in (-1, 1):
        for wheel_y, wheel_r, tag in ((-1.29, 0.37, "front"), (1.43, 0.40, "rear")):
            points = []
            faces = []
            segments = 18
            for index in range(segments + 1):
                angle = math.pi * index / segments
                y = wheel_y + math.cos(angle) * wheel_r
                z = 0.34 + math.sin(angle) * wheel_r
                points.extend([(side * 1.226, y, z), (side * 1.229, y, z)])
            for index in range(segments):
                start = index * 2
                faces.append((start, start + 1, start + 3, start + 2))
            add_mesh(f"aurelia-{tag}-arch-{side}", points, faces, carbon, chassis, bevel=0.004)
            paint_points = []
            paint_faces = []
            for index in range(segments + 1):
                angle = math.pi * index / segments
                y = wheel_y + math.cos(angle) * (wheel_r + 0.016)
                z = 0.34 + math.sin(angle) * (wheel_r + 0.020)
                paint_points.extend([(side * 1.180, y, z), (side * 1.205, y, z)])
            for index in range(segments):
                start = index * 2
                paint_faces.append((start, start + 1, start + 3, start + 2))
            add_mesh(f"aurelia-{tag}-paint-arch-{side}", paint_points, paint_faces, paint, chassis, bevel=0.003)

    # A shallow floor-pan and exposed suspension bridge the exterior shell to the
    # mechanical source asset in the underbody view.
    for side in (-1, 1):
        add_box(f"aurelia-underbody-side-pan-{side}", (0.25, 1.92, 0.050), battery, chassis,
                (side * 0.78, 0.03, 0.115), bevel=0.008)
        add_box(f"aurelia-underbody-front-arm-{side}", (0.08, 0.82, 0.08), battery_metal, chassis,
                (side * 0.52, -1.32, 0.19), bevel=0.015, rot=(0.0, side * 0.12, side * 0.12))
        add_box(f"aurelia-underbody-rear-arm-{side}", (0.08, 0.82, 0.08), battery_metal, chassis,
                (side * 0.52, 1.34, 0.19), bevel=0.015, rot=(0.0, side * 0.12, -side * 0.12))
        add_box(f"aurelia-underbody-front-crossbar-{side}", (0.42, 0.08, 0.075), battery_metal, chassis,
                (side * 0.49, -1.33, 0.20), bevel=0.012)
        add_box(f"aurelia-underbody-rear-crossbar-{side}", (0.42, 0.08, 0.075), battery_metal, chassis,
                (side * 0.49, 1.36, 0.20), bevel=0.012)


def add_box(name, size, material, parent, location, bevel=0.0, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(location=location, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material is not None:
        obj.data.materials.append(material)
    world_matrix = obj.matrix_world.copy()
    obj.parent = parent
    if parent is not None and parent.name == "aurelia-chassis":
        obj.matrix_world = world_matrix
    if bevel > 0.0:
        modifier = obj.modifiers.new("edge-softening", "BEVEL")
        modifier.width = bevel
        modifier.segments = 3
    return obj


def add_mesh(name, vertices, faces, material, parent, bevel=0.0, smooth=False):
    mesh = bpy.data.meshes.new(f"{name}-mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if material is not None:
        obj.data.materials.append(material)
    world_matrix = obj.matrix_world.copy()
    obj.parent = parent
    if parent is not None and parent.name == "aurelia-chassis":
        obj.matrix_world = world_matrix
    if smooth:
        for polygon in mesh.polygons:
            polygon.use_smooth = True
    if bevel > 0.0:
        modifier = obj.modifiers.new("edge-softening", "BEVEL")
        modifier.width = bevel
        modifier.segments = 3
    return obj


def add_aurelia_rear_lamp_and_spoiler(chassis):
    tail = bpy.data.materials.get("aurelia-tail-lamp")
    carbon = bpy.data.materials.get("aurelia-forged-carbon")
    for obj in list(bpy.data.objects):
        if obj.type == "MESH" and "spoiler" in obj.name.lower():
            bpy.data.objects.remove(obj, do_unlink=True)

    spoiler = bpy.data.objects.new("aurelia-rear-spoiler", None)
    spoiler.empty_display_type = "PLAIN_AXES"
    spoiler.empty_display_size = 0.12
    spoiler.location = (0.0, 2.18, 0.88)
    chassis.users_collection[0].objects.link(spoiler)
    add_box("aurelia-spoiler-wing", (1.04, 0.10, 0.034), carbon, spoiler, (0.0, -0.02, 0.0), bevel=0.012)
    for side in (-1, 1):
        add_box(f"aurelia-spoiler-post-{side}", (0.036, 0.08, 0.075), carbon, spoiler, (side * 0.34, -0.02, -0.040), bevel=0.006)
    return spoiler


def add_aurelia_five_spoke_wheels():
    aluminum = bpy.data.materials.get("aurelia-machined-aluminum")
    wheel_specs = (("aurelia-wheel-fl", 1, 0.37), ("aurelia-wheel-fr", -1, 0.37),
                   ("aurelia-wheel-rl", 1, 0.40), ("aurelia-wheel-rr", -1, 0.40))
    for pivot_name, side, radius in wheel_specs:
        pivot = bpy.data.objects.get(pivot_name)
        if pivot is None:
            continue
        for spoke in range(5):
            angle = math.tau * spoke / 5.0 + 0.18
            y = math.cos(angle) * radius * 0.38
            z = math.sin(angle) * radius * 0.38
            add_box(
                f"aurelia-five-spoke-{pivot_name}-{spoke}",
                (0.034, radius * 0.74, 0.028),
                aluminum,
                pivot,
                (side * 0.125, y * 1.16, z * 1.16),
                bevel=0.008,
                rot=(angle, 0.0, 0.0),
            )


def position_aurelia_wheels():
    for name in ("aurelia-wheel-fl", "aurelia-wheel-fr", "aurelia-wheel-rl", "aurelia-wheel-rr"):
        wheel = bpy.data.objects.get(name)
        if wheel is None:
            continue
        wheel.location.x = 1.08 if wheel.location.x >= 0.0 else -1.08


def reshape_aurelia_body_shell():
    body = bpy.data.objects.get("corvette-body-shell")
    if body is None:
        return
    inverse = body.matrix_world.inverted()
    for vertex in body.data.vertices:
        world = body.matrix_world @ vertex.co
        if world.z > 0.70:
            shoulder_t = min(1.0, max(0.0, (world.z - 0.70) / 0.40))
            world.x *= 1.0 - 0.06 * shoulder_t
        if world.y > 0.30 and world.z > 0.58:
            rear_t = min(1.0, max(0.0, (world.y - 0.30) / 1.90))
            world.z -= 0.10 * rear_t
            world.x *= 1.0 - 0.08 * rear_t
        if world.y < -1.0 and world.z > 0.76:
            world.z -= 0.035
        vertex.co = inverse @ world
    body.data.update()
    bmesh_data = bmesh.new()
    bmesh_data.from_mesh(body.data)
    bmesh.ops.recalc_face_normals(bmesh_data, faces=bmesh_data.faces)
    bmesh_data.to_mesh(body.data)
    bmesh_data.free()
    body.data.update()


def add_aurelia_fastback_and_front_fascia(chassis):
    hatch = bpy.data.objects.get("aurelia-hatch")
    paint = bpy.data.materials.get("aurelia-deep-forest-green")
    glass = bpy.data.materials.get("aurelia-smoked-glass")
    if hatch is not None:
        add_mesh(
            "aurelia-fastback-hatch-skin",
            [(-0.74, -0.78, 0.08), (0.74, -0.78, 0.08), (0.70, 0.18, -0.10), (-0.70, 0.18, -0.10)],
            [(0, 1, 2, 3)], paint, hatch, bevel=0.012, smooth=True,
        )
        add_mesh(
            "aurelia-fastback-hatch-glass",
            [(-0.52, -0.62, 0.12), (0.52, -0.62, 0.12), (0.48, -0.08, -0.02), (-0.48, -0.08, -0.02)],
            [(0, 1, 2, 3)], glass, hatch, bevel=0.006,
        )


def add_authored_clip(obj, name, axis, values, frame_end=30):
    action = bpy.data.actions.new(name)
    obj.animation_data_create()
    obj.animation_data.action = action
    fcurve = action.fcurve_ensure_for_datablock(obj, "rotation_euler", index=axis)
    for frame, value in values:
        fcurve.keyframe_points.insert(frame, value)
    fcurve.update()
    action.frame_start = 1
    action.frame_end = frame_end


def build_animations(chassis, spoiler):
    add_authored_clip(bpy.data.objects["aurelia-door-l"], "Aurelia_DoorL_Open", 2, [(1, 0.0), (15, 0.30), (30, 0.68)])
    add_authored_clip(bpy.data.objects["aurelia-door-r"], "Aurelia_DoorR_Open", 2, [(1, 0.0), (15, -0.30), (30, -0.68)])
    add_authored_clip(bpy.data.objects["aurelia-hood"], "Aurelia_Hood_Open", 0, [(1, 0.0), (15, -0.22), (30, -0.42)])
    add_authored_clip(bpy.data.objects["aurelia-hatch"], "Aurelia_Hatch_Open", 0, [(1, 0.0), (15, 0.25), (30, 0.45)])
    add_authored_clip(spoiler, "Aurelia_Spoiler_Deploy", 0, [(1, 0.0), (15, -0.10), (30, -0.18)])
    add_authored_clip(bpy.data.objects["aurelia-wheel-fl"], "Aurelia_Wheel_Spin", 0, [(1, 0.0), (30, math.tau * 2.0)])
    add_authored_clip(chassis, "Aurelia_Showroom_Idle", 2, [(1, 0.0), (60, 0.025), (120, 0.0)], frame_end=120)


def export_scene():
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_animations=True,
        export_nla_strips=True,
        export_image_add_webp=False,
    )
    depsgraph = bpy.context.evaluated_depsgraph_get()
    triangles = 0
    bounds_min = Vector((float("inf"),) * 3)
    bounds_max = Vector((float("-inf"),) * 3)
    meshes = 0
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        meshes += 1
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        mesh.calc_loop_triangles()
        triangles += len(mesh.loop_triangles)
        evaluated.to_mesh_clear()
        for corner in obj.bound_box:
            point = obj.matrix_world @ Vector(corner)
            bounds_min.x = min(bounds_min.x, point.x)
            bounds_min.y = min(bounds_min.y, point.y)
            bounds_min.z = min(bounds_min.z, point.z)
            bounds_max.x = max(bounds_max.x, point.x)
            bounds_max.y = max(bounds_max.y, point.y)
            bounds_max.z = max(bounds_max.z, point.z)
    digest = hashlib.sha256(open(GLB_OUT, "rb").read()).hexdigest()
    evidence = {
        "sha256": digest,
        "bytes": os.path.getsize(GLB_OUT),
        "triangles": triangles,
        "nodes": len(bpy.data.objects),
        "meshes": meshes,
        "clips": [action.name for action in bpy.data.actions if action.name.startswith("Aurelia_")],
        "bounds_min": [round(v, 5) for v in bounds_min],
        "bounds_max": [round(v, 5) for v in bounds_max],
        "blender": bpy.app.version_string,
        "source": SOURCE_GLB,
        "glb": GLB_OUT,
    }
    with open(EVIDENCE_OUT, "w", encoding="utf-8") as handle:
        json.dump(evidence, handle, indent=2)
    print("AURELIA_BUILD " + json.dumps(evidence, sort_keys=True))


def build_aurelia():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SOURCE_GLB)
    rename_runtime_nodes()
    rename_and_recolor_materials()
    remove_corvette_identity()
    remove_corvette_exterior()
    chassis = bpy.data.objects["aurelia-chassis"]
    position_aurelia_wheels()
    add_aurelia_class_a_body(chassis)
    add_aurelia_five_spoke_wheels()
    spoiler = add_aurelia_rear_lamp_and_spoiler(chassis)
    build_animations(chassis, spoiler)
    export_scene()


build_aurelia()
