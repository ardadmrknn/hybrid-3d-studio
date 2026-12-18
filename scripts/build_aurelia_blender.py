"""Build the Aurelia GT-R two-seat grand-touring coupe.

The generator is intentionally self-contained so a candidate can be built in an
isolated scratch directory.  Blender uses metres, Y-up export, front at -Y and
driver's side at +X.  Articulated parts remain under named empties for runtime
animation in the Hybrid 3D Studio viewer.
"""

import hashlib
import json
import math
import os
import struct
from mathutils import Vector

import bpy


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
BUILD_DIR = os.environ.get("AURELIA_BUILD_DIR")
ART_DIR = os.path.abspath(BUILD_DIR) if BUILD_DIR else os.path.join(REPO_ROOT, "scratch", "aurelia-build")
MODEL_DIR = ART_DIR if BUILD_DIR else os.path.join(REPO_ROOT, "public", "models")
GLB_OUT = os.path.join(MODEL_DIR, "aurelia-gt-r.glb")
BLEND_OUT = os.path.join(ART_DIR, "aurelia-gt-r.blend")
EVIDENCE_OUT = os.path.join(ART_DIR, "aurelia-build-evidence.json")

os.makedirs(ART_DIR, exist_ok=True)
os.makedirs(MODEL_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 576
    scene.render.resolution_percentage = 50


def set_socket(bsdf, name, value):
    socket = bsdf.inputs.get(name)
    if socket is not None:
        socket.default_value = value


def make_material(name, color, metallic=0.0, roughness=0.4, coat=0.0, emission=None, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    set_socket(bsdf, "Base Color", (*color, 1.0))
    set_socket(bsdf, "Metallic", metallic)
    set_socket(bsdf, "Roughness", roughness)
    set_socket(bsdf, "Coat Weight", coat)
    set_socket(bsdf, "Coat Roughness", 0.08)
    set_socket(bsdf, "Alpha", alpha)
    set_socket(bsdf, "Transmission Weight", 0.24 if alpha < 1.0 else 0.0)
    if alpha < 1.0:
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        elif hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
        mat.use_backface_culling = False
    if emission is not None:
        set_socket(bsdf, "Emission Color", (*emission[0], 1.0))
        set_socket(bsdf, "Emission Strength", emission[1])
    return mat


def materials():
    return {
        "paint": make_material("aurelia-deep-forest-green", (0.018, 0.23, 0.105), metallic=0.72, roughness=0.18, coat=0.9),
        "paint_dark": make_material("aurelia-green-shadow", (0.008, 0.075, 0.035), metallic=0.50, roughness=0.24, coat=0.5),
        "carbon": make_material("aurelia-forged-carbon", (0.001, 0.0015, 0.002), metallic=0.0, roughness=0.88),
        "undertray": make_material("aurelia-undertray-graphite", (0.015, 0.021, 0.025), metallic=0.18, roughness=0.76),
    "glass": make_material("aurelia-smoked-glass", (0.003, 0.012, 0.018), metallic=0.02, roughness=0.08, coat=0.75, alpha=0.42),
        "interior": make_material("aurelia-cabin-graphite", (0.018, 0.022, 0.026), metallic=0.08, roughness=0.66),
        "leather": make_material("aurelia-seat-leather", (0.052, 0.062, 0.066), metallic=0.0, roughness=0.55, coat=0.25),
        "accent": make_material("aurelia-copper-accent", (0.50, 0.20, 0.045), metallic=0.68, roughness=0.24, coat=0.35),
        "aluminum": make_material("aurelia-machined-aluminum", (0.47, 0.50, 0.52), metallic=0.85, roughness=0.21, coat=0.5),
        "tire": make_material("aurelia-performance-rubber", (0.008, 0.010, 0.012), metallic=0.02, roughness=0.86),
        "brake": make_material("aurelia-brake-copper", (0.36, 0.028, 0.018), metallic=0.62, roughness=0.25, coat=0.45),
        "heat": make_material("aurelia-thermal-shield", (0.30, 0.31, 0.29), metallic=0.82, roughness=0.40),
        "light": make_material("aurelia-led-lamp", (0.80, 0.95, 1.0), metallic=0.1, roughness=0.16, emission=((0.45, 0.80, 1.0), 6.0)),
        "tail": make_material("aurelia-tail-lamp", (0.85, 0.018, 0.012), metallic=0.12, roughness=0.18, emission=((1.0, 0.015, 0.006), 5.0)),
    }


def new_empty(name, parent=None, loc=(0.0, 0.0, 0.0)):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.12
    obj.location = loc
    if parent is not None:
        obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def finish_mesh(obj, mat, parent=None, bevel=0.0, smooth=False):
    if mat is not None:
        obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    if smooth:
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    if bevel > 0.0:
        modifier = obj.modifiers.new("edge-softening", "BEVEL")
        modifier.width = bevel
        modifier.segments = 3
        modifier.limit_method = "ANGLE"
    return obj


def add_cube(name, size, mat, parent=None, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish_mesh(obj, mat, parent, bevel)


def add_cylinder(name, radius, depth, mat, parent=None, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), vertices=24, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    return finish_mesh(obj, mat, parent, bevel, smooth=True)


def add_torus(name, major, minor, mat, parent=None, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=40, minor_segments=12, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    return finish_mesh(obj, mat, parent, smooth=True)


def add_mesh(name, verts, faces, mat, parent=None, bevel=0.0, smooth=False):
    mesh = bpy.data.meshes.new(f"{name}-mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish_mesh(obj, mat, parent, bevel, smooth)


def add_panel(name, points, mat, parent=None, bevel=0.0):
    verts = list(points)
    faces = [tuple(range(len(verts)))]
    return add_mesh(name, verts, faces, mat, parent, bevel)


def add_beam(name, start, end, radius, mat, parent=None):
    start_v = Vector(start)
    end_v = Vector(end)
    direction = end_v - start_v
    midpoint = (start_v + end_v) * 0.5
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius, depth=direction.length, location=midpoint)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
    return finish_mesh(obj, mat, parent, bevel=radius * 0.18, smooth=True)


def build_body(mats, chassis):
    # A continuous loft gives the long, low GT silhouette and clean fender volumes.
    stations = [
        (-2.38, 0.62, 0.52, 0.35), (-2.22, 0.82, 0.55, 0.43), (-1.88, 0.98, 0.59, 0.48),
        (-1.32, 1.02, 0.63, 0.51), (-0.62, 1.04, 0.65, 0.53), (0.18, 1.04, 0.66, 0.54),
        (0.90, 1.02, 0.65, 0.52), (1.52, 0.98, 0.62, 0.47), (1.98, 0.88, 0.58, 0.39),
        (2.30, 0.67, 0.53, 0.32),
    ]
    ring_count = 20
    verts = []
    for y, width, center_z, radius_z in stations:
        for i in range(ring_count):
            angle = math.tau * i / ring_count
            x = width * math.cos(angle)
            z = center_z + radius_z * math.sin(angle)
            z = max(0.19, z)
            verts.append((x, y, z))
    faces = []
    for station in range(len(stations) - 1):
        for i in range(ring_count):
            ni = (i + 1) % ring_count
            a = station * ring_count + i
            b = station * ring_count + ni
            c = (station + 1) * ring_count + ni
            d = (station + 1) * ring_count + i
            faces.append((a, b, c, d))
    faces.append(tuple(range(ring_count - 1, -1, -1)))
    faces.append(tuple((len(stations) - 1) * ring_count + i for i in range(ring_count)))
    body = add_mesh("aurelia-body-shell", verts, faces, mats["paint"], chassis, bevel=0.015, smooth=True)

    add_cube("aurelia-rocker-l", (0.12, 3.18, 0.13), mats["paint_dark"], chassis, (0.98, 0.02, 0.30), bevel=0.035)
    add_cube("aurelia-rocker-r", (0.12, 3.18, 0.13), mats["paint_dark"], chassis, (-0.98, 0.02, 0.30), bevel=0.035)
    add_cube("aurelia-front-splitter", (1.70, 0.26, 0.075), mats["carbon"], chassis, (0.0, -2.31, 0.25), bevel=0.026)
    add_cube("aurelia-front-grille", (1.13, 0.06, 0.20), mats["carbon"], chassis, (0.0, -2.365, 0.43), bevel=0.025)
    for i in range(7):
        add_cube(f"aurelia-grille-slat-{i}", (1.0, 0.012, 0.012), mats["aluminum"], chassis, (0.0, -2.405, 0.36 + i * 0.028), bevel=0.004)
    for side in (-1, 1):
        headlamp = [
            (side * 0.22, -2.405, 0.73),
            (side * 0.70, -2.365, 0.77),
            (side * 0.62, -2.365, 0.84),
            (side * 0.28, -2.405, 0.81),
        ]
        add_panel(f"aurelia-headlamp-lens-{side}", headlamp, mats["light"], chassis, 0.008)
        add_cube(f"aurelia-front-canard-{side}", (0.25, 0.28, 0.045), mats["carbon"], chassis, (side * 0.78, -2.18, 0.34), rot=(0.0, side * 0.16, 0.0), bevel=0.012)
    add_cube("aurelia-diffuser", (1.68, 0.40, 0.16), mats["carbon"], chassis, (0.0, 2.18, 0.27), bevel=0.035)
    for side in (-1, 1):
        add_cube(f"aurelia-side-intake-{side}", (0.035, 0.42, 0.25), mats["carbon"], chassis, (side * 1.015, -1.03, 0.55), bevel=0.018)
        add_cube(f"aurelia-intake-fin-{side}", (0.04, 0.24, 0.018), mats["aluminum"], chassis, (side * 1.04, -1.05, 0.55), rot=(0.0, 0.0, side * 0.1), bevel=0.004)
        for front, wheel_y in ((True, -1.42), (False, 1.38)):
            arch_points = []
            for step in range(13):
                angle = math.pi * step / 12.0
                arch_points.append((side * 1.035, wheel_y + math.cos(angle) * 0.395, 0.455 + math.sin(angle) * 0.395))
            for step in range(len(arch_points) - 1):
                add_beam(f"aurelia-fender-arch-{side}-{'f' if front else 'r'}-{step}", arch_points[step], arch_points[step + 1], 0.018, mats["paint_dark"], chassis)
        add_cube(f"aurelia-side-sculpt-{side}", (0.024, 1.55, 0.028), mats["paint_dark"], chassis, (side * 1.045, -0.02, 0.67), bevel=0.008)


def build_glazing_and_trim(mats, chassis):
    # A curved canopy follows the shoulder line like a Class-A roof shell.
    roof_verts = []
    roof_faces = []
    for ix in range(5):
        x = -0.46 + ix * 0.23
        for iy in range(7):
            y = -0.78 + iy * 0.26
            crown = 0.060 * (1.0 - (x / 0.46) ** 2) + 0.022 * (1.0 - ((y + 0.02) / 0.78) ** 2)
            roof_verts.append((x, y, 1.17 + crown))
    for ix in range(4):
        for iy in range(6):
            a = ix * 7 + iy
            roof_faces.append((a, a + 7, a + 8, a + 1))
    roof = add_mesh("aurelia-roof-panel", roof_verts, roof_faces, mats["glass"], chassis, bevel=0.008, smooth=True)
    solidify = roof.modifiers.new("canopy-thickness", "SOLIDIFY")
    solidify.thickness = 0.018
    solidify.offset = -1.0
    for side in (-1, 1):
        add_beam(f"aurelia-roof-rail-{side}", (side * 0.47, -0.72, 1.16), (side * 0.47, 0.70, 1.15), 0.018, mats["carbon"], chassis)
    for side in (1, -1):
        x = side * 0.89
        add_panel(f"aurelia-side-window-front-{side}", [(x, -0.76, 0.98), (x, -0.13, 1.02), (x, -0.24, 1.24), (x, -0.70, 1.25)], mats["glass"], chassis, 0.006)
        add_panel(f"aurelia-side-window-rear-{side}", [(x, -0.07, 1.02), (x, 0.72, 0.97), (x, 0.52, 1.21), (x, -0.18, 1.24)], mats["glass"], chassis, 0.006)
        add_cube(f"aurelia-a-pillar-{side}", (0.040, 0.11, 0.32), mats["carbon"], chassis, (x, -0.75, 1.12), rot=(0.0, side * 0.36, 0.0), bevel=0.010)
        add_cube(f"aurelia-b-pillar-{side}", (0.040, 0.09, 0.30), mats["carbon"], chassis, (x, -0.10, 1.12), rot=(0.0, side * 0.06, 0.0), bevel=0.008)
        add_cube(f"aurelia-c-pillar-{side}", (0.040, 0.11, 0.28), mats["carbon"], chassis, (x, 0.64, 1.09), rot=(0.0, -side * 0.28, 0.0), bevel=0.008)
        add_beam(f"aurelia-a-pillar-rail-{side}", (side * 0.88, -0.78, 0.97), (side * 0.46, -0.70, 1.17), 0.022, mats["carbon"], chassis)
        add_beam(f"aurelia-c-pillar-rail-{side}", (side * 0.46, 0.67, 1.16), (side * 0.88, 0.72, 0.96), 0.022, mats["carbon"], chassis)
    add_panel("aurelia-windshield", [(-0.78, -0.83, 0.96), (0.78, -0.83, 0.96), (0.64, -0.63, 1.25), (-0.64, -0.63, 1.25)], mats["glass"], chassis, 0.009)
    add_panel("aurelia-rear-glass", [(-0.68, 0.77, 0.96), (0.68, 0.77, 0.96), (0.54, 0.54, 1.17), (-0.54, 0.54, 1.17)], mats["glass"], chassis, 0.008)
    for side in (-1, 1):
        add_cube(f"aurelia-mirror-{side}", (0.16, 0.25, 0.09), mats["paint"], chassis, (side * 1.13, -0.79, 1.04), rot=(0.0, 0.1, side * 0.08), bevel=0.028)


def build_articulated_panels(mats, chassis):
    hood = new_empty("aurelia-hood", chassis, (0.0, -1.33, 0.78))
    add_cube("aurelia-hood-panel", (1.68, 1.26, 0.11), mats["paint"], hood, (0.0, -0.48, 0.0), bevel=0.045)
    add_cube("aurelia-hood-center-crease", (0.07, 1.04, 0.018), mats["paint_dark"], hood, (0.0, -0.49, 0.064), bevel=0.008)
    for side in (-1, 1):
        add_cube(f"aurelia-hood-vent-{side}", (0.24, 0.42, 0.028), mats["carbon"], hood, (side * 0.54, -0.28, 0.064), rot=(0.0, 0.0, side * 0.12), bevel=0.010)

    for side in (1, -1):
        tag = "l" if side > 0 else "r"
        pivot = new_empty(f"aurelia-door-{tag}", chassis, (side * 1.01, -0.32, 0.69))
        add_cube(f"aurelia-door-skin-{tag}", (0.075, 1.06, 0.48), mats["paint"], pivot, (0.0, 0.0, 0.0), bevel=0.035)
        add_cube(f"aurelia-door-card-{tag}", (0.078, 0.79, 0.27), mats["interior"], pivot, (side * 0.013, -0.04, -0.11), bevel=0.025)
        add_cube(f"aurelia-door-accent-{tag}", (0.085, 0.40, 0.025), mats["accent"], pivot, (side * 0.015, 0.01, 0.06), rot=(0.0, 0.0, side * 0.10), bevel=0.006)
        add_cube(f"aurelia-door-handle-{tag}", (0.09, 0.22, 0.035), mats["aluminum"], pivot, (side * 0.02, -0.16, 0.10), bevel=0.009)
        # Door glazing follows the same hinge pivot as the skin and interior card.
        add_panel(f"aurelia-door-glass-{tag}", [(side * 0.03, -0.43, 0.21), (side * 0.03, 0.40, 0.23), (side * 0.03, 0.30, 0.49), (side * 0.03, -0.32, 0.51)], mats["glass"], pivot, 0.005)

    hatch = new_empty("aurelia-hatch", chassis, (0.0, 1.48, 0.86))
    add_cube("aurelia-hatch-panel", (1.62, 0.70, 0.10), mats["paint"], hatch, (0.0, 0.36, 0.02), rot=(0.08, 0.0, 0.0), bevel=0.040)
    add_cube("aurelia-hatch-glass", (1.14, 0.30, 0.025), mats["glass"], hatch, (0.0, 0.20, 0.082), rot=(0.08, 0.0, 0.0), bevel=0.015)
    spoiler = new_empty("aurelia-rear-spoiler", chassis, (0.0, 2.34, 1.08))
    add_cube("aurelia-spoiler-wing", (1.66, 0.24, 0.075), mats["carbon"], spoiler, (0.0, 0.0, 0.0), rot=(0.10, 0.0, 0.0), bevel=0.025)
    for side in (-1, 1):
        add_cube(f"aurelia-spoiler-post-{side}", (0.055, 0.13, 0.18), mats["carbon"], spoiler, (side * 0.52, -0.02, -0.07), rot=(0.0, side * 0.12, 0.0), bevel=0.010)
        add_cube(f"aurelia-spoiler-endplate-{side}", (0.035, 0.29, 0.16), mats["carbon"], spoiler, (side * 0.81, 0.0, 0.02), bevel=0.010)


def build_cockpit(mats, chassis):
    cabin = new_empty("aurelia-cockpit", chassis, (0.0, 0.0, 0.0))
    add_cube("aurelia-floor", (1.50, 1.68, 0.08), mats["interior"], cabin, (0.0, 0.05, 0.30), bevel=0.025)
    for side in (-1, 1):
        seat_x = side * 0.42
        add_cube(f"aurelia-seat-base-{side}", (0.38, 0.54, 0.13), mats["leather"], cabin, (seat_x, 0.13, 0.48), bevel=0.060)
        add_cube(f"aurelia-seat-back-{side}", (0.40, 0.16, 0.66), mats["leather"], cabin, (seat_x, 0.38, 0.79), rot=(math.radians(-8), 0.0, 0.0), bevel=0.065)
        add_cube(f"aurelia-seat-shoulder-{side}", (0.47, 0.12, 0.11), mats["accent"], cabin, (seat_x, 0.31, 1.04), bevel=0.025)
        add_cube(f"aurelia-seat-bolster-{side}", (0.07, 0.48, 0.25), mats["leather"], cabin, (seat_x + side * 0.19, 0.13, 0.66), bevel=0.025)
    add_cube("aurelia-dashboard", (1.78, 0.24, 0.32), mats["interior"], cabin, (0.0, -0.72, 0.90), bevel=0.045)
    add_cube("aurelia-dashboard-display", (0.76, 0.035, 0.22), mats["glass"], cabin, (0.15, -0.86, 0.99), bevel=0.012)
    add_cube("aurelia-dashboard-display-glow", (0.52, 0.012, 0.04), mats["light"], cabin, (0.15, -0.881, 0.99), bevel=0.004)
    add_cube("aurelia-dashboard-center-vent", (0.52, 0.035, 0.055), mats["carbon"], cabin, (-0.12, -0.855, 0.91), bevel=0.014)
    add_cube("aurelia-dashboard-vent-trim", (0.47, 0.012, 0.012), mats["accent"], cabin, (-0.12, -0.877, 0.91), bevel=0.004)
    add_cube("aurelia-center-console", (0.32, 1.00, 0.20), mats["carbon"], cabin, (0.0, -0.08, 0.58), rot=(math.radians(-6), 0.0, 0.0), bevel=0.035)
    add_cube("aurelia-console-trim", (0.12, 0.66, 0.025), mats["accent"], cabin, (0.0, -0.09, 0.69), rot=(math.radians(-6), 0.0, 0.0), bevel=0.008)
    add_torus("aurelia-steering-wheel", 0.16, 0.022, mats["leather"], cabin, (0.43, -0.55, 0.92), rot=(0.0, math.pi / 2.0, 0.0))
    add_cylinder("aurelia-steering-hub", 0.055, 0.060, mats["accent"], cabin, (0.43, -0.55, 0.92), rot=(0.0, math.pi / 2.0, 0.0), vertices=20)
    for spoke, angle in enumerate((0.0, math.tau / 3.0, math.tau * 2.0 / 3.0)):
        add_cube(f"aurelia-steering-spoke-{spoke}", (0.025, 0.13, 0.018), mats["aluminum"], cabin, (0.43, -0.55 + math.cos(angle) * 0.07, 0.92 + math.sin(angle) * 0.07), rot=(angle, 0.0, 0.0), bevel=0.006)
    add_cube("aurelia-shifter", (0.13, 0.20, 0.16), mats["aluminum"], cabin, (0.0, -0.08, 0.81), bevel=0.025)


def build_underbody(mats, chassis):
    add_cube("aurelia-undertray-front", (1.42, 1.20, 0.07), mats["undertray"], chassis, (0.0, -0.88, 0.20), bevel=0.025)
    add_cube("aurelia-battery-tunnel", (0.48, 2.28, 0.16), mats["undertray"], chassis, (0.0, 0.28, 0.21), bevel=0.035)
    add_cube("aurelia-undertray-rear", (1.48, 0.88, 0.07), mats["undertray"], chassis, (0.0, 1.55, 0.20), bevel=0.025)
    add_cube("aurelia-front-e-drive", (0.58, 0.48, 0.18), mats["undertray"], chassis, (0.0, -1.08, 0.23), bevel=0.026)
    add_cube("aurelia-front-e-drive-cap", (0.42, 0.28, 0.045), mats["heat"], chassis, (0.0, -1.08, 0.34), bevel=0.012)
    for side in (-1, 1):
        add_beam(f"aurelia-front-lower-arm-{side}", (side * 0.10, -1.38, 0.27), (side * 0.86, -1.42, 0.39), 0.035, mats["aluminum"], chassis)
        add_beam(f"aurelia-front-upper-arm-{side}", (side * 0.18, -1.48, 0.35), (side * 0.80, -1.40, 0.52), 0.028, mats["aluminum"], chassis)
        add_cylinder(f"aurelia-front-spring-{side}", 0.055, 0.26, mats["brake"], chassis, (side * 0.78, -1.42, 0.51), vertices=16)
        add_cube(f"aurelia-exhaust-heat-shield-{side}", (0.38, 0.72, 0.035), mats["heat"], chassis, (side * 0.53, 1.43, 0.29), bevel=0.02)
        add_beam(f"aurelia-rear-lower-arm-{side}", (side * 0.10, 1.34, 0.27), (side * 0.86, 1.42, 0.39), 0.035, mats["aluminum"], chassis)
        add_beam(f"aurelia-rear-upper-arm-{side}", (side * 0.18, 1.58, 0.35), (side * 0.82, 1.47, 0.53), 0.028, mats["aluminum"], chassis)
        add_cylinder(f"aurelia-rear-spring-{side}", 0.055, 0.26, mats["brake"], chassis, (side * 0.78, 1.47, 0.51), vertices=16)
    for side in (-1, 1):
        add_cylinder(f"aurelia-exhaust-tip-{side}", 0.095, 0.22, mats["aluminum"], chassis, (side * 0.59, 2.30, 0.38), rot=(math.pi / 2.0, 0.0, 0.0), vertices=24, bevel=0.012)
        add_cylinder(f"aurelia-exhaust-dark-{side}", 0.065, 0.225, mats["carbon"], chassis, (side * 0.59, 2.31, 0.38), rot=(math.pi / 2.0, 0.0, 0.0), vertices=20)
    for i in range(5):
        y = 1.82 + i * 0.11
        add_cube(f"aurelia-diffuser-fin-{i}", (0.045, 0.08, 0.26), mats["carbon"], chassis, ((i - 2) * 0.30, y, 0.30), bevel=0.008)


def build_lamps(mats, chassis):
    for side in (-1, 1):
        add_cube(f"aurelia-headlamp-{side}", (0.38, 0.035, 0.055), mats["light"], chassis, (side * 0.58, -2.28, 0.76), rot=(0.0, side * 0.15, side * 0.07), bevel=0.012)
        add_cube(f"aurelia-tail-lamp-{side}", (0.50, 0.035, 0.055), mats["tail"], chassis, (side * 0.54, 2.29, 0.76), bevel=0.012)
    add_cube("aurelia-tail-light-bar", (0.74, 0.03, 0.036), mats["tail"], chassis, (0.0, 2.31, 0.75), bevel=0.008)


def build_wheel(mats, chassis, side, front):
    tag = ("f" if front else "r") + ("l" if side > 0 else "r")
    y = -1.42 if front else 1.38
    z = 0.43
    pivot = new_empty(f"aurelia-wheel-{tag}", chassis, (side * 1.04, y, z))
    tire_radius = 0.36 if front else 0.39
    add_torus(f"aurelia-tire-{tag}", tire_radius - 0.065, 0.075, mats["tire"], pivot, rot=(0.0, math.pi / 2.0, 0.0))
    add_cylinder(f"aurelia-rim-barrel-{tag}", tire_radius * 0.78, 0.16, mats["carbon"], pivot, rot=(0.0, math.pi / 2.0, 0.0), vertices=32)
    add_cylinder(f"aurelia-brake-disc-{tag}", tire_radius * 0.69, 0.035, mats["aluminum"], pivot, loc=(side * 0.095, 0.0, 0.0), rot=(0.0, math.pi / 2.0, 0.0), vertices=32)
    add_cylinder(f"aurelia-brake-caliper-{tag}", 0.10, 0.055, mats["brake"], pivot, loc=(side * 0.12, -0.15, 0.04), rot=(0.0, math.pi / 2.0, 0.0), vertices=20)
    for spoke in range(5):
        angle = math.tau * spoke / 5.0 + 0.14
        y_spoke = math.cos(angle) * tire_radius * 0.40
        z_spoke = math.sin(angle) * tire_radius * 0.40
        add_cube(f"aurelia-spoke-{tag}-{spoke}", (0.055, tire_radius * 0.70, 0.045), mats["aluminum"], pivot, loc=(side * 0.13, y_spoke, z_spoke), rot=(angle, 0.0, 0.0), bevel=0.018)
    add_cylinder(f"aurelia-wheel-hub-{tag}", 0.075, 0.075, mats["aluminum"], pivot, loc=(side * 0.15, 0.0, 0.0), rot=(0.0, math.pi / 2.0, 0.0), vertices=24, bevel=0.008)


def add_clip(obj, name, index, values, frame_end=30):
    action = bpy.data.actions.new(name)
    obj.animation_data_create()
    obj.animation_data.action = action
    fcurve = action.fcurve_ensure_for_datablock(obj, "rotation_euler", index=index)
    for frame, value in values:
        fcurve.keyframe_points.insert(frame, value)
    fcurve.update()
    action.frame_start = 1
    action.frame_end = frame_end
    return action


def build_animations(chassis):
    door_l = bpy.data.objects["aurelia-door-l"]
    door_r = bpy.data.objects["aurelia-door-r"]
    hood = bpy.data.objects["aurelia-hood"]
    hatch = bpy.data.objects["aurelia-hatch"]
    spoiler = bpy.data.objects["aurelia-rear-spoiler"]
    wheel = bpy.data.objects["aurelia-wheel-fl"]
    add_clip(door_l, "Aurelia_DoorL_Open", 2, [(1, 0.0), (15, 0.48), (30, 0.82)])
    add_clip(door_r, "Aurelia_DoorR_Open", 2, [(1, 0.0), (15, -0.48), (30, -0.82)])
    add_clip(hood, "Aurelia_Hood_Open", 0, [(1, 0.0), (15, -0.28), (30, -0.52)])
    add_clip(hatch, "Aurelia_Hatch_Open", 0, [(1, 0.0), (15, 0.28), (30, 0.52)])
    add_clip(spoiler, "Aurelia_Spoiler_Deploy", 0, [(1, 0.0), (15, -0.12), (30, -0.25)])
    add_clip(wheel, "Aurelia_Wheel_Spin", 0, [(1, 0.0), (30, math.tau * 2.0)])
    add_clip(chassis, "Aurelia_Showroom_Idle", 2, [(1, 0.0), (60, 0.025), (120, 0.0)], frame_end=120)


def export_scene(chassis):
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
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        mesh.calc_loop_triangles()
        triangles += len(mesh.loop_triangles)
        evaluated.to_mesh_clear()
    digest = hashlib.sha256(open(GLB_OUT, "rb").read()).hexdigest()
    bounds = [Vector((float("inf"),) * 3), Vector((float("-inf"),) * 3)]
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            point = obj.matrix_world @ Vector(corner)
            bounds[0].x = min(bounds[0].x, point.x)
            bounds[0].y = min(bounds[0].y, point.y)
            bounds[0].z = min(bounds[0].z, point.z)
            bounds[1].x = max(bounds[1].x, point.x)
            bounds[1].y = max(bounds[1].y, point.y)
            bounds[1].z = max(bounds[1].z, point.z)
    evidence = {
        "sha256": digest,
        "bytes": os.path.getsize(GLB_OUT),
        "triangles": triangles,
        "nodes": len(bpy.data.objects),
        "meshes": sum(1 for obj in bpy.data.objects if obj.type == "MESH"),
        "clips": [action.name for action in bpy.data.actions if action.name.startswith("Aurelia_")],
        "bounds_min": [round(v, 5) for v in bounds[0]],
        "bounds_max": [round(v, 5) for v in bounds[1]],
        "blender": bpy.app.version_string,
        "glb": GLB_OUT,
    }
    with open(EVIDENCE_OUT, "w", encoding="utf-8") as handle:
        json.dump(evidence, handle, indent=2)
    print("AURELIA_BUILD " + json.dumps(evidence, sort_keys=True))


def build_aurelia():
    clear_scene()
    mats = materials()
    root = new_empty("aurelia-root")
    chassis = new_empty("aurelia-chassis", root)
    build_body(mats, chassis)
    build_glazing_and_trim(mats, chassis)
    build_articulated_panels(mats, chassis)
    build_cockpit(mats, chassis)
    build_underbody(mats, chassis)
    build_lamps(mats, chassis)
    for side in (-1, 1):
        build_wheel(mats, chassis, side, True)
        build_wheel(mats, chassis, side, False)
    build_animations(chassis)
    export_scene(chassis)


build_aurelia()
