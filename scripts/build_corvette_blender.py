"""
Generate the articulated 2024 Chevrolet Corvette E-Ray hardtop convertible.

Set CORVETTE_BUILD_DIR to render or review a candidate outside the live asset path.

Blender coordinates:
  1 unit = 1 m | Ground = Z 0.0 | Front = -Y | Rear = +Y | Driver Left = +X
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
BUILD_DIR = os.environ.get("CORVETTE_BUILD_DIR")
ART_DIR = os.path.abspath(BUILD_DIR) if BUILD_DIR else os.path.join(REPO_ROOT, "art_src", "corvette")
MODEL_DIR = ART_DIR if BUILD_DIR else os.path.join(REPO_ROOT, "public", "models")
GLB_OUT = os.path.join(MODEL_DIR, "corvette-eray.glb")
BLEND_OUT = os.path.join(ART_DIR, "corvette-eray.blend")
IMG_DIR = os.path.join(ART_DIR, "textures")

os.makedirs(ART_DIR, exist_ok=True)
os.makedirs(IMG_DIR, exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)

PANEL_BODY = 0
PANEL_HOOD = 1
PANEL_DOOR = 2
PANEL_REAR_HATCH = 3
PANEL_CABIN_OPENING = 4


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def set_bsdf(bsdf, name: str, value):
    sock = bsdf.inputs.get(name)
    if sock is not None:
        sock.default_value = value


def make_pbr_mat(
    name: str,
    rgba,
    metallic=0.0,
    roughness=0.4,
    coat=0.0,
    coat_rough=0.08,
    alpha=1.0,
    emissive=None,
    emissive_strength=0.0,
    specular_level=None,
):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    tree = mat.node_tree
    bsdf = next((node for node in tree.nodes if node.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
        output = tree.nodes.new("ShaderNodeOutputMaterial")
        tree.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    set_bsdf(bsdf, "Base Color", rgba)
    set_bsdf(bsdf, "Metallic", metallic)
    set_bsdf(bsdf, "Roughness", roughness)
    set_bsdf(bsdf, "Coat Weight", coat)
    set_bsdf(bsdf, "Coat Roughness", coat_rough)
    set_bsdf(bsdf, "Alpha", alpha)
    spec = specular_level if specular_level is not None else (0.35 if alpha < 0.999 else 0.50)
    set_bsdf(bsdf, "Specular IOR Level", spec)
    if alpha < 0.999:
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        elif hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
        if hasattr(mat, "show_transparent_back"):
            mat.show_transparent_back = False
        mat.use_backface_culling = False
    if emissive is not None:
        set_bsdf(bsdf, "Emission Color", emissive)
        set_bsdf(bsdf, "Emission Strength", emissive_strength)
    return mat


def create_rotor_texture(filepath: str):
    size = 256
    img = bpy.data.images.new("T_Corvette_Rotor", width=size, height=size)
    pixels = [0.0] * (size * size * 4)
    cx = cy = size * 0.5
    for y in range(size):
        dy = y - cy
        for x in range(size):
            dx = x - cx
            r = math.hypot(dx, dy)
            idx = (y * size + x) * 4
            if r < 42:
                val = 0.13
            elif r < 122:
                val = 0.34 + (0.03 if int(r) % 5 == 0 else 0.0)
                for i in range(12):
                    ba = (i / 12.0) * math.tau
                    for k in range(3):
                        rr = 58 + k * 21
                        aa = ba + k * 0.14
                        if math.hypot(dx - math.cos(aa) * rr, dy - math.sin(aa) * rr) < 3.0:
                            val = 0.06
                            break
            else:
                val = 0.22
            pixels[idx] = val
            pixels[idx + 1] = val * 1.02
            pixels[idx + 2] = val * 1.05
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    return img


def create_honeycomb_texture(filepath: str):
    size = 256
    img = bpy.data.images.new("T_Corvette_Grille", width=size, height=size)
    pixels = [0.0] * (size * size * 4)
    freq = 16.0 * math.tau / size
    for y in range(size):
        for x in range(size):
            u = x * freq
            v = y * freq
            g1 = abs(math.sin(u + v * 0.58))
            g2 = abs(math.sin(u - v * 0.58))
            g3 = abs(math.sin(v * 1.16))
            is_bar = (g1 < 0.28) or (g2 < 0.28) or (g3 < 0.26)
            val = 0.220 if is_bar else 0.012
            idx = (y * size + x) * 4
            pixels[idx] = val
            pixels[idx + 1] = val * 1.03
            pixels[idx + 2] = val * 1.08
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    return img


def attach_image_texture(mat, img, colorspace="sRGB"):
    nt = mat.node_tree
    bsdf = next(node for node in nt.nodes if node.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    img.colorspace_settings.name = colorspace
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])


def create_materials():
    mats = {
        "paint": make_pbr_mat(
            "corvette-riptide-blue-metallic",
            (0.009, 0.130, 0.720, 1.0),
            metallic=0.55,
            roughness=0.18,
            coat=1.0,
            coat_rough=0.05,
        ),
        "carbon": make_pbr_mat(
            "corvette-carbon-flash-black",
            (0.005, 0.006, 0.009, 1.0),
            metallic=0.02,
            roughness=0.62,
            coat=0.0,
            coat_rough=0.50,
            specular_level=0.14,
        ),
        "satin_trim": make_pbr_mat(
            "corvette-satin-graphite-trim",
            (0.14, 0.16, 0.19, 1.0),
            metallic=0.45,
            roughness=0.30,
        ),
        "matte_dark": make_pbr_mat(
            "corvette-underbody-matte",
            (0.004, 0.005, 0.007, 1.0),
            metallic=0.04,
            roughness=0.84,
            specular_level=0.12,
        ),
        "undertray": make_pbr_mat(
            "corvette-undertray-molded-graphite",
            (0.016, 0.021, 0.027, 1.0),
            metallic=0.12,
            roughness=0.70,
            specular_level=0.27,
        ),
        "heat_shield": make_pbr_mat(
            "corvette-underbody-heat-shield",
            (0.23, 0.218, 0.201, 1.0),
            metallic=0.74,
            roughness=0.49,
        ),
        "axle_casting": make_pbr_mat(
            "corvette-underbody-cast-aluminum",
            (0.21, 0.238, 0.26, 1.0),
            metallic=0.68,
            roughness=0.47,
        ),
        "grille": make_pbr_mat(
            "corvette-honeycomb-grille",
            (0.14, 0.15, 0.17, 1.0),
            metallic=0.45,
            roughness=0.38,
        ),
        "glass": make_pbr_mat(
            "corvette-tinted-glass",
            (0.012, 0.022, 0.038, 1.0),
            metallic=0.0,
            roughness=0.04,
            coat=0.80,
            coat_rough=0.04,
            alpha=0.58,
            specular_level=0.58,
        ),
        "silver_wheel": make_pbr_mat(
            "corvette-eray-forged-silver",
            (0.96, 0.97, 1.0, 1.0),
            metallic=0.58,
            roughness=0.20,
            coat=0.65,
            coat_rough=0.06,
        ),
        "tire": make_pbr_mat(
            "corvette-michelin-rubber",
            (0.020, 0.022, 0.026, 1.0),
            metallic=0.02,
            roughness=0.85,
        ),
        "rotor": make_pbr_mat(
            "corvette-ceramic-rotor",
            (0.28, 0.30, 0.34, 1.0),
            metallic=0.55,
            roughness=0.42,
        ),
        "caliper": make_pbr_mat(
            "corvette-caliper-red",
            (0.58, 0.014, 0.032, 1.0),
            metallic=0.35,
            roughness=0.22,
            coat=0.92,
        ),
        "exhaust": make_pbr_mat(
            "corvette-stainless-exhaust",
            (0.78, 0.82, 0.88, 1.0),
            metallic=0.95,
            roughness=0.11,
        ),
        "tension_blue": make_pbr_mat(
            "corvette-tension-blue-leather",
            (0.020, 0.16, 0.54, 1.0),
            metallic=0.05,
            roughness=0.46,
        ),
        "interior": make_pbr_mat(
            "corvette-interior-charcoal",
            (0.020, 0.023, 0.030, 1.0),
            metallic=0.06,
            roughness=0.68,
        ),
        "dash_glow": make_pbr_mat(
            "corvette-digital-cluster",
            (0.02, 0.14, 0.32, 1.0),
            roughness=0.22,
            emissive=(0.08, 0.56, 1.0, 1.0),
            emissive_strength=1.2,
        ),
        "engine_red": make_pbr_mat(
            "corvette-lt2-red-manifold",
            (0.58, 0.022, 0.036, 1.0),
            metallic=0.28,
            roughness=0.36,
        ),
        "engine_alloy": make_pbr_mat(
            "corvette-lt2-alloy",
            (0.46, 0.50, 0.56, 1.0),
            metallic=0.78,
            roughness=0.28,
        ),
        "hl_housing": make_pbr_mat(
            "corvette-headlight-smoked",
            (0.018, 0.022, 0.032, 1.0),
            metallic=0.35,
            roughness=0.06,
            coat=1.0,
        ),
        "hl_led": make_pbr_mat(
            "corvette-led-drl",
            (0.90, 0.95, 1.0, 1.0),
            roughness=0.14,
            emissive=(0.86, 0.94, 1.0, 1.0),
            emissive_strength=0.34,
        ),
        "tl_red": make_pbr_mat(
            "corvette-taillight-ruby",
            (0.45, 0.004, 0.010, 1.0),
            roughness=0.12,
            emissive=(0.88, 0.0, 0.004, 1.0),
            emissive_strength=0.72,
        ),
        "tl_clear": make_pbr_mat(
            "corvette-taillight-clear",
            (0.75, 0.80, 0.88, 1.0),
            roughness=0.14,
            emissive=(0.88, 0.92, 1.0, 1.0),
            emissive_strength=0.50,
        ),
        "emblem_red": make_pbr_mat("corvette-emblem-red", (0.68, 0.02, 0.04, 1.0), metallic=0.5, roughness=0.25),
        "emblem_silver": make_pbr_mat("corvette-emblem-silver", (0.78, 0.82, 0.88, 1.0), metallic=0.85, roughness=0.2),
    }
    rotor_img = create_rotor_texture(os.path.join(IMG_DIR, "rotor.png"))
    attach_image_texture(mats["rotor"], rotor_img, "sRGB")
    grille_img = create_honeycomb_texture(os.path.join(IMG_DIR, "grille_hex.png"))
    attach_image_texture(mats["grille"], grille_img, "sRGB")
    return mats


def new_empty(name: str, parent=None, loc=(0.0, 0.0, 0.0)):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.08
    obj.location = loc
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def finalize_bmesh_object(
    name: str,
    bm: bmesh.types.BMesh,
    mat,
    parent=None,
    loc=(0.0, 0.0, 0.0),
    rot=(0.0, 0.0, 0.0),
    smooth=True,
    subsurf_levels=0,
    solidify_thickness=0.0,
    solidify_offset=-1.0,
    bevel_width=0.0,
    bevel_segs=2,
    weighted_normal=False,
    sharp_angle_deg=35.0,
    uv_box_project=False,
    recalc_normals=True,
):
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if uv_box_project:
        uv_layer = bm.loops.layers.uv.verify()
        for f in bm.faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                co = loop.vert.co
                if az >= ax and az >= ay:
                    loop[uv_layer].uv = (co.x * 2.0 + 0.5, co.y * 2.0 + 0.5)
                elif ax >= ay and ax >= az:
                    loop[uv_layer].uv = (co.y * 2.0 + 0.5, co.z * 2.0 + 0.5)
                else:
                    loop[uv_layer].uv = (co.x * 2.0 + 0.5, co.z * 2.0 + 0.5)

    me = bpy.data.meshes.new(f"M_{name}")
    bm.to_mesh(me)
    bm.free()

    for p in me.polygons:
        p.use_smooth = smooth

    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = rot
    me.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent

    if subsurf_levels > 0:
        sub = obj.modifiers.new("Subsurf", "SUBSURF")
        sub.levels = subsurf_levels
        sub.render_levels = subsurf_levels
    if solidify_thickness > 0.0:
        sol = obj.modifiers.new("Solidify", "SOLIDIFY")
        sol.thickness = solidify_thickness
        sol.offset = solidify_offset
        sol.use_rim = True
    if bevel_width > 0.0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = bevel_width
        bev.segments = bevel_segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(sharp_angle_deg)
        bev.use_clamp_overlap = True
    if weighted_normal:
        wn = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        wn.mode = "FACE_AREA"
        wn.keep_sharp = True
        wn.weight = 50
    return obj


def make_box(name, size_xyz, mat, parent, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.008, bevel_segs=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size_xyz, verts=bm.verts[:])
    return finalize_bmesh_object(
        name, bm, mat, parent=parent, loc=loc, rot=rot, smooth=True,
        bevel_width=bevel, bevel_segs=bevel_segs, weighted_normal=bevel > 0.0,
    )


def build_grid_bmesh(grid_pts):
    bm = bmesh.new()
    nu = len(grid_pts)
    nv = len(grid_pts[0])
    verts = [[bm.verts.new(grid_pts[u][v]) for v in range(nv)] for u in range(nu)]
    for u in range(nu - 1):
        for v in range(nv - 1):
            bm.faces.new((verts[u][v], verts[u + 1][v], verts[u + 1][v + 1], verts[u][v + 1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def make_mirrored_shell(name, grid_pts, mat, parent, subsurf=2, solidify=0.02, weld_center=True, offset=-1.0, bevel=0.0, weighted_normal=False, uv_box_project=False):
    bm = build_grid_bmesh(grid_pts)
    obj = finalize_bmesh_object(
        name, bm, mat, parent=parent, subsurf_levels=subsurf, solidify_thickness=solidify,
        solidify_offset=offset, bevel_width=bevel, weighted_normal=weighted_normal, uv_box_project=uv_box_project,
    )
    mir = obj.modifiers.new("Mirror", "MIRROR")
    mir.use_axis = (True, False, False)
    mir.use_clip = weld_center
    mir.use_mirror_merge = weld_center
    obj.modifiers.move(len(obj.modifiers) - 1, 0)
    return obj


def nose_sweep_offset(x_abs: float) -> float:
    frac = min(1.0, max(0.0, x_abs / 0.96))
    return (frac ** 1.12) * 0.255


def front_nose_y(x_abs: float) -> float:
    return -2.36 + nose_sweep_offset(x_abs)


def tail_sweep_offset(x_abs: float) -> float:
    frac = min(1.0, max(0.0, x_abs / 0.96))
    return -(frac ** 1.40) * 0.195


def rear_wall_y(x_abs: float, zv: float) -> float:
    yt = 2.255 + tail_sweep_offset(x_abs) * 0.92
    corner_t = max(0.0, (x_abs - 0.86) / 0.10)
    yt -= 0.027 * corner_t ** 2
    brow = (zv - 0.68) * 0.06 if zv >= 0.68 else 0.0
    plate_inset = -0.048 if (x_abs < 0.24 and 0.48 <= zv <= 0.65) else 0.0
    z_vent_bot = 0.500 if x_abs >= 0.62 else 0.525
    if 0.52 <= x_abs <= 0.88 and z_vent_bot <= zv <= 0.630:
        vent_inset = -0.022
    else:
        vent_inset = 0.0
    return yt + brow + plate_inset + vent_inset


Y_STATIONS = [
    -2.36,  # 0: authentic taut C8 overhang beak ahead of brought-forward intakes & splitter
    -2.25,  # 1: nose cheek taper
    -2.12,  # 2: bumper bridge
    -2.02,  # 3: HOOD FRONT SEAM
    -1.88,  # 4: hood front slope
    -1.74,  # 5: fender lead / headlight rear
    -1.688, # 6: front wheel arch leading edge (z=0.34 centerline)
    -1.50,  # 7: front arch rise
    -1.36,  # 8: front arch top-lead
    -1.29,  # 9: front axle center
    -1.22,  # 10: front arch top-trail
    -1.06,  # 11: front arch descend
    -0.91,  # 12: front arch end
    -0.80,  # 13: HOOD REAR SEAM / COWL FRONT
    -0.65,  # 14: COWL PLENUM DECK / DOOR FRONT
    -0.45,  # 15: front door 1 (uniform spacing -> smooth reflections)
    -0.25,  # 16: front door 2
    -0.05,  # 17: mid door
     0.15,  # 18: rear door approach
     0.35,  # 19: DOOR REAR SEAM / INTAKE RECESS FRONT
     0.47,  # 20: SCOOP CAVITY POCKET
     0.60,  # 21: QUARTER INTAKE CRISP LIP
     0.88,  # 22: nacelle buttress crest
     1.04,  # 23: rear wheel arch start
     1.18,  # 24: rear arch rise
     1.35,  # 25: rear arch top-lead
     1.433, # 26: rear axle center
     1.52,  # 27: rear arch top-trail
     1.70,  # 28: rear arch descend
     1.86,  # 29: rear arch end
     2.04,  # 30: REAR HATCH REAR SEAM
     2.18,  # 31: rear quarter chiseled corner
     2.27,  # 32: tail trailing edge
]


def eval_station_profile(y: float):
    def arch_z(yv, cy, cz, r):
        dy = yv - cy
        return cz + math.sqrt(max(0.0, r * r - dy * dy)) if abs(dy) <= r else None

    fa = arch_z(y, -1.29, 0.34, 0.398)
    ra = arch_z(y, 1.433, 0.362, 0.432)

    if y < -1.72:
        t = max(0.0, (y - (-2.36)) / 0.64)
        x_max = 0.77 + (t ** 0.72) * 0.220
    elif y < -0.78:
        t = (y - (-1.72)) / 0.94
        x_max = 0.990 - (t * 0.045)
    elif y < 0.36:
        t = (y - (-0.78)) / 1.14
        x_max = 0.945 - (t ** 1.10) * 0.007
    elif y < 0.70:
        t = (y - 0.36) / 0.34
        x_max = 0.938 + (t ** 0.90) * 0.107
    elif y < 1.85:
        t = (y - 0.70) / 1.15
        x_max = 1.045 - (t ** 1.25) * 0.025
    else:
        t = (y - 1.85) / 0.42
        x_max = 1.020 - (t ** 1.05) * 0.028

    if y < -1.65:
        t = max(0.0, (y - (-2.36)) / 0.71)
        z_crest = 0.435 + (t ** 0.74) * 0.320
    elif y < -0.78:
        t = (y - (-1.65)) / 0.87
        z_crest = 0.745 + (t ** 0.80) * 0.075
    elif y < 0.40:
        t = (y - (-0.78)) / 1.18
        z_crest = 0.820 + (t ** 1.00) * 0.045
    elif y < 1.85:
        t = (y - 0.40) / 1.45
        z_crest = 0.863 + t * 0.023
    else:
        t = (y - 1.85) / 0.42
        z_crest = 0.886 - t * 0.010

    if fa is not None:
        z_low = fa
        x_edge = x_max
        x_lip = x_max - 0.058
    elif ra is not None:
        z_low = ra
        x_edge = x_max
        x_lip = x_max - 0.135
    elif y < -1.68:
        z_low = 0.136
        x_edge = x_max * 0.99
        x_lip = x_edge - 0.024
    elif y > 1.85:
        t = (y - 1.85) / 0.42
        z_low = 0.305 + t * 0.070
        x_edge = x_max * (0.965 - 0.012 * t)
        x_lip = x_edge - 0.055
    else:
        z_low = 0.155
        x_edge = x_max * 0.96
        x_lip = x_edge - 0.070

    nose_sweep = ((-1.72 - y) / 0.64) * 0.255 if y < -1.72 else 0.0
    rear_sweep = -((y - 1.96) / 0.31) * 0.145 if y > 1.96 else 0.0

    # Deep sweeping concave door cove starting right behind front wheel arch (-0.85) into full < scoop (0.46)
    door_cove = 0.0
    if -0.85 < y <= 0.74:
        if y <= 0.34:
            s = (y - (-0.85)) / 1.19
            door_cove = 0.078 * (s * s * (3.0 - 2.0 * s))
        else:
            s = 1.0 - (y - 0.34) / 0.40
            door_cove = 0.078 * (s * s * (3.0 - 2.0 * s))
    if 0.28 < y < 0.72:
        s_p = math.sin(((y - 0.28) / 0.44) * math.pi)
        door_cove = max(door_cove, 0.148 * s_p)

    if y <= -0.60:
        t = min(1.0, (y - (-2.36)) / 1.56)
        # Sculpted C8 hood slope with sharp outer fender ridges & center V-channel to nose emblem
        z_center = 0.404 + (t ** 1.02) * 0.324
        x_out_ridge = min(x_edge * 0.84, 0.80 * (0.62 + 0.38 * t))
        x_in_ridge = min(x_out_ridge - 0.08, 0.66 * (0.56 + 0.44 * t))
        z_out_ridge = z_crest * 0.58 + z_center * 0.42 + 0.014
        z_in_ridge = z_crest * 0.18 + z_center * 0.82 + 0.005
        x_hood_edge = x_in_ridge * 0.72
        z_hood_edge = z_center + 0.017
    elif y < 0.44:
        x_out_ridge = 0.75
        z_out_ridge = z_crest + 0.020
        x_in_ridge = 0.69
        z_in_ridge = z_crest + 0.016
        x_hood_edge = 0.62
        z_hood_edge = 0.42
        z_center = 0.26
    elif y < 2.04:
        t = (y - 0.44) / 1.60
        buttress = max(0.0, 1.0 - (t ** 0.85)) * 0.235
        x_out_ridge = 0.68 - t * 0.12
        x_in_ridge = 0.48 - t * 0.08
        z_nacelle = 0.905 + buttress
        z_out_ridge = z_nacelle
        z_in_ridge = z_nacelle - 0.004
        x_hood_edge = 0.40 - t * 0.075
        z_hood_edge = 0.880 + math.sin(t * math.pi) * 0.013
        z_center = 0.891 + math.sin(t * math.pi) * 0.013
    else:
        t = (y - 2.04) / 0.23
        x_out_ridge = 0.60 - t * 0.04
        x_in_ridge = 0.40 - t * 0.02
        z_out_ridge = 0.905 - t * 0.010
        z_in_ridge = 0.898 - t * 0.010
        x_hood_edge = 0.32
        z_hood_edge = 0.885 - t * 0.010
        z_center = 0.887 - t * 0.010

    def y_at(x_val):
        frac = min(1.0, max(0.0, x_val / 0.96))
        return y + (frac ** 1.12) * (nose_sweep + rear_sweep)

    z_f1 = z_low + (z_crest - z_low) * 0.28
    z_f2 = z_low + (z_crest - z_low) * 0.66

    pts = [
        (x_lip, y_at(x_lip), z_low if (fa or ra) else z_low - 0.008),
        (x_edge - door_cove * 0.30, y_at(x_edge), z_low if (fa or ra) else z_low + 0.016),
        (x_max - door_cove, y_at(x_max), z_f1),
        (x_max * 0.97 - door_cove * 0.32, y_at(x_max * 0.97), z_f2),
        (x_max * 0.93, y_at(x_max * 0.93), z_crest),
        (x_out_ridge, y_at(x_out_ridge), z_out_ridge),
        (x_in_ridge, y_at(x_in_ridge), z_in_ridge),
        (x_hood_edge, y_at(x_hood_edge), z_hood_edge),
        (0.0, y, z_center),
    ]
    if y < -2.30:
        # Unified front_nose_y(x) Class-A front bumper corner -> 0 tunnel overbite, 0 detached cheek skirts!
        nose_pts = [
            (0.72, 0.028, 0.140), (0.78, 0.025, 0.160), (0.80, 0.015, 0.275), (0.75, 0.008, 0.388),
            (0.60, 0.005, 0.432), (0.44, 0.004, 0.420), (0.30, 0.002, 0.414), (0.15, 0.001, 0.410), (0.0, 0.0, 0.406),
        ]
        for idx_n, (nx_val, ny_off, nz_val) in enumerate(nose_pts):
            pts[idx_n] = (nx_val, front_nose_y(nx_val) + ny_off, nz_val)
    elif y > 2.24:
        # Progressive lower rear tuck (-85mm into diffuser) + softly curved outer quarter corners!
        tail_pts = [
            (0.846, -0.084, 0.346), (0.925, -0.028, 0.418), (0.950, 0.0, 0.545), (0.940, 0.0, 0.720),
            (0.895, 0.0, 0.880), (0.60, 0.0, 0.875), (0.40, 0.0, 0.865), (0.24, 0.0, 0.854), (0.0, 0.0, 0.848),
        ]
        for idx_t, (tx_val, ty_tuck, tz_val) in enumerate(tail_pts):
            pts[idx_t] = (tx_val, 2.241 + tail_sweep_offset(tx_val) * 0.92 + ty_tuck, tz_val)
    return pts


def create_master_cage_with_panel_ids(mats):
    grid = [eval_station_profile(y) for y in Y_STATIONS]
    nu = len(grid)
    nv = len(grid[0])

    bm = bmesh.new()
    verts = [[bm.verts.new(grid[u][v]) for v in range(nv)] for u in range(nu)]
    face_uv = {}

    for u in range(nu - 1):
        for v in range(nv - 1):
            f = bm.faces.new((verts[u][v], verts[u + 1][v], verts[u + 1][v + 1], verts[u][v + 1]))
            if 3 <= u < 13 and v >= 6:
                f.material_index = PANEL_HOOD
            elif 14 <= u < 19 and v >= 1:
                # The painted belt rail belongs to the door. Keep the inner cage faces
                # for surface evaluation, but let the modeled cabin close the opening.
                f.material_index = PANEL_DOOR if v <= 4 else PANEL_CABIN_OPENING
            elif 20 <= u < 30 and v >= (7 if u < 22 or u > 28 else 5):
                # The storage opening flares around the rigid roof and tapers at the nacelles and hinge.
                f.material_index = PANEL_REAR_HATCH
            else:
                f.material_index = PANEL_BODY
            face_uv[f] = (u, v)

    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    # Keep analytic grid winding (+X, +Z outward) untouched so Subsurf + Solidify are 100% consistent!

    # ZERO crease across material_index boundaries -> seamless C2 flow with zero hood corner dimples & zero door step!
    crease = bm.edges.layers.float.verify()
    for e in bm.edges:
        if len(e.link_faces) == 2:
            f0, f1 = e.link_faces[0], e.link_faces[1]
            uv0 = face_uv.get(f0, (-1, -1))
            uv1 = face_uv.get(f1, (-1, -1))
            if {uv0[1], uv1[1]} == {4, 5}:
                e[crease] = 1.0
            elif {uv0[1], uv1[1]} in ({5, 6}, {6, 7}) and (uv0[0] <= 12 or uv0[0] >= 19):
                e[crease] = 0.96
            elif {uv0[1], uv1[1]} == {3, 4} and (uv0[0] <= 12 or uv0[0] >= 19):
                e[crease] = 0.94
            elif {uv0[1], uv1[1]} == {2, 3} and (13 <= uv0[0] <= 20):
                e[crease] = 0.95
            elif {uv0[1], uv1[1]} == {1, 2}:
                e[crease] = 0.94
            elif {uv0[1], uv1[1]} == {0, 1} and (6 <= uv0[0] <= 12 or 23 <= uv0[0] <= 29):
                e[crease] = 0.92
            elif {uv0[0], uv1[0]} == {14, 15} and uv0[1] >= 6:
                e[crease] = 0.88
        c_mid = (e.verts[0].co + e.verts[1].co) * 0.5
        if c_mid.y < -2.18 and 0.25 < c_mid.z < 0.40:
            e[crease] = max(e[crease], 0.96)
        elif c_mid.y > 2.15 and c_mid.z > 0.72:
            e[crease] = max(e[crease], 0.96)

    me = bpy.data.meshes.new("M_Temp_Corvette_Master")
    bm.to_mesh(me)
    bm.free()
    for _ in range(PANEL_CABIN_OPENING + 1):
        me.materials.append(mats["paint"])
    for p in me.polygons:
        p.use_smooth = True

    obj = bpy.data.objects.new("Temp_Corvette_Master", me)
    bpy.context.scene.collection.objects.link(obj)
    mir = obj.modifiers.new("Mirror", "MIRROR")
    mir.use_axis = (True, False, False)
    mir.use_clip = True
    mir.use_mirror_merge = True
    sub = obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    return obj


def extract_panel_by_id(
    master_obj,
    master_bvh: BVHTree,
    name: str,
    panel_ids,
    side_filter,
    mat_list,
    parent,
    pivot_loc=(0, 0, 0),
    solidify=0.012,
):
    deps = bpy.context.evaluated_depsgraph_get()
    eval_ob = master_obj.evaluated_get(deps)
    eval_me = eval_ob.to_mesh()

    bm_src = bmesh.new()
    bm_src.from_mesh(eval_me)
    eval_ob.to_mesh_clear()

    bm_out = bmesh.new()
    vert_map = {}
    px, py, pz = pivot_loc
    id_set = panel_ids if isinstance(panel_ids, (tuple, set)) else (panel_ids,)

    for f in bm_src.faces:
        if f.material_index not in id_set:
            continue
        if side_filter is not None and not side_filter(f.calc_center_median()):
            continue
        new_verts = []
        for v in f.verts:
            if v.index not in vert_map:
                vert_map[v.index] = bm_out.verts.new((v.co.x - px, v.co.y - py, v.co.z - pz))
            new_verts.append(vert_map[v.index])
        try:
            bm_out.faces.new(new_verts)
        except ValueError:
            pass

    bm_src.free()
    if id_set != (PANEL_BODY,) and len(bm_out.verts) > 0:
        center_p = sum((v.co for v in bm_out.verts), Vector((0.0, 0.0, 0.0))) / len(bm_out.verts)
        for v in bm_out.verts:
            if v.is_boundary and abs(v.co.x + px) > 0.015:
                delta = center_p - v.co
                v.co.x += delta.x * 0.004
                v.co.y += max(-0.0025, min(0.0025, delta.y * 0.005))
                v.co.z -= 0.0012
    obj = finalize_bmesh_object(
        name,
        bm_out,
        mat_list[0],
        parent=parent,
        loc=(0.0, 0.0, 0.0),
        smooth=True,
        bevel_width=0.0028 if id_set != (PANEL_BODY,) else 0.0,
        solidify_thickness=solidify,
        solidify_offset=-1.0,
        recalc_normals=False,
    )

    bpy.context.view_layer.update()
    bpy.context.view_layer.objects.active = obj
    if "Solidify" in obj.modifiers:
        bpy.ops.object.modifier_apply(modifier="Solidify")

    # Tag ONLY the outer-skin vertices (matching unbroken master surface within 2.5mm) so
    # DATA_TRANSFER stamps unbroken C2 split normals permanently across every panel seam!
    vg = obj.vertex_groups.new(name="ExteriorSkin")
    ext_indices = []
    for v in obj.data.vertices:
        world_co = Vector((v.co.x + px, v.co.y + py, v.co.z + pz))
        loc, _, _, dist = master_bvh.find_nearest(world_co)
        if loc is not None and dist < 0.0025:
            ext_indices.append(v.index)
    if ext_indices:
        vg.add(ext_indices, 1.0, "REPLACE")
        dt = obj.modifiers.new("DataTransfer", "DATA_TRANSFER")
        dt.object = master_obj
        dt.use_object_transform = True
        dt.use_loop_data = True
        dt.data_types_loops = {"CUSTOM_NORMAL"}
        dt.loop_mapping = "POLYINTERP_LNORPROJ"
        dt.vertex_group = "ExteriorSkin"
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier="DataTransfer")

    return obj


def project_grid_onto_bvh(grid_pts, bvh: BVHTree, offset: float = 0.002):
    out = []
    for row in grid_pts:
        new_row = []
        for pt in row:
            v = Vector(pt)
            loc, nrm, _, _ = bvh.find_nearest(v)
            if loc is not None and nrm is not None:
                p_snapped = loc + nrm.normalized() * offset
                new_row.append((p_snapped.x, p_snapped.y, p_snapped.z))
            else:
                new_row.append(pt)
        out.append(new_row)
    return out


def project_grid_raycast_down(grid_pts, bvh: BVHTree, offset: float = 0.004):
    out = []
    for row in grid_pts:
        new_row = []
        for pt in row:
            hit, nrm, _, _ = bvh.ray_cast(Vector((pt[0], pt[1], 1.4)), Vector((0.0, 0.0, -1.0)), 1.5)
            if hit is not None and nrm is not None:
                p_snapped = hit + nrm.normalized() * offset
                new_row.append((p_snapped.x, p_snapped.y, p_snapped.z))
            else:
                loc, nrm2, _, _ = bvh.find_nearest(Vector(pt))
                if loc is not None and nrm2 is not None:
                    p_snapped = loc + nrm2.normalized() * offset
                    new_row.append((p_snapped.x, p_snapped.y, p_snapped.z))
                else:
                    new_row.append(pt)
        out.append(new_row)
    return out


def project_grid_z_down(grid_pts, bvh: BVHTree, z_offset: float = 0.003):
    out = []
    for row in grid_pts:
        new_row = []
        for pt in row:
            hit, _, _, _ = bvh.ray_cast(Vector((pt[0], pt[1], 1.4)), Vector((0.0, 0.0, -1.0)), 1.5)
            if hit is not None:
                new_row.append((hit.x, hit.y, hit.z + z_offset))
            else:
                loc, nrm, _, _ = bvh.find_nearest(Vector(pt))
                if loc is not None and nrm is not None:
                    p_snapped = loc + nrm.normalized() * z_offset
                    new_row.append((p_snapped.x, p_snapped.y, p_snapped.z))
                else:
                    new_row.append(pt)
        out.append(new_row)
    return out


def build_upper_wheelwell_arch(name: str, cx: float, cy: float, cz: float, radius: float, depth: float, mat, parent, bvh_body=None, depth_samples=1, paint_margin=0.003):
    bm = bmesh.new()
    segs = 32
    half_d = depth * 0.5
    ang_start = -math.radians(42)
    ang_end = math.radians(222)
    def safe_z(px: float, py: float, pz: float) -> float:
        if bvh_body is not None and pz > cz + 0.06:
            hit, _, _, _ = bvh_body.ray_cast(Vector((px, py, 1.5)), Vector((0.0, 0.0, -1.0)), 1.5)
            if hit is not None and hit.z > cz:
                return min(pz, hit.z - paint_margin)
        return pz

    side = math.copysign(1.0, cx)
    xin, xout = cx - side * half_d, cx + side * half_d
    rings = [[] for _ in range(depth_samples + 1)]
    for i in range(segs + 1):
        a = ang_start + (ang_end - ang_start) * (i / segs)
        py = cy - math.cos(a) * radius
        pz_raw = max(0.138, cz + math.sin(a) * radius)
        for across, ring in enumerate(rings):
            x = xin + (xout - xin) * across / depth_samples
            ring.append(bm.verts.new((x, py, safe_z(x, py, pz_raw))))
    for inner, outer in zip(rings, rings[1:]):
        for i in range(segs):
            bm.faces.new((inner[i], outer[i], outer[i + 1], inner[i + 1]))
    center_v = bm.verts.new((xin, cy, 0.138))
    for i in range(segs):
        bm.faces.new((center_v, rings[0][i + 1], rings[0][i]))

    return finalize_bmesh_object(name, bm, mat, parent=parent, smooth=True)


def build_flush_bvh_headlight(side: int, bvh_body: BVHTree, mats, parent):
    """Smooth radial-projected flush C8 corner headlights hugging the fender brow (zero clipping/shards)."""
    tag = "l" if side > 0 else "r"

    p_fi = Vector((side * 0.68, -2.12, 0.45))   # slim forward inner brow point
    p_fo = Vector((side * 0.82, -1.98, 0.44))   # outer bumper corner curve
    p_ro = Vector((side * 0.89, -1.67, 0.65))   # swept fender ridge trailing tip
    p_ri = Vector((side * 0.85, -1.70, 0.64))   # narrow lens tip

    def proj_radial(p_tgt: Vector):
        # Shoot obliquely inward from outside front-upper fender corner so hits stay nearly perpendicular!
        ray_orig = p_tgt + Vector((side * 0.32, -0.34, 0.42))
        ray_dir = (p_tgt - ray_orig).normalized()
        hit, nrm, _, _ = bvh_body.ray_cast(ray_orig, ray_dir, 1.2)
        if hit is not None and nrm is not None:
            return hit, nrm.normalized()
        loc, nrm2, _, _ = bvh_body.find_nearest(p_tgt)
        return (loc, nrm2.normalized()) if loc is not None else (p_tgt, Vector((side * 0.3, -0.4, 0.85)).normalized())

    nu, nv = 11, 6
    base_pts = []
    base_nrms = []
    for iu in range(nu):
        uf = iu / (nu - 1)
        p_in = p_fi.lerp(p_ri, uf)
        p_out = p_fo.lerp(p_ro, uf)
        row_p, row_n = [], []
        for iv in range(nv):
            vf = iv / (nv - 1)
            pt, nrm = proj_radial(p_in.lerp(p_out, vf))
            row_p.append(pt)
            row_n.append(nrm)
        base_pts.append(row_p)
        base_nrms.append(row_n)

    def sample_lens(uf: float, vf: float, n_off: float) -> Vector:
        u_scaled = max(0.0, min(nu - 1.0001, uf * (nu - 1)))
        v_scaled = max(0.0, min(nv - 1.0001, vf * (nv - 1)))
        i0, j0 = int(u_scaled), int(v_scaled)
        du, dv = u_scaled - i0, v_scaled - j0
        p00, p10 = base_pts[i0][j0], base_pts[i0 + 1][j0]
        p01, p11 = base_pts[i0][j0 + 1], base_pts[i0 + 1][j0 + 1]
        n00, n10 = base_nrms[i0][j0], base_nrms[i0 + 1][j0]
        n01, n11 = base_nrms[i0][j0 + 1], base_nrms[i0 + 1][j0 + 1]
        pt = p00.lerp(p10, du).lerp(p01.lerp(p11, du), dv)
        nm = n00.lerp(n10, du).lerp(n01.lerp(n11, du), dv).normalized()
        return pt + nm * n_off

    # Smooth flush smoked lens sitting cleanly on the fender brow (+4.0mm, solidified inward into shell)
    lens_grid = [[base_pts[iu][iv] + base_nrms[iu][iv] * 0.0040 for iv in range(nv)] for iu in range(nu)]
    if side < 0:
        lens_grid = [list(reversed(r)) for r in lens_grid]
    finalize_bmesh_object(f"corvette-hl-house-{tag}", build_grid_bmesh(lens_grid), mats["hl_housing"], parent=parent, subsurf_levels=1, solidify_thickness=0.006, solidify_offset=-1.0, bevel_width=0.0015)

    # One ribbon shares the miter at the leading corner. Keep its tail inset as the lens narrows.
    drl_uv = [((0.075, v), (0.124, v)) for v in (0.19, 0.29, 0.39, 0.49, 0.59, 0.69, 0.77)]
    drl_uv.append(((0.075, 0.91), (0.124, 0.81)))
    drl_uv.extend(((u, 0.91), (u, 0.81)) for u in (0.17, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.84, 0.91))
    drl = [[sample_lens(u, v, 0.0065) for u, v in edge] for edge in drl_uv]
    if side < 0:
        drl = [list(reversed(row)) for row in drl]
    finalize_bmesh_object(f"corvette-hl-drl-a-{tag}", build_grid_bmesh(drl), mats["hl_led"], parent=parent, solidify_thickness=0.0012)

    # Flush internal projector micro-strips sitting smoothly inside lens (zero protruding corner boxes!)
    for pidx, (u0, u1) in enumerate(((0.24, 0.36), (0.54, 0.66))):
        p_in_grid = [
            [sample_lens(u0, 0.36, 0.0060), sample_lens(u0, 0.62, 0.0060)],
            [sample_lens(u1, 0.36, 0.0060), sample_lens(u1, 0.62, 0.0060)],
        ]
        if side < 0:
            p_in_grid = [list(reversed(r)) for r in p_in_grid]
        finalize_bmesh_object(f"corvette-hl-proj-{tag}-{pidx}", build_grid_bmesh(p_in_grid), mats["emblem_silver"], parent=parent, subsurf_levels=0, solidify_thickness=0.0012, solidify_offset=-1.0)


def build_side_wishbone_scoop(side: int, bvh_full: BVHTree, mats, chassis, door_piv, door_loc):
    """Deep dark recessed C8 side intake throat behind door trailing edge + proud body-color E-Ray wishbone."""
    tag = "l" if side > 0 else "r"
    duct_grid = []
    nz, ny = 11, 5
    for iz in range(nz):
        zt = iz / (nz - 1)
        zv = 0.27 + zt * 0.42
        tip = 1.0 - abs(2.0 * zt - 1.0)
        yc = 0.635 - tip * 0.140
        y_front = yc - 0.105 + tip * 0.025  # Strictly behind door seam (y>=0.415), dark radiator mouth inside pocket!
        y_back = yc + 0.012
        row = []
        for iy in range(ny):
            yt = iy / (ny - 1)
            yv = y_front + yt * (y_back - y_front)
            hit, _, _, _ = bvh_full.ray_cast(Vector((side * 1.25, yv, zv)), Vector((-side, 0.0, 0.0)), 0.8)
            x_surf = (abs(hit.x) + 0.0025) if hit is not None else 0.85
            row.append((side * x_surf, yv, zv))
        duct_grid.append(row)
    if side < 0:
        duct_grid = [list(reversed(r)) for r in duct_grid]
    finalize_bmesh_object(f"corvette-scoop-duct-{tag}", build_grid_bmesh(duct_grid), mats["grille"], parent=chassis, subsurf_levels=0, solidify_thickness=0.004, solidify_offset=-1.0, uv_box_project=True)

    collar_grid = []
    for iz in range(nz):
        zt = iz / (nz - 1)
        zv = 0.26 + zt * 0.44
        tip = 1.0 - abs(2.0 * zt - 1.0)
        yc = 0.635 - tip * 0.140
        hit, _, _, _ = bvh_full.ray_cast(Vector((side * 1.25, yc + 0.015, zv)), Vector((-side, 0.0, 0.0)), 0.8)
        x_base = (abs(hit.x) + 0.004) if hit is not None else 1.005
        collar_grid.append([(side * (x_base + 0.015), yc - 0.014, zv), (side * (x_base - 0.010), yc + 0.030, zv)])
    if side < 0:
        collar_grid = [list(reversed(r)) for r in collar_grid]
    finalize_bmesh_object(f"corvette-scoop-collar-{tag}", build_grid_bmesh(collar_grid), mats["paint"], parent=chassis, subsurf_levels=0, solidify_thickness=0.011, solidify_offset=-1.0, bevel_width=0.003)

    px, py, pz = door_loc
    bm_ds = bmesh.new()
    door_ys = (-0.06, 0.10, 0.24, 0.35)
    ds_rings = []
    for iy, yv in enumerate(door_ys):
        t_y = iy / (len(door_ys) - 1)
        half_h = 0.002 + t_y * 0.009
        z_mid = 0.476 + t_y * 0.020
        hit, _, _, _ = bvh_full.ray_cast(Vector((side * 1.25, yv, z_mid)), Vector((-side, 0.0, 0.0)), 0.8)
        x_base = abs(hit.x) if hit is not None else 0.92
        x_in = side * (x_base - 0.002) - px
        x_out = side * (x_base + 0.005 * t_y) - px
        yl = yv - py
        ds_rings.append([
            bm_ds.verts.new((x_in, yl, z_mid - half_h - pz)),
            bm_ds.verts.new((x_out, yl, z_mid - pz)),
            bm_ds.verts.new((x_in, yl, z_mid + half_h - pz)),
        ])
    for i in range(len(ds_rings) - 1):
        r0, r1 = ds_rings[i], ds_rings[i + 1]
        for k in range(2):
            f_pts = (r0[k], r0[k + 1], r1[k + 1], r1[k])
            bm_ds.faces.new(f_pts if side > 0 else tuple(reversed(f_pts)))
    finalize_bmesh_object(f"corvette-door-spear-{tag}", bm_ds, mats["paint"], parent=door_piv, subsurf_levels=0, bevel_width=0.0025)

    spear_grid = []
    rear_ys = (0.35, 0.44, 0.54)
    for iy, yv in enumerate(rear_ys):
        t_y = iy / (len(rear_ys) - 1)
        half_h = 0.011 + t_y * 0.003
        z_mid = 0.495 + t_y * 0.012
        hit, _, _, _ = bvh_full.ray_cast(Vector((side * 1.25, yv, z_mid)), Vector((-side, 0.0, 0.0)), 0.8)
        x_base = abs(hit.x) if hit is not None else 0.90
        xs = x_base + 0.016
        spear_grid.append([(side * xs, yv, z_mid - half_h), (side * xs, yv, z_mid + half_h)])
    if side < 0:
        spear_grid = [list(reversed(r)) for r in spear_grid]
    finalize_bmesh_object(f"corvette-scoop-blade-{tag}-h", build_grid_bmesh(spear_grid), mats["paint"], parent=chassis, subsurf_levels=0, solidify_thickness=0.010, solidify_offset=-1.0, bevel_width=0.003)


def build_sculpted_rear_fascia(mats, parent):
    """Riptide Blue upper rear fascia (z>=0.490) over FULL Carbon Flash lower rear bumper band + jet exhaust bores."""
    rear_wall = []
    outline = (
        (0.403, 0.909), (0.455, 0.930), (0.545, 0.950), (0.630, 0.950),
        (0.668, 0.944), (0.725, 0.940), (0.790, 0.923), (0.880, 0.897),
    )
    for row_i, (zv, max_w) in enumerate(outline):
        row = []
        for fx in (0.0, 0.083, 0.167, 0.25, 0.333, 0.417, 0.5, 0.583, 0.667, 0.75, 0.825, 0.875, 0.925, 0.975, 1.0):
            x = fx * max_w
            z_pt = (0.470 - 0.067 * (fx ** 1.6)) if row_i == 0 else zv
            row.append((x, rear_wall_y(x, z_pt), z_pt))
        rear_wall.append(row)
    make_mirrored_shell(
        "corvette-rear-fascia-wall", rear_wall, mats["paint"], parent,
        subsurf=0, solidify=0.025, offset=-1.0, bevel=0.007, weighted_normal=True,
    )

    bpy.ops.object.text_add(location=(0.0, rear_wall_y(0.0, 0.690) + 0.016, 0.684), rotation=(math.pi / 2, 0.0, math.pi))
    txt_obj = bpy.context.active_object
    txt_obj.name = "corvette-rear-script"
    txt_obj.data.body = "C O R V E T T E"
    txt_obj.data.align_x = "CENTER"
    txt_obj.data.size = 0.036
    txt_obj.data.extrude = 0.008
    txt_obj.data.bevel_depth = 0.001
    txt_obj.data.materials.append(mats["matte_dark"])
    bpy.ops.object.convert(target="MESH")
    txt_obj = bpy.context.active_object
    txt_obj.parent = parent
    make_box("corvette-rear-plate-rim", (0.295, 0.008, 0.140), mats["emblem_silver"], parent, (0, rear_wall_y(0.0, 0.575) + 0.006, 0.575), bevel=0.003)
    make_box("corvette-rear-plate", (0.275, 0.010, 0.122), mats["carbon"], parent, (0, rear_wall_y(0.0, 0.575) + 0.009, 0.575), bevel=0.002)

    # High arched Carbon Flash rear valance with clean lower forward tuck into diffuser
    val_grid = []
    for ix in range(13):
        fx = ix / 12.0
        x = fx * 0.935
        yt_base = rear_wall_y(x, 0.49)
        z_bot = 0.242 + 0.074 * (fx ** 2.2)
        arch_z = 0.508 - 0.078 * (fx ** 1.65)
        val_grid.append([(x * 0.92, yt_base - 0.095, z_bot), (x * 0.975, yt_base - 0.028, (z_bot + arch_z) * 0.5), (x, yt_base + 0.003, arch_z)])
    make_mirrored_shell(
        "corvette-rear-diffuser", val_grid, mats["carbon"], parent,
        subsurf=0, solidify=0.024, bevel=0.005, weighted_normal=True,
    )

    # Raised Z51 Carbon Flash rear wing tucked flush inside Top-view quarter silhouette
    sp_grid = []
    for ix in range(13):
        fx = ix / 12.0
        x = fx * 0.690
        yt = 2.195 + tail_sweep_offset(x) * 0.92
        wing_lobe = -0.022 + 0.056 * (fx ** 1.35) * (1.0 - 0.08 * (fx ** 4))
        w_h = 0.916 + wing_lobe
        sp_grid.append([(x, yt - 0.15, w_h - 0.008), (x, yt - 0.03, w_h + 0.010), (x, yt + 0.020, w_h + 0.018), (x, yt + 0.005, w_h - 0.005)])
    make_mirrored_shell("corvette-rear-spoiler-base", sp_grid, mats["carbon"], parent, subsurf=1, solidify=0.038, bevel=0.005, weighted_normal=True)

    for side in (1, -1):
        tag = "l" if side > 0 else "r"
        make_box(f"corvette-spoiler-post-{tag}", (0.058, 0.140, 0.064), mats["carbon"], parent, (side * 0.34, 2.105, 0.888), rot=(0.08, 0, side * -0.04), bevel=0.008)
        make_box(f"corvette-spoiler-endplate-{tag}", (0.026, 0.165, 0.072), mats["carbon"], parent, (side * 0.692, 2.088, 0.936), rot=(0.18, side * -0.16, side * -0.08), bevel=0.008)

        # Connected trapezoidal rear corner vents tucked cleanly under outer taillight corners
        vy_in = rear_wall_y(0.58, 0.58)
        vy_out = rear_wall_y(0.87, 0.58)
        bm_v = bmesh.new()
        vp = [
            (side * 0.58, vy_in + 0.005, 0.520),
            (side * 0.87, vy_out + 0.005, 0.510),
            (side * 0.88, vy_out + 0.004, 0.632),
            (side * 0.59, vy_in + 0.005, 0.635),
        ]
        vv = [bm_v.verts.new(p) for p in vp]
        bm_v.faces.new(tuple(vv) if side > 0 else tuple(reversed(vv)))
        finalize_bmesh_object(f"corvette-rear-vent-{tag}", bm_v, mats["grille"], parent=parent, solidify_thickness=0.012, solidify_offset=-1.0, bevel_width=0.003, uv_box_project=True)
        for li in range(3):
            zl = 0.538 + li * 0.034
            make_box(f"corvette-rear-louver-{tag}-{li}", (0.25, 0.010, 0.005), mats["carbon"], parent, (side * 0.725, (vy_in + vy_out) * 0.5 + 0.008, zl), rot=(0, side * -0.05, side * -0.14), bevel=0.0018)

        # Sample the same fascia curve for the lamp faces and light guides.
        for idx, (x_start, width, rise) in enumerate(((0.298, 0.286, 0.0), (0.612, 0.304, 0.010))):
            housing = ((0.0, 0.700), (0.73, 0.690), (1.0, 0.761), (0.92, 0.811), (0.040, 0.798))
            ruby = ((0.047, 0.717), (0.70, 0.707), (0.947, 0.765), (0.837, 0.773), (0.636, 0.736), (0.047, 0.748))
            clear = ((0.143, 0.768), (0.657, 0.768), (0.743, 0.783), (0.159, 0.786))
            for kind, outline, material, lift, depth in (
                ("house", housing, "hl_housing", 0.0095, 0.016),
                ("red", ruby, "tl_red", 0.016, 0.008),
                ("clear", clear, "tl_clear", 0.017, 0.007),
            ):
                bm_lamp = bmesh.new()
                vertices = []
                for u, z in outline:
                    x = x_start + u * width
                    z += rise * u
                    vertices.append(bm_lamp.verts.new((side * x, rear_wall_y(x, z) + lift, z)))
                bm_lamp.faces.new(tuple(reversed(vertices)) if side > 0 else tuple(vertices))
                finalize_bmesh_object(
                    f"corvette-tl-{kind}-{tag}-{idx}", bm_lamp, mats[material], parent,
                    solidify_thickness=depth, bevel_width=0.0025, recalc_normals=False,
                )

        for tidx in (0, 1):
            ex = side * (0.50 + tidx * 0.155)
            ey = rear_wall_y(abs(ex), 0.34) - 0.024
            make_box(f"corvette-exhaust-outer-{tag}-{tidx}", (0.108, 0.042, 0.064), mats["exhaust"], parent, (ex, ey, 0.335), bevel=0.020)
            make_box(f"corvette-exhaust-bore-{tag}-{tidx}", (0.082, 0.052, 0.042), mats["matte_dark"], parent, (ex, ey + 0.006, 0.335), bevel=0.010)


def extract_panel_liner_by_id(
    master_obj,
    name: str,
    panel_ids,
    side_filter,
    mat,
    parent,
    pivot_loc=(0, 0, 0),
    normal_offset=-0.016,
    offset=(0.0, 0.0, 0.0),
    shrink=0.065,
    solidify=0.006,
    flip_normals=False,
):
    """Creates a contoured interior liner offset cleanly along true surface normals so zero clipping occurs."""
    deps = bpy.context.evaluated_depsgraph_get()
    eval_ob = master_obj.evaluated_get(deps)
    eval_me = eval_ob.to_mesh()

    bm_src = bmesh.new()
    bm_src.from_mesh(eval_me)
    eval_ob.to_mesh_clear()
    bm_src.normal_update()

    bm_out = bmesh.new()
    vert_map = {}
    px, py, pz = pivot_loc
    ox, oy, oz = offset
    id_set = panel_ids if isinstance(panel_ids, (tuple, set)) else (panel_ids,)

    for f in bm_src.faces:
        if f.material_index not in id_set:
            continue
        if side_filter is not None and not side_filter(f.calc_center_median()):
            continue
        new_verts = []
        for v in f.verts:
            if v.index not in vert_map:
                nrm = v.normal if v.normal.length > 1e-4 else Vector((0.0, 0.0, 1.0))
                pos = Vector((v.co.x - px + ox, v.co.y - py + oy, v.co.z - pz + oz)) + nrm * normal_offset
                vert_map[v.index] = bm_out.verts.new(pos)
            new_verts.append(vert_map[v.index])
        try:
            bm_out.faces.new(list(reversed(new_verts)) if flip_normals else new_verts)
        except ValueError:
            pass

    bm_src.free()
    if len(bm_out.verts) > 0:
        c_p = sum((v.co for v in bm_out.verts), Vector((0.0, 0.0, 0.0))) / len(bm_out.verts)
        for v in bm_out.verts:
            if abs(v.co.x + px) > 0.025:
                v.co.x += (c_p.x - v.co.x) * shrink
            v.co.y += (c_p.y - v.co.y) * shrink
            v.co.z += (c_p.z - v.co.z) * (shrink * 0.65)

    obj = finalize_bmesh_object(
        name,
        bm_out,
        mat,
        parent=parent,
        loc=(0.0, 0.0, 0.0),
        smooth=True,
        solidify_thickness=solidify,
        solidify_offset=-1.0 if not flip_normals else 1.0,
        recalc_normals=False,
    )
    bpy.context.view_layer.update()
    bpy.context.view_layer.objects.active = obj
    if "Solidify" in obj.modifiers:
        bpy.ops.object.modifier_apply(modifier="Solidify")
    return obj


def smoothstep(value, start, end):
    factor = max(0.0, min(1.0, (value - start) / (end - start)))
    return factor * factor * (3.0 - 2.0 * factor)


def relieve_rear_deck_liner(liner):
    # Taper the thickened front corners inward so the liner clears the body shoulders.
    for vertex in liner.data.vertices:
        x, y, _ = vertex.co
        shoulder = smoothstep(abs(x), 0.277, 0.341)
        front = smoothstep(-y, 1.385, 1.490)
        vertex.co.x = x - math.copysign(0.012 * shoulder * front, x)
    liner.data.update()


def rear_deck_seat_surface(x, y, z):
    # Ease the forward seating lip upward and recess the center of the rear lip.
    front = smoothstep(-y, 1.529, 1.603) * (1.0 - smoothstep(abs(x), 0.365, 0.424))
    rear = (1.0 - smoothstep(-y, 0.052, 0.082)) * (1.0 - smoothstep(abs(x), 0.004, 0.036))
    return x, y - 0.0008 * rear, z + 0.00095 * front


def lower_spoiler_return_surface(x, y, z):
    # Recess the lower forward return where the deck passes under the wing.
    span = 1.0 - smoothstep(abs(x), 0.302, 0.365)
    underside = 1.0 - smoothstep(z, 0.898, 0.913)
    leading_edge = smoothstep(-y, -2.131, -2.032)
    return x, y + 0.0053 * span * underside * leading_edge, z


def reshape_finished_surface(obj, reshape):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph), depsgraph=depsgraph)
    normals = [corner.vector.copy() for corner in mesh.corner_normals]
    normal_transforms = {}
    step = 0.00001
    for vertex in mesh.vertices:
        coords = tuple(vertex.co)
        moved = reshape(*coords)
        if moved == coords:
            continue
        # Carry the finished split normals through the relief's local Jacobian.
        columns = []
        for axis in range(3):
            lower, upper = list(coords), list(coords)
            lower[axis] -= step
            upper[axis] += step
            low, high = reshape(*lower), reshape(*upper)
            columns.append(tuple((b - a) / (2.0 * step) for a, b in zip(low, high)))
        normal_transforms[vertex.index] = Matrix(columns).inverted()
        vertex.co = moved
    for loop in mesh.loops:
        transform = normal_transforms.get(loop.vertex_index)
        if transform is not None:
            normals[loop.index] = (transform @ normals[loop.index]).normalized()
    mesh.update()
    mesh.normals_split_custom_set(normals)
    previous_mesh = obj.data
    mesh_name = previous_mesh.name
    obj.modifiers.clear()
    obj.data = mesh
    if previous_mesh.users == 0:
        bpy.data.meshes.remove(previous_mesh)
    mesh.name = mesh_name


def make_underbody_panel(name, rows, material, parent, thickness):
    panel = build_grid_bmesh(rows)
    panel.normal_update()
    if sum(face.normal.z for face in panel.faces) > 0.0:
        bmesh.ops.reverse_faces(panel, faces=list(panel.faces))
    return finalize_bmesh_object(
        name, panel, material, parent, solidify_thickness=thickness,
        bevel_width=0.003, weighted_normal=True, recalc_normals=False,
    )


def make_underbody_tubes(name, paths, material, parent, segments=12):
    """Sweep variable-radius castings, pipes and fittings in one mesh per material."""
    mesh = bmesh.new()
    for path in paths:
        rings = []
        centers = [Vector(point) for point, _ in path]
        for index, (_, radius) in enumerate(path):
            tangent = (centers[min(index + 1, len(path) - 1)] - centers[max(0, index - 1)]).normalized()
            cross_axis = Vector((0, 0, 1)) if abs(tangent.z) < 0.90 else Vector((0, 1, 0))
            across = tangent.cross(cross_axis).normalized()
            up = across.cross(tangent)
            ring = []
            for segment in range(segments):
                angle = math.tau * segment / segments
                radial = across * math.cos(angle) + up * math.sin(angle)
                ring.append(mesh.verts.new(centers[index] + radial * radius))
            rings.append(ring)
        for previous, following in zip(rings, rings[1:]):
            for index in range(segments):
                next_index = (index + 1) % segments
                mesh.faces.new((previous[index], previous[next_index], following[next_index], following[index]))
        mesh.faces.new(tuple(reversed(rings[0])))
        mesh.faces.new(tuple(rings[-1]))
    return finalize_bmesh_object(name, mesh, material, parent, bevel_width=0.002, weighted_normal=True)


def build_underbody(mats, chassis):
    def tray(name, stations, material, thickness):
        rows = []
        for y, width, z, edge_lift, nose_sweep in stations:
            rows.append([
                (width * t, y + nose_sweep * nose_sweep_offset(abs(width * t)), z + edge_lift * abs(t) ** 3)
                for t in (-1.0, -0.84, -0.62, -0.33, 0.0, 0.33, 0.62, 0.84, 1.0)
            ])
        return make_underbody_panel(f"corvette-{name}", rows, material, chassis, thickness)

    tray("front-undertray", (
        (front_nose_y(0.0) + 0.041, 0.725, 0.131, 0.014, 1.0),
        (-2.200, 0.760, 0.137, 0.012, 0.86),
        (-1.920, 0.771, 0.145, 0.009, 0.10),
        (-1.765, 0.695, 0.150, 0.010, 0.0),
        (-1.650, 0.545, 0.156, 0.010, 0.0),
        (-1.530, 0.443, 0.171, 0.012, 0.0),
    ), mats["undertray"], 0.026)
    tray("front-subframe-closeout", (
        (-1.080, 0.435, 0.163, 0.019, 0.0),
        (-0.990, 0.485, 0.150, 0.016, 0.0),
        (-0.905, 0.603, 0.145, 0.011, 0.0),
        (-0.827, 0.788, 0.148, 0.012, 0.0),
    ), mats["undertray"], 0.029)

    # The E-Ray places its battery in the structural tunnel between the seats.
    tray("underbody-tunnel-cover", (
        (-1.085, 0.132, 0.153, 0.022, 0.0),
        (-0.908, 0.158, 0.128, 0.018, 0.0),
        (-0.681, 0.170, 0.126, 0.018, 0.0),
        (0.445, 0.170, 0.127, 0.018, 0.0),
        (0.644, 0.156, 0.130, 0.017, 0.0),
        (0.785, 0.125, 0.155, 0.015, 0.0),
    ), mats["axle_casting"], 0.042)
    tray("underbody-tunnel-skid", (
        (-0.823, 0.108, 0.123, 0.005, 0.0),
        (-0.683, 0.132, 0.122, 0.007, 0.0),
        (0.408, 0.132, 0.123, 0.007, 0.0),
        (0.608, 0.105, 0.127, 0.006, 0.0),
    ), mats["undertray"], 0.014)

    floor_stations = (
        (-0.825, 0.141, 0.788, 0.148), (-0.782, 0.158, 0.833, 0.147),
        (-0.630, 0.160, 0.866, 0.145), (0.308, 0.160, 0.866, 0.145),
        (0.635, 0.148, 0.825, 0.153), (0.805, 0.124, 0.660, 0.163),
    )
    # Low longitudinal beads and folded sill edges keep the floor from reading as a flat slab.
    floor_profile = ((0.0, 0.005), (0.16, 0.0), (0.32, 0.0), (0.39, 0.009), (0.50, 0.010),
                     (0.57, 0.0), (0.72, 0.0), (0.79, 0.007), (0.88, 0.007), (0.93, 0.0), (1.0, 0.015))
    fasteners = []
    for side, tag in ((1, "l"), (-1, "r")):
        rows = [[(side * (inner + (outer - inner) * progress), y, z + lift) for progress, lift in floor_profile]
                for y, inner, outer, z in floor_stations]
        make_underbody_panel(f"corvette-underbody-floor-{tag}", rows, mats["undertray"], chassis, 0.059)
        fasteners.extend((((side * 0.146, y, z - 0.003), 0.008), ((side * 0.146, y, z + 0.006), 0.008))
                        for y, z in ((-0.780, 0.138), (-0.505, 0.137), (-0.208, 0.137),
                                     (0.089, 0.138), (0.388, 0.138), (0.553, 0.141)))
    make_underbody_tubes("corvette-underbody-tunnel-fasteners", fasteners, mats["heat_shield"], chassis, segments=6)

    tray("rear-subframe-closeout", (
        (0.807, 0.660, 0.164, 0.015, 0.0), (0.860, 0.641, 0.158, 0.015, 0.0),
        (0.963, 0.568, 0.157, 0.022, 0.0), (1.080, 0.368, 0.171, 0.021, 0.0),
    ), mats["undertray"], 0.030)

    # Match the diffuser's trailing edge to the lower edge of the rear valance.
    def diffuser_point(progress, x):
        valance_x = abs(x) / 0.92
        end_y = rear_wall_y(valance_x, 0.49) - 0.095
        end_z = 0.242 + 0.074 * (valance_x / 0.935) ** 2.2
        return (x, 1.602 + (end_y - 1.602) * progress, 0.168 + (end_z - 0.168) * progress ** 1.55)

    ramp = [[diffuser_point(progress, width * t) for t in (-1.0, -0.82, -0.58, -0.32, 0.0, 0.32, 0.58, 0.82, 1.0)]
            for progress, width in ((0.0, 0.504), (0.22, 0.528), (0.42, 0.607), (0.61, 0.706),
                                    (0.79, 0.791), (0.92, 0.835), (1.0, 0.935 * 0.92))]
    make_underbody_panel("corvette-underbody-diffuser-ramp", ramp, mats["undertray"], chassis, 0.025)
    for index, x in enumerate((-0.28, -0.09, 0.09, 0.28)):
        fin_rows = []
        for progress, drop in ((0.18, 0.003), (0.37, 0.032), (0.64, 0.053), (0.88, 0.057), (0.994, 0.030)):
            _, y, z = diffuser_point(progress, x)
            fin_rows.append([(x, y, z - drop), (x, y, z + 0.003)])
        finalize_bmesh_object(
            f"corvette-diffuser-fin-{index}", build_grid_bmesh(fin_rows),
            mats["carbon"], chassis, solidify_thickness=0.015,
            solidify_offset=0.0, bevel_width=0.003, weighted_normal=True,
        )

    build_underbody_drivetrain(mats, chassis)


def build_underbody_drivetrain(mats, chassis):
    alloy = mats["axle_casting"]
    # The transverse front drive unit shares the wheel axis. The LT2 and DCT sit behind the cabin.
    motor_y = -1.285
    axle_case_z = 0.280
    make_underbody_tubes("corvette-underbody-electric-drive-unit", [[
        ((-0.312, motor_y, axle_case_z), 0.078), ((-0.294, motor_y, axle_case_z), 0.103),
        ((-0.267, motor_y, axle_case_z), 0.116), ((-0.046, motor_y, axle_case_z), 0.116),
        ((-0.022, motor_y, axle_case_z), 0.102), ((0.015, motor_y, axle_case_z), 0.090),
        ((0.126, motor_y, axle_case_z), 0.105), ((0.237, motor_y, axle_case_z), 0.096),
        ((0.265, motor_y, axle_case_z), 0.076),
    ]], alloy, chassis, segments=20)
    make_underbody_tubes("corvette-underbody-motor-cooling-ribs", [
        (((x - 0.004, motor_y, axle_case_z), 0.120), ((x + 0.004, motor_y, axle_case_z), 0.120))
        for x in (-0.247, -0.214, -0.181, -0.148, -0.115, -0.082)
    ], alloy, chassis, segments=20)
    make_box("corvette-underbody-e-drive-inverter", (0.247, 0.139, 0.096), mats["undertray"], chassis,
             (0.139, -1.418, 0.243), bevel=0.019)
    make_box("corvette-underbody-front-cradle", (0.906, 0.090, 0.096), mats["undertray"], chassis,
             (0.0, -1.496, 0.213), bevel=0.018)

    make_box("corvette-underbody-lt2-sump", (0.438, 0.240, 0.153), alloy, chassis,
             (0, 1.027, 0.248), bevel=0.032, bevel_segs=3)
    make_underbody_tubes("corvette-underbody-dct-case", [[
        ((0, 1.074, 0.281), 0.119), ((0, 1.122, 0.290), 0.147),
        ((0, 1.185, 0.293), 0.147), ((0, 1.241, 0.276), 0.117),
        ((0, 1.436, 0.276), 0.117), ((0, 1.542, 0.283), 0.102),
        ((0, 1.648, 0.286), 0.069),
    ]], alloy, chassis, segments=18)
    make_underbody_tubes("corvette-underbody-dct-reinforcement", [
        (((0, y - 0.007, 0.276), 0.125), ((0, y + 0.007, 0.276), 0.125))
        for y in (1.262, 1.306, 1.351, 1.398)
    ], alloy, chassis, segments=18)
    make_box("corvette-underbody-rear-cradle", (1.02, 0.105, 0.054), mats["undertray"], chassis,
             (0.0, 1.598, 0.203), bevel=0.012)

    arms, axles, boots, exhaust, dampers = [], [], [], [], []
    for side, tag in ((1, "l"), (-1, "r")):
        for axle_y, axle_z, outboard, inner, output_x, arm_z in ((-1.290, 0.340, 0.628, 0.350, 0.249, 0.219),
                                                                 (1.433, 0.362, 0.661, 0.287, 0.091, 0.206)):
            arms.extend((
                (((side * inner, axle_y - 0.175, arm_z), 0.026),
                 ((side * (outboard - 0.124), axle_y - 0.148, arm_z - 0.012), 0.028),
                 ((side * (outboard - 0.026), axle_y, arm_z + 0.012), 0.027)),
                (((side * inner, axle_y + 0.146, arm_z + 0.019), 0.026),
                 ((side * (outboard - 0.107), axle_y + 0.134, arm_z + 0.004), 0.024),
                 ((side * (outboard - 0.041), axle_y + 0.027, arm_z + 0.017), 0.025)),
            ))
            axles.append((((side * output_x, axle_y, axle_z - 0.049), 0.024),
                          ((side * outboard, axle_y, axle_z - 0.006), 0.024)))
            boots.append(tuple(((side * (outboard + dx), axle_y, axle_z - 0.006), radius)
                               for dx, radius in ((-0.054, 0.029), (-0.043, 0.039), (-0.030, 0.031),
                                                  (-0.018, 0.039), (-0.006, 0.033), (0.011, 0.032))))
            dampers.append((((side * (outboard - 0.096), axle_y - 0.082, arm_z + 0.009), 0.029),
                            ((side * (outboard - 0.155), axle_y - 0.102, axle_z + 0.097), 0.036),
                            ((side * (outboard - 0.194), axle_y - 0.113, axle_z + 0.181), 0.027)))

        shield_rows = [[(side * inner, y, z + 0.019), (side * center, y, z), (side * outer, y, z + 0.026)]
                       for y, inner, center, outer, z in ((0.969, 0.329, 0.443, 0.524, 0.169),
                                                         (1.051, 0.340, 0.452, 0.552, 0.164),
                                                         (1.223, 0.369, 0.478, 0.575, 0.164),
                                                         (1.417, 0.398, 0.482, 0.567, 0.173),
                                                         (1.502, 0.435, 0.482, 0.551, 0.185))]
        make_underbody_panel(f"corvette-underbody-exhaust-shield-{tag}", shield_rows, mats["heat_shield"], chassis, 0.011)
        exhaust.append((((side * 0.375, 0.888, 0.310), 0.045), ((side * 0.416, 0.967, 0.267), 0.045),
                        ((side * 0.464, 1.074, 0.224), 0.044), ((side * 0.487, 1.347, 0.224), 0.044),
                        ((side * 0.491, 1.536, 0.240), 0.045), ((side * 0.498, 1.668, 0.273), 0.046),
                        ((side * 0.535, 1.821, 0.307), 0.047)))
        for x in (0.50, 0.655):
            exhaust.append((((side * 0.535, 1.810, 0.307), 0.036), ((side * (x * 0.75 + 0.134), 1.924, 0.326), 0.033),
                            ((side * x, rear_wall_y(x, 0.34) - 0.039, 0.335), 0.032)))

    make_underbody_tubes("corvette-underbody-suspension-arms", arms, alloy, chassis, segments=8)
    make_underbody_tubes("corvette-underbody-halfshafts", axles, mats["satin_trim"], chassis)
    make_underbody_tubes("corvette-underbody-cv-boots", boots, mats["matte_dark"], chassis)
    make_underbody_tubes("corvette-underbody-dampers", dampers, mats["satin_trim"], chassis)
    make_underbody_tubes("corvette-underbody-exhaust", exhaust, mats["heat_shield"], chassis, segments=14)


def build_corvette():
    clear_scene()
    mats = create_materials()

    root = new_empty("corvette-root")
    chassis = new_empty("corvette-chassis", parent=root)

    # ==================== 1. UNIFIED CLASS-A MASTER CAGE -> SEAMLESS C2 PANEL SLICING ====================
    master_obj = create_master_cage_with_panel_ids(mats)
    master_deps = bpy.context.evaluated_depsgraph_get()
    master_bvh = BVHTree.FromObject(master_obj, master_deps)

    body_obj = extract_panel_by_id(master_obj, master_bvh, "corvette-body-shell", PANEL_BODY, None, [mats["paint"]], chassis, solidify=0.012)

    hood_pivot = new_empty("corvette-hood", chassis, (0.0, -0.80, 0.76))
    extract_panel_by_id(master_obj, master_bvh, "corvette-hood-skin", PANEL_HOOD, None, [mats["paint"]], hood_pivot, pivot_loc=(0.0, -0.80, 0.76), solidify=0.012)
    extract_panel_liner_by_id(master_obj, "corvette-hood-liner", PANEL_HOOD, None, mats["interior"], hood_pivot, pivot_loc=(0.0, -0.80, 0.76), normal_offset=-0.018, offset=(0.0, 0.0, -0.004), shrink=0.075, solidify=0.005, flip_normals=True)
    make_box("corvette-hood-latch", (0.07, 0.030, 0.020), mats["engine_alloy"], hood_pivot, (0.0, -1.04, -0.28), bevel=0.004)
    for hs_s in (1, -1):
        make_box(f"corvette-hood-strut-{hs_s}", (0.014, 0.34, 0.014), mats["carbon"], hood_pivot, (hs_s * 0.44, -0.18, -0.06), rot=(-0.38, 0, 0), bevel=0.003)

    door_l_pivot = new_empty("corvette-door-l", chassis, (0.915, -0.64, 0.48))
    extract_panel_by_id(master_obj, master_bvh, "corvette-door-skin-l", PANEL_DOOR, lambda c: c.x >= 0.0, [mats["paint"]], door_l_pivot, pivot_loc=(0.915, -0.64, 0.48), solidify=0.012)
    extract_panel_liner_by_id(master_obj, "corvette-door-liner-l", PANEL_DOOR, lambda c: c.x >= 0.0, mats["interior"], door_l_pivot, pivot_loc=(0.915, -0.64, 0.48), normal_offset=-0.044, shrink=0.070, solidify=0.006, flip_normals=True)

    door_r_pivot = new_empty("corvette-door-r", chassis, (-0.915, -0.64, 0.48))
    extract_panel_by_id(master_obj, master_bvh, "corvette-door-skin-r", PANEL_DOOR, lambda c: c.x < 0.0, [mats["paint"]], door_r_pivot, pivot_loc=(-0.915, -0.64, 0.48), solidify=0.012)
    extract_panel_liner_by_id(master_obj, "corvette-door-liner-r", PANEL_DOOR, lambda c: c.x < 0.0, mats["interior"], door_r_pivot, pivot_loc=(-0.915, -0.64, 0.48), normal_offset=-0.044, shrink=0.070, solidify=0.006, flip_normals=True)

    rear_location = Vector((0.0, 2.08, 0.798))
    rear_pivot = new_empty("corvette-rear-hatch", chassis, rear_location)
    rear_skin = extract_panel_by_id(master_obj, master_bvh, "corvette-rear-deck-skin", PANEL_REAR_HATCH, None, [mats["paint"]], rear_pivot, pivot_loc=rear_location, solidify=0.002)
    rear_liner = extract_panel_liner_by_id(
        master_obj, "corvette-rear-deck-liner", PANEL_REAR_HATCH, None, mats["interior"], rear_pivot,
        pivot_loc=rear_location, normal_offset=-0.018, offset=(0.0, 0.0, -0.004),
        shrink=0.070, solidify=0.005, flip_normals=True,
    )
    relieve_rear_deck_liner(rear_liner)
    for rs_s in (1, -1):
        make_box(f"corvette-hatch-strut-{rs_s}", (0.015, 0.36, 0.015), mats["carbon"], rear_pivot, (rs_s * 0.31, -0.22, -0.03), rot=(-0.22, 0, 0), bevel=0.003)

    deps_body = bpy.context.evaluated_depsgraph_get()
    bvh_body = BVHTree.FromObject(body_obj, deps_body)

    # ==================== 2. UNDERBODY, HEXAGONAL GRILLE & SEALED WHEELWELLS ====================
    build_underbody(mats, chassis)

    split_grid = []
    for iu in range(9):
        u = iu / 8.0
        x = u * 0.80
        yn = front_nose_y(x) - 0.022
        y_b = -1.62
        split_grid.append([(x, yn, 0.130), (x, (yn + y_b) * 0.5, 0.138), (x, y_b, 0.148)])
    make_mirrored_shell("corvette-front-splitter", split_grid, mats["carbon"], chassis, subsurf=0, solidify=0.016, bevel=0.004)

    c_grille_grid = []
    for iu in range(11):
        x = (iu / 10.0) * 0.72
        yn = front_nose_y(x) + 0.032
        c_grille_grid.append([(x, yn + 0.006, 0.142), (x, yn + 0.016, 0.270), (x, yn, 0.382)])
    make_mirrored_shell("corvette-grille-center", c_grille_grid, mats["grille"], chassis, subsurf=0, solidify=0.018, uv_box_project=True)
    make_box("corvette-grille-eray-bar", (0.70, 0.018, 0.014), mats["carbon"], chassis, (0.0, front_nose_y(0.0) + 0.025, 0.268), bevel=0.003)

    for side in (1, -1):
        tag = "l" if side > 0 else "r"
        # Authentic C8 E-Ray outward-splaying /   \ front bumper pillars -> wide bottom center mouth & tall outer intakes!
        cheek_grid = [
            [(side * 0.30, front_nose_y(0.30) - 0.002, 0.386), (side * 0.38, front_nose_y(0.38) - 0.002, 0.386)],
            [(side * 0.37, front_nose_y(0.37), 0.262), (side * 0.44, front_nose_y(0.44), 0.262)],
            [(side * 0.42, front_nose_y(0.42) + 0.006, 0.146), (side * 0.49, front_nose_y(0.49) + 0.006, 0.146)],
        ]
        if side < 0:
            cheek_grid = [list(reversed(r)) for r in cheek_grid]
        finalize_bmesh_object(f"corvette-front-strut-{tag}", build_grid_bmesh(cheek_grid), mats["paint"], chassis, subsurf_levels=0, solidify_thickness=0.018, bevel_width=0.004)

        # Clean triangular-tapered lower painted chin bars starting from splayed outer pillar bottom (0.43..0.74)
        lower_cheek = [
            [(side * 0.43, front_nose_y(0.43) + 0.004, 0.194), (side * 0.59, front_nose_y(0.59) + 0.004, 0.214), (side * 0.74, front_nose_y(0.74) + 0.010, 0.238), (side * 0.779, front_nose_y(0.779) + 0.039, 0.249)],
            [(side * 0.42, front_nose_y(0.42) + 0.008, 0.140), (side * 0.58, front_nose_y(0.58) + 0.008, 0.142), (side * 0.74, front_nose_y(0.74) + 0.014, 0.144), (side * 0.770, front_nose_y(0.770) + 0.040, 0.166)],
        ]
        if side < 0:
            lower_cheek = [list(reversed(r)) for r in lower_cheek]
        finalize_bmesh_object(f"corvette-front-lower-cheek-{tag}", build_grid_bmesh(lower_cheek), mats["paint"], chassis, subsurf_levels=0, solidify_thickness=0.022, bevel_width=0.005)
        upper_brow = [
            [(side * 0.31, front_nose_y(0.31) - 0.004, 0.406), (side * 0.55, front_nose_y(0.55) - 0.004, 0.410), (side * 0.75, front_nose_y(0.75), 0.398)],
            [(side * 0.31, front_nose_y(0.31), 0.354), (side * 0.55, front_nose_y(0.55), 0.358), (side * 0.75, front_nose_y(0.75) + 0.004, 0.354)],
        ]
        if side < 0:
            upper_brow = [list(reversed(r)) for r in upper_brow]
        finalize_bmesh_object(f"corvette-front-upper-brow-{tag}", build_grid_bmesh(upper_brow), mats["paint"], chassis, subsurf_levels=0, solidify_thickness=0.022, bevel_width=0.005)
        # Thin recessed dark Carbon Flash intake vane inside open triangular outer E-Ray radiator pocket
        eblade = [
            [(side * 0.43, front_nose_y(0.43) + 0.025, 0.264), (side * 0.70, front_nose_y(0.70) + 0.027, 0.270)],
            [(side * 0.43, front_nose_y(0.43) + 0.042, 0.266), (side * 0.70, front_nose_y(0.70) + 0.044, 0.272)],
        ]
        if side < 0:
            eblade = [list(reversed(r)) for r in eblade]
        finalize_bmesh_object(f"corvette-front-eblade-{tag}", build_grid_bmesh(eblade), mats["carbon"], chassis, subsurf_levels=0, solidify_thickness=0.006, bevel_width=0.002)

        make_box(f"corvette-rocker-{tag}", (0.084, 1.84, 0.032), mats["carbon"], chassis, (side * 0.896, 0.04, 0.145), bevel=0.008)
        make_box(f"corvette-rocker-wing-{tag}", (0.048, 0.16, 0.032), mats["carbon"], chassis, (side * 0.896, 0.96, 0.148), rot=(0.06, 0, side * 0.04), bevel=0.006)
        # Wheelwell liners seated cleanly below raised fender crest (zero tire/liner poke-through!)
        build_upper_wheelwell_arch(f"corvette-wheelwell-f-{tag}", side * 0.6975, -1.29, 0.34, 0.426, 0.355, mats["matte_dark"], chassis, bvh_body=master_bvh, depth_samples=8, paint_margin=0.015)
        build_upper_wheelwell_arch(f"corvette-wheelwell-r-{tag}", side * 0.785, 1.433, 0.362, 0.428, 0.26, mats["matte_dark"], chassis, bvh_body=bvh_body)

    # ==================== 3. SLOPED SEALED FRUNK TUB (0 HOOD LEAKS!), HEADLIGHTS & NOSE EMBLEM ====================
    # Sample exact closed hood height cleanly so frunk tub walls & seal sit 38mm safely BELOW closed hood!
    frunk_rim_grid = []
    for iy in range(8):
        yv = -1.86 + (iy / 7.0) * 1.00
        row_r = []
        for ix, xf in enumerate((0.0, 0.25, 0.46, 0.50)):
            hit_f, _, _, _ = bvh_body.ray_cast(Vector((xf, yv, 1.2)), Vector((0.0, 0.0, -1.0)), 1.2)
            # Master hood curve at (xf, yv) queried directly from master_bvh!
            hit_m, _, _, _ = master_bvh.ray_cast(Vector((xf, yv, 1.2)), Vector((0.0, 0.0, -1.0)), 1.2)
            zh = hit_m.z if hit_m is not None else (0.49 + ((yv + 1.86) / 1.00) * 0.21)
            z_rim = max(0.32, zh - 0.042)
            if ix < 2:
                row_r.append((xf * 0.90, yv, 0.24))
            elif ix == 2:
                row_r.append((0.49, yv, z_rim))
            else:
                row_r.append((0.55, yv, z_rim - 0.008))
        frunk_rim_grid.append(row_r)
    make_mirrored_shell("corvette-frunk-tub", frunk_rim_grid, mats["interior"], chassis, subsurf=0, solidify=0.010, bevel=0.003)
    make_box("corvette-frunk-front", (1.02, 0.04, 0.20), mats["interior"], chassis, (0.0, -1.86, 0.34), bevel=0.008)
    make_box("corvette-frunk-rear", (1.10, 0.05, 0.40), mats["interior"], chassis, (0.0, -0.84, 0.44), bevel=0.008)
    make_box("corvette-frunk-latch-base", (0.09, 0.05, 0.03), mats["engine_alloy"], chassis, (0.0, -1.84, 0.41), bevel=0.004)

    hit_b, nrm_b, _, _ = bvh_body.ray_cast(Vector((0.0, -2.14, 1.4)), Vector((0.0, 0.0, -1.0)), 1.5)
    emb_pos = (hit_b + nrm_b.normalized() * 0.009) if hit_b is not None else Vector((0.0, -2.14, 0.45))
    make_box("corvette-badge-l", (0.048, 0.028, 0.009), mats["emblem_silver"], chassis, (emb_pos.x + 0.025, emb_pos.y, emb_pos.z), rot=(-0.22, 0, -0.35), bevel=0.002)
    make_box("corvette-badge-r", (0.048, 0.028, 0.009), mats["emblem_red"], chassis, (emb_pos.x - 0.025, emb_pos.y, emb_pos.z), rot=(-0.22, 0, 0.35), bevel=0.002)

    for side in (1, -1):
        build_flush_bvh_headlight(side, master_bvh, mats, chassis)

    # ==================== 4. COCKPIT TUB, DASH, SEATS & DOORS ====================
    def append_cabin_loft(mesh, sections, closed=False):
        rings = [[mesh.verts.new(point) for point in section] for section in sections]
        if not closed:
            mesh.faces.new(tuple(reversed(rings[0])))
            mesh.faces.new(rings[-1])
        next_rings = rings[1:] + (rings[:1] if closed else [])
        for first, second in zip(rings, next_rings):
            for index in range(len(first)):
                following = (index + 1) % len(first)
                mesh.faces.new((first[index], first[following], second[following], second[index]))

    def cabin_loft(name, sections, mat, parent=chassis, loc=(0, 0, 0), subsurf=0):
        mesh = bmesh.new()
        append_cabin_loft(mesh, sections)
        return finalize_bmesh_object(name, mesh, mat, parent, loc=loc, subsurf_levels=subsurf)

    def cabin_panel(name, outline, depth, mat, parent, bevel=0.005):
        mesh = bmesh.new()
        back = [Vector(point) + Vector(depth) for point in outline]
        append_cabin_loft(mesh, (outline, back))
        return finalize_bmesh_object(name, mesh, mat, parent, bevel_width=bevel, weighted_normal=bevel > 0)

    screen_glass = make_pbr_mat("corvette-cockpit-display-glass", (0.008, 0.016, 0.032, 1.0), roughness=0.22, coat=0.38)
    stitching = make_pbr_mat("corvette-leather-stitching", (0.12, 0.22, 0.34, 1.0), roughness=0.75)
    seat_insert = make_pbr_mat("corvette-gt2-seat-insert", (0.026, 0.073, 0.17, 1.0), roughness=0.67)
    belt = make_pbr_mat("corvette-seatbelt-webbing", (0.014, 0.022, 0.033, 1.0), roughness=0.82)

    make_box("corvette-cabin-floor", (1.49, 1.25, 0.054), mats["matte_dark"], chassis,
             (0.0, -0.169, 0.203), bevel=0.008)
    make_box("corvette-cabin-bulkhead", (1.66, 0.10, 0.64), mats["interior"], chassis, (0.0, 0.44, 0.50), bevel=0.015)
    make_box("corvette-wiper-cowl-tray", (1.36, 0.22, 0.06), mats["interior"], chassis, (0.0, -0.74, 0.705), rot=(-0.06, 0, 0), bevel=0.008)

    for side, tag in ((1, "l"), (-1, "r")):
        toe_board = ((side * 0.136, -0.668, 0.221), (side * 0.735, -0.635, 0.221),
                     (side * 0.724, -0.700, 0.396), (side * 0.661, -0.774, 0.476),
                     (side * 0.157, -0.784, 0.476))
        cabin_panel(f"corvette-footwell-toe-board-{tag}", toe_board, (0, -0.011, 0),
                    mats["matte_dark"], chassis, bevel=0.003)

    # The upper fascia sweeps forward on the passenger side and turns back into the driver's binnacle.
    dash_sections = (
        (-0.765, -0.648, -0.448, 0.640, 0.470),
        (-0.708, -0.702, -0.438, 0.666, 0.442),
        (-0.545, -0.727, -0.442, 0.690, 0.446),
        (-0.320, -0.740, -0.465, 0.696, 0.459),
        (-0.100, -0.742, -0.475, 0.704, 0.432),
        (0.100, -0.732, -0.421, 0.722, 0.408),
        (0.365, -0.711, -0.399, 0.736, 0.427),
        (0.600, -0.683, -0.422, 0.696, 0.453),
        (0.765, -0.652, -0.459, 0.641, 0.466),
    )
    dash_rings = []
    for x, front, rear, top, bottom in dash_sections:
        dash_rings.append(((x, front, bottom + 0.030), (x, front - 0.007, top - 0.060),
                           (x, front + 0.025, top - 0.014), (x, rear - 0.077, top),
                           (x, rear - 0.013, top - 0.023), (x, rear, top - 0.068),
                           (x, rear - 0.012, bottom + 0.042), (x, rear - 0.058, bottom)))
    cabin_loft("corvette-dash-body", dash_rings, mats["interior"], subsurf=1)

    passenger_fascia = []
    passenger_trim = []
    for x, _front, rear, top, _bottom in dash_sections[:6]:
        passenger_fascia.append(((x, rear - 0.024, top - 0.052), (x, rear + 0.004, top - 0.072),
                                 (x, rear + 0.002, top - 0.130), (x, rear - 0.020, top - 0.143)))
        passenger_trim.append(((x, rear - 0.004, top - 0.124), (x, rear + 0.005, top - 0.128),
                               (x, rear + 0.004, top - 0.135), (x, rear - 0.006, top - 0.137)))
    cabin_loft("corvette-dash-pass-wrap", passenger_fascia, mats["tension_blue"], subsurf=1)
    cabin_loft("corvette-dash-trim", passenger_trim, mats["satin_trim"], subsurf=1)
    make_box("corvette-passenger-vent", (0.29, 0.021, 0.035), mats["carbon"], chassis, (-0.405, -0.445, 0.595), rot=(0.03, -0.02, 0.10), bevel=0.012)
    make_box("corvette-passenger-vent-blade", (0.269, 0.009, 0.004), mats["satin_trim"], chassis, (-0.405, -0.434, 0.594), rot=(0.03, -0.02, 0.10), bevel=0.001)
    make_box("corvette-driver-vent", (0.095, 0.022, 0.035), mats["carbon"], chassis, (0.646, -0.435, 0.605), rot=(0.0, 0.01, -0.19), bevel=0.010)
    make_box("corvette-driver-vent-blade", (0.074, 0.009, 0.004), mats["satin_trim"], chassis, (0.648, -0.424, 0.604), rot=(0.0, 0.01, -0.19), bevel=0.001)

    cluster = new_empty("corvette-cluster-mount", chassis, (0.402, -0.394, 0.717))
    cluster.rotation_euler = (0.25, 0.0, -0.068)
    cluster_outline = ((-0.228, -0.008, -0.064), (0.198, -0.008, -0.060),
                       (0.211, -0.016, 0.026), (0.169, -0.037, 0.094),
                       (-0.143, -0.037, 0.094), (-0.233, -0.014, 0.048))
    cabin_panel("corvette-dash-driver-binnacle", cluster_outline, (0, -0.122, -0.014), mats["interior"], cluster, bevel=0.018)
    display_outline = ((-0.185, 0.001, -0.045), (0.172, 0.001, -0.045), (0.174, 0.001, 0.038),
                       (0.153, 0.001, 0.057), (-0.143, 0.001, 0.057), (-0.187, 0.001, 0.029))
    cabin_panel("corvette-digital-dash", display_outline, (0, -0.012, 0), screen_glass, cluster, bevel=0.004)
    gauge_mesh = bmesh.new()
    gauge_arc = []
    for index in range(17):
        angle = math.radians(22 + index * 8.5)
        x, z = math.cos(angle), math.sin(angle)
        gauge_arc.append(((0.117 * x, 0.003, -0.027 + 0.065 * z), (0.117 * x, 0.006, -0.027 + 0.065 * z),
                          (0.109 * x, 0.006, -0.027 + 0.057 * z), (0.109 * x, 0.003, -0.027 + 0.057 * z)))
    append_cabin_loft(gauge_mesh, gauge_arc)
    for x in (-0.148, -0.127, 0.125, 0.147):
        for z in (-0.022, -0.006):
            gauge_mesh.faces.new([gauge_mesh.verts.new((x + dx, 0.005, z + dz))
                                  for dx, dz in ((-0.006, -0.002), (-0.006, 0.002), (0.006, 0.002), (0.006, -0.002))])
    finalize_bmesh_object("corvette-gauge-graphics", gauge_mesh, mats["dash_glow"], cluster, smooth=False)

    infotainment = new_empty("corvette-infotainment-mount", chassis, (0.071, -0.426, 0.735))
    infotainment.rotation_euler = (0.27, 0.035, -0.29)
    make_box("corvette-infotainment-frame", (0.251, 0.044, 0.160), mats["carbon"], infotainment, bevel=0.012)
    make_box("corvette-infotainment", (0.229, 0.009, 0.137), screen_glass, infotainment, (0, 0.024, 0), bevel=0.006)
    make_box("corvette-infotainment-header", (0.198, 0.002, 0.007), mats["dash_glow"], infotainment, (0, 0.030, 0.047), bevel=0.001)
    for index in range(4):
        make_box(f"corvette-infotainment-icon-{index}", (0.015, 0.003, 0.017), mats["dash_glow"], infotainment,
                 (-0.069 + 0.046 * index, 0.030, 0.001), bevel=0.004)

    # A tapered console shell meets the floating screen. Climate buttons follow the passenger-side spine.
    console_stations = ((-0.531, 0.163, 0.616), (-0.470, 0.146, 0.606), (-0.384, 0.127, 0.553),
                        (-0.260, 0.114, 0.468), (-0.105, 0.124, 0.428), (0.058, 0.145, 0.445),
                        (0.252, 0.143, 0.443), (0.374, 0.123, 0.406), (0.404, 0.107, 0.389))
    console_rings = [((-width * 0.86, y, 0.228), (-width, y, top - 0.074),
                      (-width * 0.83, y, top), (-width * 0.57, y, top + 0.010),
                      (width * 0.57, y, top + 0.004), (width * 0.92, y, top - 0.015),
                      (width, y, top - 0.053), (width * 0.88, y, 0.225))
                     for y, width, top in console_stations]
    cabin_loft("corvette-center-console", console_rings, mats["interior"], subsurf=1)
    make_box("corvette-console-armrest", (0.190, 0.322, 0.065), mats["tension_blue"], chassis, (0.016, 0.210, 0.469), rot=(-0.035, 0, 0.012), bevel=0.027)
    make_box("corvette-console-shifter-panel", (0.185, 0.175, 0.028), mats["carbon"], chassis, (0.025, -0.252, 0.489), rot=(-0.43, 0.0, -0.05), bevel=0.013)
    make_box("corvette-console-shifter-rocker", (0.040, 0.073, 0.022), mats["satin_trim"], chassis, (0.040, -0.276, 0.524), rot=(-0.43, 0.0, -0.05), bevel=0.006)
    make_box("corvette-console-mode-control", (0.038, 0.043, 0.028), mats["interior"], chassis, (0.040, -0.193, 0.489), rot=(-0.43, 0.0, -0.05), bevel=0.012)
    make_box("corvette-console-storage-cover", (0.156, 0.116, 0.026), mats["carbon"], chassis, (0.015, -0.055, 0.445), bevel=0.013)
    make_box("corvette-console-storage-pull", (0.055, 0.009, 0.006), mats["satin_trim"], chassis, (0.015, 0.000, 0.459), bevel=0.002)

    climate_profile = ((-0.435, -0.090, 0.694), (-0.390, -0.102, 0.679), (-0.303, -0.122, 0.635),
                       (-0.193, -0.137, 0.589), (-0.064, -0.144, 0.549), (0.062, -0.148, 0.525),
                       (0.199, -0.145, 0.506), (0.300, -0.131, 0.482), (0.331, -0.118, 0.458))
    spine = []
    spine_trim = []
    for y, x, z in climate_profile:
        spine.append(((x - 0.028, y, z - 0.097), (x - 0.026, y, z - 0.011), (x - 0.013, y, z),
                      (x + 0.026, y, z + 0.004), (x + 0.038, y, z - 0.010), (x + 0.036, y, z - 0.101)))
        spine_trim.append(((x - 0.029, y, z - 0.022), (x - 0.028, y, z - 0.011),
                           (x - 0.020, y, z - 0.010), (x - 0.021, y, z - 0.023)))
    cabin_loft("corvette-button-wall", spine, mats["tension_blue"], subsurf=1)
    cabin_loft("corvette-climate-trim", spine_trim, mats["satin_trim"], subsurf=1)
    climate_controls = bmesh.new()
    for (y0, x0, z0), (y1, x1, z1) in zip(climate_profile[1:-2], climate_profile[2:-1]):
        for factor in (0.21, 0.50, 0.79):
            y = y0 + (y1 - y0) * factor
            x = x0 + (x1 - x0) * factor + 0.010
            z = z0 + (z1 - z0) * factor
            radius = 0.009
            slope = (z1 - z0) / (y1 - y0)
            button = [(x + dx, y + dy, z + dy * slope) for dx, dy in
                      ((-0.014, -radius), (0.014, -radius), (0.014, radius), (-0.014, radius))]
            cap = [(bx * 0.80 + x * 0.20, by * 0.75 + y * 0.25, bz + 0.007) for bx, by, bz in button]
            append_cabin_loft(climate_controls, (button, cap))
    finalize_bmesh_object("corvette-climate-rockers", climate_controls, mats["satin_trim"], chassis, smooth=False)

    make_box("corvette-steer-shroud", (0.098, 0.16, 0.086), mats["interior"], chassis, (0.39, -0.335, 0.700), rot=(-0.34, 0, 0), bevel=0.019)
    for px_p, pw_p, name_p in ((0.44, 0.045, "gas"), (0.34, 0.075, "brake"), (0.54, 0.050, "dead")):
        make_box(f"corvette-pedal-{name_p}", (pw_p, 0.018, 0.095), mats["engine_alloy"], chassis, (px_p, -0.66, 0.30), rot=(0.45, 0, 0), bevel=0.004)

    # The C8 rim has flat upper and lower edges, broad side grips and a split lower spoke.
    steer_col = new_empty("corvette-steering-wheel", chassis, (0.39, -0.25, 0.72))
    steer_col.rotation_euler = (-0.35, 0, 0)
    rim_path = ((0.000, 0.124), (0.080, 0.124), (0.107, 0.123), (0.132, 0.107), (0.152, 0.071),
                (0.163, 0.026), (0.164, -0.029), (0.151, -0.078), (0.128, -0.112), (0.096, -0.127),
                (0.063, -0.129), (0.000, -0.129), (-0.063, -0.129), (-0.096, -0.127), (-0.128, -0.112),
                (-0.151, -0.078), (-0.164, -0.029), (-0.163, 0.026), (-0.152, 0.071), (-0.132, 0.107),
                (-0.107, 0.123), (-0.080, 0.124))
    rim_mesh = bmesh.new()
    st_rings = []
    for index, (x, z) in enumerate(rim_path):
        before = Vector(rim_path[index - 1])
        after = Vector(rim_path[(index + 1) % len(rim_path)])
        tangent = (after - before).normalized()
        side_grip = smoothstep(abs(x), 0.11, 0.165)
        radial = 0.015 + 0.006 * side_grip
        depth = 0.017 + 0.006 * side_grip
        ring = []
        for sample in range(10):
            angle = sample * math.tau / 10
            width = math.cos(angle) * radial
            ring.append((x - tangent.y * width, math.sin(angle) * depth, z + tangent.x * width))
        st_rings.append(ring)
    append_cabin_loft(rim_mesh, st_rings, closed=True)
    finalize_bmesh_object("corvette-steer-rim", rim_mesh, mats["interior"], steer_col, subsurf_levels=1)

    hub = ((-0.059, 0.039, 0.027), (-0.048, 0.039, 0.046), (0.048, 0.039, 0.046), (0.059, 0.039, 0.027),
           (0.044, 0.039, -0.030), (0.022, 0.039, -0.045), (-0.022, 0.039, -0.045), (-0.044, 0.039, -0.030))
    cabin_panel("corvette-steer-hub", hub, (0, -0.055, 0), mats["interior"], steer_col, bevel=0.012)
    for side in (-1, 1):
        wing = ((side * 0.044, 0.026, 0.029), (side * 0.148, 0.009, 0.047),
                (side * 0.151, 0.009, 0.010), (side * 0.060, 0.023, -0.016))
        cabin_panel(f"corvette-steer-wing-{side}", wing, (0, -0.027, 0), mats["satin_trim"], steer_col, bevel=0.006)
        drop = ((side * 0.020, 0.020, -0.029), (side * 0.035, 0.020, -0.036),
                (side * 0.066, 0.002, -0.124), (side * 0.048, 0.002, -0.129))
        cabin_panel(f"corvette-steer-lower-spoke-{side}", drop, (0, -0.019, 0), mats["satin_trim"], steer_col, bevel=0.004)
        make_box(f"corvette-steer-switches-{side}", (0.050, 0.011, 0.027), mats["carbon"], steer_col,
                 (side * 0.098, 0.024, 0.018), rot=(0, side * -0.17, side * -0.14), bevel=0.006)
        make_box(f"corvette-steer-paddle-{side}", (0.023, 0.015, 0.066), mats["engine_alloy"], steer_col,
                 (side * 0.116, -0.035, 0.022), rot=(0.10, side * 0.23, 0), bevel=0.004)
        badge = ((side * 0.002, 0.041, 0.006), (side * 0.028, 0.041, 0.018),
                 (side * 0.022, 0.041, 0.002), (side * 0.005, 0.041, -0.007))
        cabin_panel(f"corvette-steer-emblem-{side}", badge, (0, -0.003, 0),
                    mats["emblem_red" if side > 0 else "emblem_silver"], steer_col, bevel=0.0008)

    # GT2 shoulder and thigh bolsters are continuous shapes with recessed center pads.
    seat_back_stations = ((0.302, 0.168, 0.132, 0.070, 0.267), (0.334, 0.192, 0.133, 0.071, 0.278),
                          (0.406, 0.189, 0.141, 0.070, 0.290), (0.498, 0.177, 0.163, 0.064, 0.321),
                          (0.614, 0.174, 0.195, 0.066, 0.353), (0.716, 0.190, 0.219, 0.072, 0.371),
                          (0.770, 0.187, 0.238, 0.055, 0.385), (0.808, 0.141, 0.263, 0.024, 0.399),
                          (0.851, 0.112, 0.284, 0.012, 0.409), (0.914, 0.102, 0.300, 0.015, 0.407),
                          (0.946, 0.084, 0.324, 0.008, 0.388), (0.952, 0.056, 0.339, 0.002, 0.378))
    seat_base_stations = ((-0.244, 0.130, 0.332, 0.018), (-0.226, 0.167, 0.348, 0.034),
                          (-0.178, 0.184, 0.341, 0.046), (-0.071, 0.193, 0.319, 0.053),
                          (0.052, 0.187, 0.305, 0.061), (0.151, 0.174, 0.309, 0.054),
                          (0.221, 0.175, 0.327, 0.013), (0.237, 0.161, 0.325, 0.001))
    back_rings = []
    for z, width, front, bolster, rear in seat_back_stations:
        back_rings.append(((-0.88 * width, rear - 0.026, z), (-width, front + 0.028, z),
                           (-0.81 * width, front - bolster, z), (-0.61 * width, front - bolster * 0.8, z),
                           (-0.44 * width, front - 0.004, z), (0.0, front, z),
                           (0.44 * width, front - 0.004, z), (0.61 * width, front - bolster * 0.8, z),
                           (0.81 * width, front - bolster, z), (width, front + 0.028, z),
                           (0.88 * width, rear - 0.026, z), (0.66 * width, rear, z),
                           (0.0, rear + 0.009, z), (-0.66 * width, rear, z)))
    base_rings = [((-0.84 * width, y, 0.234), (-width, y, top - 0.030), (-0.91 * width, y, top + bolster * 0.84),
                   (-0.72 * width, y, top + bolster), (-0.53 * width, y, top + 0.003), (0.0, y, top - 0.010),
                   (0.53 * width, y, top + 0.003), (0.72 * width, y, top + bolster), (0.91 * width, y, top + bolster * 0.84),
                   (width, y, top - 0.030), (0.84 * width, y, 0.234)) for y, width, top, bolster in seat_base_stations]

    # The cushions share the foam's depth and taper to the seams at the seat's shoulder and nose.
    back_insert_rings = []
    for index, (z, width, front, _bolster, _rear) in enumerate(seat_back_stations[1:8]):
        edge = width * (0.40, 0.45, 0.45, 0.47, 0.45, 0.40, 0.31)[index]
        back_insert_rings.append(((-edge, front - 0.017, z), (-edge * 0.73, front - 0.026, z),
                                  (0, front - 0.029, z), (edge * 0.73, front - 0.026, z),
                                  (edge, front - 0.017, z), (edge, front + 0.017, z), (-edge, front + 0.017, z)))
    base_insert_rings = []
    for y, width, top, _bolster in seat_base_stations[1:-1]:
        edge = width * 0.53
        base_insert_rings.append(((-edge, y, top - 0.012), (-edge, y, top + 0.007), (-edge * 0.75, y, top + 0.020),
                                  (0, y, top + 0.017), (edge * 0.75, y, top + 0.020),
                                  (edge, y, top + 0.007), (edge, y, top - 0.012)))

    for side in (1, -1):
        tag = "l" if side > 0 else "r"
        sx = side * 0.366
        seat_origin = (sx, 0, 0)
        cabin_loft(f"corvette-seat-back-{tag}", back_rings, mats["tension_blue"], loc=seat_origin, subsurf=1)
        cabin_loft(f"corvette-seat-base-{tag}", base_rings, mats["tension_blue"], loc=seat_origin, subsurf=1)
        cabin_loft(f"corvette-seat-cushion-{tag}", base_insert_rings, seat_insert, loc=seat_origin, subsurf=1)
        cabin_loft(f"corvette-seat-insert-{tag}", back_insert_rings, seat_insert, loc=seat_origin, subsurf=1)
        make_box(f"corvette-seat-headrest-{tag}", (0.142, 0.026, 0.064), mats["tension_blue"], chassis,
                 (sx, 0.289, 0.881), rot=(-0.23, 0, 0), bevel=0.013)
        make_box(f"corvette-seat-harness-trim-{tag}", (0.136, 0.023, 0.038), mats["carbon"], chassis,
                 (sx, 0.244, 0.795), rot=(-0.27, 0, 0), bevel=0.010)
        make_box(f"corvette-seat-harness-inset-{tag}", (0.090, 0.005, 0.015), mats["matte_dark"], chassis,
                 (sx, 0.231, 0.795), rot=(-0.27, 0, 0), bevel=0.002)
        make_box(f"corvette-seat-rail-{tag}", (0.23, 0.382, 0.035), mats["carbon"], chassis, (sx, 0.014, 0.226), bevel=0.011)

        seat_stitching = bmesh.new()
        for direction in (-1, 1):
            for first, second in zip(seat_back_stations[2:7], seat_back_stations[3:8]):
                for step in (0.13, 0.37, 0.61, 0.85):
                    z, width, front, bolster, _rear = (a + (b - a) * step for a, b in zip(first, second))
                    x = sx + direction * width * 0.733
                    y = front - bolster * 0.86 - 0.003
                    thread = ((x - 0.0018, y, z - 0.004), (x + 0.0018, y, z - 0.004),
                              (x + 0.0018, y + 0.002, z + 0.004), (x - 0.0018, y + 0.002, z + 0.004))
                    seat_stitching.faces.new([seat_stitching.verts.new(point) for point in thread])
        finalize_bmesh_object(f"corvette-seat-stitching-{tag}", seat_stitching, stitching, chassis, smooth=False)

        belt_outline = ((side * 0.691, 0.410, 0.796), (side * 0.720, 0.410, 0.784),
                        (side * 0.608, 0.076, 0.308), (side * 0.581, 0.076, 0.318))
        cabin_panel(f"corvette-seatbelt-{tag}", belt_outline, (0, 0.002, 0.001), belt, chassis, bevel=0.0)
        make_box(f"corvette-seatbelt-latch-{tag}", (0.027, 0.048, 0.074), mats["carbon"], chassis,
                 (side * 0.176, 0.101, 0.341), rot=(-0.35, side * -0.18, 0), bevel=0.006)
        make_box(f"corvette-seatbelt-release-{tag}", (0.018, 0.024, 0.006), mats["emblem_red"], chassis,
                 (side * 0.175, 0.114, 0.376), rot=(-0.35, side * -0.18, 0), bevel=0.002)
        sill_rings = []
        for y, inner, outer in ((-0.665, 0.690, 0.866), (-0.610, 0.687, 0.879), (-0.38, 0.702, 0.902),
                               (-0.10, 0.708, 0.914), (0.130, 0.708, 0.910), (0.300, 0.704, 0.896), (0.348, 0.690, 0.863)):
            # The inner trim meets the carpet while the outer lip passes below the door sweep.
            sill_rings.append(((side * inner, y, 0.174), (side * (outer - 0.005), y, 0.160),
                               (side * outer, y, 0.174), (side * 0.850, y, 0.183),
                               (side * 0.826, y, 0.222), (side * (inner + 0.013), y, 0.227),
                               (side * inner, y, 0.218)))
        cabin_loft(f"corvette-sill-step-{tag}", sill_rings, mats["interior"], subsurf=1)
        make_box(f"corvette-sill-kickplate-{tag}", (0.039, 0.44, 0.006), mats["satin_trim"], chassis,
                 (side * 0.775, -0.15, 0.225), bevel=0.003)
        make_box(f"corvette-b-pillar-jamb-{tag}", (0.132, 0.153, 0.515), mats["interior"], chassis,
                 (side * 0.742, 0.369, 0.483), rot=(0.13, side * -0.08, 0), bevel=0.018)

    # Unified C8 Windshield + slim A-Pillars + Header locking flush to Roof!
    def eval_ws(u: float, v: float):
        half_w = 0.72 - v * 0.20
        x = u * half_w
        y = (-0.82 + (u ** 2) * 0.12) * (1.0 - v) + (-0.02 + (u ** 2) * 0.11) * v
        z = (0.722 - (u ** 2) * 0.006) * (1.0 - v) + (1.150 - (u ** 2) * 0.012) * v
        return (x, y, z)

    def eval_roof(u: float, v: float):
        x_front, y_front, z_front = eval_ws(u, 1.0)
        rear_crown = u ** 2
        x = x_front * (1.0 - v) + u * 0.502 * v
        y = (y_front + 0.008) * (1.0 - v) + (0.494 - rear_crown * 0.036) * v
        z = (z_front + 0.004) * (1.0 - v) + (1.145 - rear_crown * 0.018) * v
        z += 0.023 * math.sin(v * math.pi) * (1.0 - rear_crown * 0.7)
        return Vector((x, y, z))

    ws_grid = [[eval_ws(iu / 8.0, iv / 4.0) for iv in range(5)] for iu in range(9)]
    ws_shell = make_mirrored_shell("corvette-windshield", ws_grid, mats["glass"], chassis, subsurf=1, solidify=0.004)
    ws_shell.visible_shadow = False
    make_box("corvette-interior-mirror", (0.19, 0.036, 0.042), mats["matte_dark"], chassis, (0.0, -0.15, 1.080), rot=(-0.10, 0, 0), bevel=0.008)
    make_box("corvette-interior-mirror-stalk", (0.024, 0.075, 0.024), mats["matte_dark"], chassis, (0.0, -0.07, 1.115), rot=(0.68, 0, 0), bevel=0.005)

    hdr_grid = []
    for iu in range(9):
        u = iu / 8.0
        px, py, pz = eval_ws(u, 1.0)
        hdr_grid.append([(px, py - 0.022, pz - 0.004), (px, py + 0.026, pz + 0.005)])
    make_mirrored_shell("corvette-windshield-header", hdr_grid, mats["carbon"], chassis, subsurf=1, solidify=0.016)

    ap_grid = []
    for iv in range(9):
        v = iv / 8.0
        px_i, py_i, pz_i = eval_ws(0.95, v)
        px_o, py_o, pz_o = eval_ws(1.045 - 0.025 * v, v)
        ap_grid.append([(px_i, py_i, pz_i + 0.002), (px_o, py_o + 0.018, pz_o - 0.004)])
    make_mirrored_shell("corvette-a-pillars", ap_grid, mats["carbon"], chassis, subsurf=1, solidify=0.016, weld_center=False)

    for side, piv in ((1, door_l_pivot), (-1, door_r_pivot)):
        tag = "l" if side > 0 else "r"
        # Contour-hugging BVH door card + closed outer/inner door rim cap + frameless raked C8 glass!
        px_d, py_d, pz_d = side * 0.915, -0.64, 0.48

        def door_in_x(yw: float, zw: float, inset: float) -> float:
            hit_d, _, _, _ = master_bvh.ray_cast(Vector((side * 1.25, yw, zw)), Vector((-side, 0.0, 0.0)), 0.7)
            xb = abs(hit_d.x) if hit_d is not None else 0.86
            return side * (xb - inset) - px_d

        def door_point(y, z, inset):
            return (door_in_x(y, z, inset), y - py_d, z - pz_d)

        dc_grid = []
        for y in (-0.600, -0.563, -0.47, -0.35, -0.20, -0.05, 0.10, 0.20, 0.240):
            dc_grid.append([door_point(y, z, depth)
                            for z, depth in ((0.237, 0.025), (0.262, 0.037), (0.337, 0.047),
                                             (0.419, 0.044), (0.506, 0.048), (0.608, 0.043),
                                             (0.694, 0.034), (0.727, 0.035))])
        if side < 0:
            dc_grid = [list(reversed(r)) for r in dc_grid]
        finalize_bmesh_object(f"corvette-door-card-{tag}", build_grid_bmesh(dc_grid), mats["interior"],
                              parent=piv, subsurf_levels=1, solidify_thickness=0.013, solidify_offset=-1.0)

        # Closed perimeter inner door jamb strips spanning skin-to-card gap cleanly when open (inset from closed shutline!)
        rim_top = []
        for iy in range(5):
            yw = -0.58 + (iy / 4.0) * 0.82
            yl = yw - py_d
            x_out = door_in_x(yw, 0.72, 0.012)
            x_in = door_in_x(yw, 0.72, 0.038)
            rim_top.append([(x_out, yl, 0.25), (x_in, yl, 0.25)])
        if side < 0:
            rim_top = [list(reversed(r)) for r in rim_top]
        finalize_bmesh_object(f"corvette-door-silltop-{tag}", build_grid_bmesh(rim_top), mats["interior"], parent=piv, subsurf_levels=0, solidify_thickness=0.010, solidify_offset=-1.0)

        rim_aft = []
        for iz in range(5):
            zw = 0.24 + (iz / 4.0) * 0.48
            x_out = door_in_x(0.24, zw, 0.012)
            x_in = door_in_x(0.24, zw, 0.038)
            rim_aft.append([(x_out, 0.88, zw - pz_d), (x_in, 0.88, zw - pz_d)])
        if side < 0:
            rim_aft = [list(reversed(r)) for r in rim_aft]
        finalize_bmesh_object(f"corvette-door-aftcap-{tag}", build_grid_bmesh(rim_aft), mats["interior"], parent=piv, subsurf_levels=0, solidify_thickness=0.012)

        arm_rings = []
        for y, z, width in ((-0.554, 0.534, 0.014), (-0.497, 0.533, 0.038), (-0.410, 0.518, 0.057),
                            (-0.275, 0.492, 0.057), (-0.108, 0.479, 0.047), (0.067, 0.483, 0.037),
                            (0.185, 0.491, 0.014), (0.210, 0.495, 0.005)):
            x, yl, zl = door_point(y, z, 0.043)
            arm_rings.append(((x, yl, zl - 0.041), (x, yl, zl + 0.029), (x - side * width * 0.73, yl, zl + 0.030),
                              (x - side * width, yl, zl + 0.011), (x - side * width * 0.91, yl, zl - 0.013),
                              (x - side * width * 0.53, yl, zl - 0.032)))
        cabin_loft(f"corvette-door-armrest-{tag}", arm_rings, mats["tension_blue"], piv, subsurf=1)

        bolster = []
        accent = []
        for y, z, height in ((-0.586, 0.653, 0.015), (-0.54, 0.662, 0.056), (-0.432, 0.667, 0.069),
                             (-0.274, 0.658, 0.073), (-0.089, 0.644, 0.080), (0.085, 0.639, 0.088),
                             (0.199, 0.641, 0.056), (0.230, 0.644, 0.023)):
            x, yl, zl = door_point(y, z, 0.035)
            bolster.append(((x, yl, zl - height * 0.59), (x, yl, zl + height * 0.50),
                            (x - side * 0.015, yl, zl + height * 0.41), (x - side * 0.029, yl, zl + height * 0.12),
                            (x - side * 0.030, yl, zl - height * 0.30), (x - side * 0.014, yl, zl - height * 0.56)))
            seam = zl - height * 0.44
            accent.append(((x - side * 0.025, yl, seam - 0.004), (x - side * 0.022, yl, seam + 0.005),
                           (x - side * 0.014, yl, seam + 0.004), (x - side * 0.015, yl, seam - 0.005)))
        cabin_loft(f"corvette-door-bolster-{tag}", bolster, mats["tension_blue"], piv, subsurf=1)
        cabin_loft(f"corvette-door-accent-{tag}", accent, mats["satin_trim"], piv, subsurf=1)

        handle_pocket = [door_point(y, z, 0.050) for y, z in ((-0.548, 0.565), (-0.491, 0.551),
                         (-0.408, 0.556), (-0.402, 0.602), (-0.482, 0.623), (-0.550, 0.614))]
        cabin_panel(f"corvette-door-handle-pocket-{tag}", handle_pocket, (side * 0.008, 0, 0), mats["carbon"], piv, bevel=0.003)
        handle = [door_point(y, z, 0.061) for y, z in ((-0.521, 0.584), (-0.448, 0.574),
                  (-0.424, 0.583), (-0.446, 0.593), (-0.511, 0.601))]
        cabin_panel(f"corvette-door-handle-{tag}", handle, (side * 0.012, 0, 0), mats["satin_trim"], piv, bevel=0.004)
        make_box(f"corvette-door-window-controls-{tag}", (0.043, 0.095, 0.012), mats["carbon"], piv,
                 door_point(-0.429, 0.543, 0.074), rot=(-0.16, 0, side * 0.11), bevel=0.005)
        for index in range(3 if side > 0 else 1):
            make_box(f"corvette-door-window-switch-{tag}-{index}", (0.017, 0.012, 0.005), mats["satin_trim"], piv,
                     door_point(-0.451 + index * 0.018, 0.553 - index * 0.003, 0.073), rot=(-0.16, 0, side * 0.11), bevel=0.001)

        speaker_y, speaker_z = -0.451, 0.368
        speaker_bezel = []
        speaker_grille = []
        for index in range(24):
            angle = index * math.tau / 24
            y_offset, z_offset = math.cos(angle), math.sin(angle)
            speaker_bezel.append(door_point(speaker_y + 0.088 * y_offset + 0.011 * z_offset, speaker_z + 0.079 * z_offset, 0.058))
            speaker_grille.append(door_point(speaker_y + 0.075 * y_offset + 0.009 * z_offset, speaker_z + 0.067 * z_offset, 0.061))
        cabin_panel(f"corvette-door-speaker-bezel-{tag}", speaker_bezel, (side * 0.020, 0, 0), mats["satin_trim"], piv, bevel=0.004)
        speaker_mesh = bmesh.new()
        append_cabin_loft(speaker_mesh, (speaker_grille, [(x + side * 0.007, y, z) for x, y, z in speaker_grille]))
        finalize_bmesh_object(f"corvette-door-speaker-{tag}", speaker_mesh, mats["grille"], piv,
                              bevel_width=0.002, weighted_normal=True, uv_box_project=True)

        pocket_rings = []
        for y, z, width in ((-0.328, 0.325, 0.008), (-0.276, 0.317, 0.022), (-0.161, 0.306, 0.024),
                            (0.023, 0.301, 0.025), (0.168, 0.309, 0.020), (0.201, 0.317, 0.006)):
            x, yl, zl = door_point(y, z, 0.040)
            pocket_rings.append(((x, yl, zl - 0.033), (x, yl, zl + 0.013), (x - side * width, yl, zl + 0.007),
                                 (x - side * width * 0.75, yl, zl - 0.026)))
        cabin_loft(f"corvette-door-storage-pocket-{tag}", pocket_rings, mats["carbon"], piv, subsurf=1)
        make_box(f"corvette-mirror-stalk-{tag}", (0.152, 0.061, 0.066), mats["carbon"], piv, (side * 0.041, 0.085, 0.257), rot=(0, side * -0.22, side * -0.25), bevel=0.012)

        mirror_origin = (side * 0.127, 0.104, 0.303)
        mirror_sections = (
            (-0.085, -0.032, 0.049, 0.017),
            (-0.058, -0.016, 0.084, 0.029),
            (-0.005, -0.006, 0.111, 0.043),
            (0.033, 0.000, 0.107, 0.041),
            (0.049, 0.002, 0.102, 0.038),
        )

        def mirror_ring(mesh, section, scale=1.0, advance=0.0):
            y, cx, width, height = section
            verts = []
            for index in range(16):
                angle = math.tau * index / 16
                c, s = math.cos(angle), math.sin(angle)
                x = cx + width * scale * math.copysign(abs(c) ** .76, c)
                z = height * scale * math.copysign(abs(s) ** .82, s)
                verts.append(mesh.verts.new((side * x, y + advance - 0.14 * x, z - 0.09 * x)))
            return verts

        mirror_shell = bmesh.new()
        rings = [mirror_ring(mirror_shell, section) for section in mirror_sections]
        rings.append(mirror_ring(mirror_shell, mirror_sections[-1], scale=0.78, advance=-0.004))
        mirror_shell.faces.new(rings[0] if side > 0 else tuple(reversed(rings[0])))
        for front, rear in zip(rings, rings[1:]):
            for index in range(len(front)):
                nxt = (index + 1) % len(front)
                face = (front[index], rear[index], rear[nxt], front[nxt])
                mirror_shell.faces.new(face if side > 0 else tuple(reversed(face)))
        mirror_shell.faces.new(tuple(reversed(rings[-1])) if side > 0 else rings[-1])
        finalize_bmesh_object(f"corvette-mirror-cap-{tag}", mirror_shell, mats["paint"], piv, loc=mirror_origin, smooth=True, subsurf_levels=1)

        mirror_glass = bmesh.new()
        lens = mirror_ring(mirror_glass, mirror_sections[-1], scale=0.86, advance=-0.001)
        mirror_glass.faces.new(tuple(reversed(lens)) if side > 0 else lens)
        finalize_bmesh_object(f"corvette-mirror-glass-{tag}", mirror_glass, mats["emblem_silver"], piv, loc=mirror_origin, solidify_thickness=0.009, solidify_offset=-1.0)

        # True raked frameless C8 coupe window hugging A-pillar & roof rail seamlessly!
        p_fb = Vector((door_in_x(-0.628, 0.733, 0.017), -0.628 - py_d, 0.733 - pz_d))
        p_rb = Vector((door_in_x(0.314, 0.786, 0.017), 0.314 - py_d, 0.786 - pz_d))
        dg_grid = []
        for iu in range(9):
            uf = iu / 8.0
            edge = eval_roof(1.0, 0.97 * uf)
            p_top = Vector((side * (edge.x - 0.004) - px_d, edge.y - py_d, edge.z - 0.016 - pz_d))
            row_dg = []
            for iv in range(6):
                vf = iv / 5.0
                pt_dg = p_fb.lerp(p_rb, uf).lerp(p_top, vf)
                row_dg.append((pt_dg.x + side * math.sin(vf * math.pi) * 0.018, pt_dg.y, pt_dg.z))
            dg_grid.append(row_dg)
        if side < 0:
            dg_grid = [list(reversed(r)) for r in dg_grid]
        finalize_bmesh_object(f"corvette-door-glass-{tag}", build_grid_bmesh(dg_grid), mats["glass"], parent=piv, subsurf_levels=0, solidify_thickness=0.004, solidify_offset=-1.0)

        build_side_wishbone_scoop(side, master_bvh, mats, chassis, piv, (side * 0.915, -0.64, 0.48))

    bpy.data.objects.remove(master_obj, do_unlink=True)

    # ==================== 5. FLUSH LOCKED HTC ROOF + HEADLINER & MUSCULAR LT2 V8 ENGINE BAY ====================
    roof_pivot = new_empty("corvette-roof", chassis, (0.0, 0.22, 1.148))
    roof_grid = []
    head_grid = []
    for u in (0.0, 0.125, 0.25, 0.375, 0.50, 0.625, 0.75, 0.875, 0.96, 1.0):
        row = []
        hrow = []
        for v in (0.0, 0.03, 0.16, 0.32, 0.50, 0.68, 0.84, 0.97, 1.0):
            xw, yw, zw = eval_roof(u, v)
            row.append((xw, yw - 0.22, zw - 1.148))
            hrow.append((xw * 0.96, (yw - 0.22) * 0.97, zw - 1.148 - 0.014))
        roof_grid.append(row)
        head_grid.append(hrow)
    make_mirrored_shell("corvette-roof-panel", roof_grid, mats["paint"], roof_pivot, subsurf=2, solidify=0.016)
    make_mirrored_shell("corvette-roof-headliner", head_grid, mats["interior"], roof_pivot, subsurf=1, solidify=0.008)
    roof_seal = []
    for index in range(13):
        edge = eval_roof(1.0, index / 12)
        edge.y -= 0.22
        edge.z -= 1.148
        roof_seal.append([edge + Vector((-0.003, 0.0, -0.009)), edge + Vector((-0.017, 0.0, -0.024))])
    make_mirrored_shell("corvette-roof-side-seal", roof_seal, mats["carbon"], roof_pivot, subsurf=0, solidify=0.004, weld_center=False)

    # The fixed rear windshield spans the roof's rear edge and the HTC nacelles.
    rear_glass = []
    for index in range(9):
        u = index / 8.0
        edge = eval_roof(u * 0.85, 1.0)
        rear_glass.append([(edge.x, edge.y - 0.006, edge.z - 0.017), (u * 0.402, 0.462 + u * 0.015, 0.881)])
    make_mirrored_shell("corvette-cabin-rear-glass", rear_glass, mats["glass"], chassis, subsurf=0, solidify=0.004)

    def nacelle_side_point(x, y, clearance):
        hit, _, _, _ = bvh_body.ray_cast(Vector((x, y, 1.4)), Vector((0.0, 0.0, -1.0)), 1.0)
        return (x, y, hit.z + clearance) if hit is not None else (x, y, 1.04)

    for side in (1, -1):
        tag = "l" if side > 0 else "r"
        nacelle = []
        for u in (0.0, 0.10, 0.30, 0.50, 0.70, 0.90, 1.0):
            edge = eval_roof(0.85 + u * 0.19, 1.0)
            nacelle.append([
                (side * edge.x, edge.y - 0.012 - u * 0.006, edge.z - 0.022 - u * 0.016),
                (side * (edge.x + u * 0.035), edge.y + 0.017, edge.z - 0.028 - u * 0.055),
                nacelle_side_point(side * (0.484 + u * 0.109), 0.558, -0.003),
                nacelle_side_point(side * (0.488 + u * 0.118), 0.698, -0.010),
            ])
        if side < 0:
            nacelle = [list(reversed(row)) for row in nacelle]
        finalize_bmesh_object(f"corvette-nacelle-front-{tag}", build_grid_bmesh(nacelle), mats["paint"], chassis, subsurf_levels=1, solidify_thickness=0.012)

    # Leave space for the stowed hardtop above the engine.
    engine_bay = new_empty("corvette-lt2-engine", chassis, (0.0, 1.22, 0.462))
    make_box("corvette-engine-floor", (0.74, 1.48, 0.04), mats["matte_dark"], engine_bay, (0, 0.04, -0.11), bevel=0.006)
    make_box("corvette-engine-front-wall", (0.72, 0.05, 0.28), mats["interior"], engine_bay, (0, -0.70, 0.02), bevel=0.006)
    make_box("corvette-engine-rear-wall", (0.72, 0.05, 0.28), mats["interior"], engine_bay, (0, 0.76, 0.02), bevel=0.006)
    for side in (1, -1):
        make_box(f"corvette-engine-wall-{side}", (0.045, 1.46, 0.28), mats["interior"], engine_bay, (side * 0.35, 0.03, 0.02), bevel=0.008)
        make_box(f"corvette-engine-apron-{side}", (0.14, 1.48, 0.024), mats["carbon"], engine_bay, (side * 0.38, 0.03, 0.165), bevel=0.008)
        make_box(f"corvette-engine-xbrace-{side}", (0.030, 0.98, 0.024), mats["satin_trim"], engine_bay, (side * 0.18, 0.02, 0.195), rot=(0, 0, side * 0.30), bevel=0.004)
        make_box(f"corvette-engine-pad-{side}", (0.07, 0.07, 0.03), mats["engine_alloy"], engine_bay, (side * 0.30, -0.44, 0.175), bevel=0.005)
    make_box("corvette-engine-block", (0.60, 0.80, 0.20), mats["engine_alloy"], engine_bay, (0, 0.02, -0.02), bevel=0.016)
    make_box("corvette-lt2-plenum", (0.52, 0.70, 0.12), mats["engine_red"], engine_bay, (0, 0.02, 0.130), bevel=0.022)
    make_box("corvette-lt2-airbox", (0.42, 0.24, 0.12), mats["carbon"], engine_bay, (0, 0.50, 0.08), bevel=0.012)
    for side in (1, -1):
        tag = "l" if side > 0 else "r"
        make_box(f"corvette-lt2-vc-{tag}", (0.15, 0.72, 0.10), mats["engine_red"], engine_bay, (side * 0.31, 0.02, 0.075), rot=(0, side * -0.24, 0), bevel=0.014)
        make_box(f"corvette-lt2-rail-{tag}", (0.042, 0.68, 0.042), mats["engine_alloy"], engine_bay, (side * 0.18, 0.02, 0.172), bevel=0.010)
    for idx in range(4):
        ry = -0.21 + idx * 0.145
        make_box(f"corvette-lt2-runner-{idx}", (0.56, 0.048, 0.030), mats["engine_alloy"], engine_bay, (0, ry, 0.184), bevel=0.008)

    rear_bvh = BVHTree.FromObject(rear_skin, bpy.context.evaluated_depsgraph_get())

    def deck_point(x, y, lift):
        origin = Vector((x, y, 1.4)) - rear_location
        hit, _, _, _ = rear_bvh.ray_cast(origin, Vector((0.0, 0.0, -1.0)), 1.0)
        if hit is None:
            raise ValueError(f"Rear deck trim extends past skin at {(x, y)}")
        return hit + Vector((0.0, 0.0, lift))

    def vent_grid(side, length_start, length_end, width_start, width_end, lift, segments):
        rows = []
        for i in range(segments + 1):
            y = length_start + (length_end - length_start) * i / segments
            inset = (y - 0.93) * 0.058
            edges = (width_start - inset, width_end - inset)
            rows.append([deck_point(side * x, y, lift) for x in (edges if side > 0 else reversed(edges))])
        return rows

    for side in (1, -1):
        grille = vent_grid(side, 0.93, 1.53, 0.089, 0.258, 0.004, 12)
        finalize_bmesh_object(f"corvette-deck-vent-{side}", build_grid_bmesh(grille), mats["grille"], rear_pivot, solidify_thickness=0.003, uv_box_project=True)
        for li in range(7):
            y = 0.976 + li * 0.082
            slat = vent_grid(side, y, y + 0.018, 0.098, 0.248, 0.008, 1)
            finalize_bmesh_object(f"corvette-deck-slat-{side}-{li}", build_grid_bmesh(slat), mats["carbon"], rear_pivot, solidify_thickness=0.006, bevel_width=0.002)

    # ==================== 6. SCULPTED 3D REAR FASCIA, CHECKMARK TAILLIGHTS & VALANCE ====================
    build_sculpted_rear_fascia(mats, chassis)

    # ==================== 7. STAGGERED 20"/21" TRUE Y-FORK 5-SPLIT-STAR E-RAY WHEELS ====================
    def build_wheel(name_prefix: str, side: int, is_front: bool, loc):
        outer_r = 0.340 if is_front else 0.362
        rim_r = outer_r * 0.78
        tire_w = 0.255 if is_front else 0.325

        steer_obj = new_empty(name_prefix, chassis, loc)
        make_box(
            f"{name_prefix}-caliper",
            (0.062, 0.105, outer_r * 0.44),
            mats["caliper"],
            steer_obj,
            (side * 0.014, rim_r * 0.56 if is_front else -rim_r * 0.56, 0.02),
            bevel=0.014,
        )
        make_underbody_tubes(f"{name_prefix}-hub-carrier", [
            (((-side * 0.188, 0.0, -0.006), 0.031), ((-side * 0.153, 0.0, 0.0), 0.054),
             ((-side * 0.096, 0.0, 0.0), 0.072), ((-side * 0.010, 0.0, 0.0), 0.061)),
            (((-side * 0.173, 0.005, -0.114), 0.025), ((-side * 0.103, 0.0, -0.045), 0.034),
             ((-side * 0.102, 0.013, 0.047), 0.035), ((-side * 0.164, 0.039, 0.131), 0.024)),
        ], mats["axle_casting"], steer_obj)
        spin_obj = new_empty(f"{name_prefix}-spin", steer_obj)

        bm_t = bmesh.new()
        profile = [
            (rim_r * 0.97, -tire_w * 0.45),
            (outer_r * 0.91, -tire_w * 0.50),
            (outer_r * 0.99, -tire_w * 0.46),
            (outer_r, -tire_w * 0.34),
            (outer_r, tire_w * 0.34),
            (outer_r * 0.99, tire_w * 0.46),
            (outer_r * 0.91, tire_w * 0.50),
            (rim_r * 0.97, tire_w * 0.45),
        ]
        rings = []
        for si in range(36):
            a = (si / 36) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            rings.append([bm_t.verts.new((px, py * ca, py * sa)) for (py, px) in profile])
        for si in range(36):
            r0 = rings[si]
            r1 = rings[(si + 1) % 36]
            for pk in range(len(profile) - 1):
                bm_t.faces.new((r0[pk], r0[pk + 1], r1[pk + 1], r1[pk]))
        finalize_bmesh_object(f"{name_prefix}-tire", bm_t, mats["tire"], spin_obj, smooth=True)

        bm_bar = bmesh.new()
        bmesh.ops.create_cone(bm_bar, cap_ends=False, cap_tris=False, segments=32, radius1=rim_r * 0.96, radius2=rim_r * 0.96, depth=tire_w * 0.88)
        bmesh.ops.rotate(bm_bar, cent=(0, 0, 0), matrix=Euler((0, math.pi / 2, 0)).to_matrix(), verts=bm_bar.verts[:])
        finalize_bmesh_object(f"{name_prefix}-barrel", bm_bar, mats["matte_dark"], spin_obj, smooth=True, solidify_thickness=0.006, solidify_offset=-1.0)

        bm_lip = bmesh.new()
        lip_prof = [(rim_r * 0.95, -0.012), (rim_r * 1.005, -0.010), (rim_r * 1.005, 0.012), (rim_r * 0.95, 0.010)]
        lip_rings = []
        for si in range(36):
            a = (si / 36) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            lip_rings.append([bm_lip.verts.new((side * (tire_w * 0.44 + lx), ly * ca, ly * sa)) for (ly, lx) in lip_prof])
        for si in range(36):
            r0 = lip_rings[si]
            r1 = lip_rings[(si + 1) % 36]
            for pk in range(len(lip_prof)):
                pk2 = (pk + 1) % len(lip_prof)
                bm_lip.faces.new((r0[pk], r0[pk2], r1[pk2], r1[pk]))
        finalize_bmesh_object(f"{name_prefix}-rim-lip", bm_lip, mats["silver_wheel"], spin_obj, smooth=True)

        bm_rot = bmesh.new()
        bmesh.ops.create_cone(bm_rot, cap_ends=True, cap_tris=False, segments=32, radius1=rim_r * 0.78, radius2=rim_r * 0.78, depth=0.026)
        bmesh.ops.rotate(bm_rot, cent=(0, 0, 0), matrix=Euler((0, math.pi / 2, 0)).to_matrix(), verts=bm_rot.verts[:])
        finalize_bmesh_object(f"{name_prefix}-rotor", bm_rot, mats["rotor"], spin_obj, loc=(side * 0.018, 0, 0), smooth=True, uv_box_project=True)

        bm_spokes = bmesh.new()
        r_hub = 0.044
        r_fork = 0.112
        r_out = rim_r * 0.97
        x_hub = side * (tire_w * 0.36)
        x_mid = side * (tire_w * 0.40)
        x_out = side * (tire_w * 0.445)

        def add_quad_beam(p_a, p_b, w_a, w_b, dir_a, dir_b, x_a, x_b, t_a=0.011, t_b=0.008):
            nya, nza = math.cos(dir_a) * w_a, -math.sin(dir_a) * w_a
            nyb, nzb = math.cos(dir_b) * w_b, -math.sin(dir_b) * w_b
            v0 = bm_spokes.verts.new((x_a - side * t_a, p_a[0] - nya, p_a[1] - nza))
            v1 = bm_spokes.verts.new((x_a - side * t_a, p_a[0] + nya, p_a[1] + nza))
            v2 = bm_spokes.verts.new((x_b - side * t_b, p_b[0] + nyb, p_b[1] + nzb))
            v3 = bm_spokes.verts.new((x_b - side * t_b, p_b[0] - nyb, p_b[1] - nzb))
            v4 = bm_spokes.verts.new((x_a + side * t_a, p_a[0] - nya, p_a[1] - nza))
            v5 = bm_spokes.verts.new((x_a + side * t_a, p_a[0] + nya, p_a[1] + nza))
            v6 = bm_spokes.verts.new((x_b + side * t_b, p_b[0] + nyb, p_b[1] + nzb))
            v7 = bm_spokes.verts.new((x_b + side * t_b, p_b[0] - nyb, p_b[1] - nzb))
            for f in ((v0, v1, v2, v3), (v4, v7, v6, v5), (v0, v3, v7, v4), (v1, v5, v6, v2), (v0, v4, v5, v1), (v3, v2, v6, v7)):
                bm_spokes.faces.new(f)

        r_hub = 0.044
        r_fork = 0.132
        for s in range(5):
            base_a = (s / 5.0) * math.tau
            p_hub = (math.sin(base_a) * r_hub, math.cos(base_a) * r_hub)
            p_fork = (math.sin(base_a) * (r_fork + 0.004), math.cos(base_a) * (r_fork + 0.004))
            add_quad_beam(p_hub, p_fork, 0.020, 0.016, base_a, base_a, x_hub - side * 0.010, x_mid, 0.015, 0.012)
            for spread in (-1, 1):
                a_start = base_a + spread * 0.032
                p_start = (math.sin(a_start) * (r_fork + 0.006), math.cos(a_start) * (r_fork + 0.006))
                a_out = base_a + spread * 0.215
                p_rim = (math.sin(a_out) * r_out, math.cos(a_out) * r_out)
                add_quad_beam(p_start, p_rim, 0.012, 0.009, base_a, a_out, x_mid, x_out + side * 0.005, 0.012, 0.010)

        finalize_bmesh_object(f"{name_prefix}-spokes", bm_spokes, mats["silver_wheel"], spin_obj, smooth=True, bevel_width=0.002)

        bm_hub = bmesh.new()
        bmesh.ops.create_cone(bm_hub, cap_ends=True, cap_tris=False, segments=20, radius1=0.062, radius2=0.048, depth=0.046)
        bmesh.ops.rotate(bm_hub, cent=(0, 0, 0), matrix=Euler((0, math.pi / 2, 0)).to_matrix(), verts=bm_hub.verts[:])
        finalize_bmesh_object(f"{name_prefix}-hub", bm_hub, mats["silver_wheel"], spin_obj, loc=(side * (tire_w * 0.40), 0, 0), smooth=True)

    build_wheel("corvette-steer-fl", 1, True, (0.818, -1.29, 0.340))
    build_wheel("corvette-steer-fr", -1, True, (-0.818, -1.29, 0.340))
    build_wheel("corvette-wheel-rl", 1, False, (0.850, 1.433, 0.362))
    build_wheel("corvette-wheel-rr", -1, False, (-0.850, 1.433, 0.362))

    reshape_finished_surface(rear_skin, rear_deck_seat_surface)
    reshape_finished_surface(bpy.data.objects["corvette-rear-spoiler-base"], lower_spoiler_return_surface)

    # Save visible state in GLB so export_apply=True bakes Mirror + Subsurf + Solidify on ALL meshes including HTC roof!
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_add_webp=False,
    )

    total_tris = 0
    deps = bpy.context.evaluated_depsgraph_get()
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            eo = ob.evaluated_get(deps)
            me = eo.to_mesh()
            me.calc_loop_triangles()
            total_tris += len(me.loop_triangles)
            eo.to_mesh_clear()

    print(f"CORVETTE_BLENDER tris={total_tris} glb={GLB_OUT} bytes={os.path.getsize(GLB_OUT)}")


build_corvette()
