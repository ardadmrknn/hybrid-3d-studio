"""Build Aurelia from the verified Corvette Class-A production mesh.

The Corvette line already contains the continuous body loft, real wheel wells,
contoured doors, cockpit, underbody and articulated panel topology required by
the Aurelia reference. This adapter keeps that geometry and changes the visible
identity to Aurelia while preserving the runtime pivot contract.
"""

import hashlib
import json
import math
import os

import bpy
from mathutils import Vector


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
            set_value(material, "Metallic", 0.05)
            set_value(material, "Roughness", 0.18)
            set_value(material, "Alpha", 1.0)
            set_value(material, "Transmission Weight", 0.0)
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
        "badge", "emblem", "nacelle", "rear-louver", "deck-slat", "rear-deck-skin",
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
    paint_dark = bpy.data.materials.get("aurelia-green-shadow")
    for obj in list(bpy.data.objects):
        if obj.type == "MESH" and "spoiler" in obj.name.lower():
            bpy.data.objects.remove(obj, do_unlink=True)

    add_box("aurelia-tail-light-bar", (1.34, 0.028, 0.034), tail, chassis, (0.0, 2.43, 0.77), bevel=0.008)
    add_mesh(
        "aurelia-rear-bumper-overlay",
        [(-0.82, 2.435, 0.36), (0.82, 2.435, 0.36), (0.72, 2.435, 0.62), (-0.72, 2.435, 0.62)],
        [(0, 1, 2, 3)], paint_dark, chassis, bevel=0.008,
    )
    add_mesh(
        "aurelia-rear-diffuser-overlay",
        [(-0.54, 2.452, 0.24), (0.54, 2.452, 0.24), (0.44, 2.452, 0.38), (-0.44, 2.452, 0.38)],
        [(0, 1, 2, 3)], carbon, chassis, bevel=0.006,
    )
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
                (0.028, radius * 0.62, 0.024),
                aluminum,
                pivot,
                (side * 0.115, y, z),
                bevel=0.008,
                rot=(angle, 0.0, 0.0),
            )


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
    chassis = bpy.data.objects["aurelia-chassis"]
    reshape_aurelia_body_shell()
    add_aurelia_fastback_and_front_fascia(chassis)
    add_aurelia_five_spoke_wheels()
    spoiler = add_aurelia_rear_lamp_and_spoiler(chassis)
    build_animations(chassis, spoiler)
    export_scene()


build_aurelia()
