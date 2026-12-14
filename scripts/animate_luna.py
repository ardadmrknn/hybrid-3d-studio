"""Bake Luna's studio motions into the rigged glTF binary.

Run: python scripts/animate_luna.py rigged.glb animated.glb
The rig uses glTF axes (+Y up, +Z front) and translation-only bind transforms.
"""

import argparse
import json
import math
import struct
from pathlib import Path


FPS = 24
TAU = math.tau
# Hip lift sampled from the lowest boot vertex across the walk cycle.
WALK_FLOOR_LIFT = (
    .0122, .0108, .0100, .0074, .0063, .0080, .0106, .0116,
    .0116, .0110, .0104, .0081, .0077, .0096, .0119, .0125,
)


def walk_floor_lift(phase):
    sample = (phase % 1) * len(WALK_FLOOR_LIFT)
    index = math.floor(sample)
    fraction = sample - index
    before = WALK_FLOOR_LIFT[index]
    after = WALK_FLOOR_LIFT[(index + 1) % len(WALK_FLOOR_LIFT)]
    return before + (after - before) * fraction + .001


def idle(t):
    breath = math.sin(TAU * t)
    look = math.sin(2 * TAU * t)
    return {
        "spine": (0.8 * breath, 0, 0),
        "chest": (1.3 * breath, 1.8 * look, 0.6 * breath),
        "head": (-1.5 + 1.1 * breath, 8 * look, 2.5 * breath),
        "upper_arm_l": (-1.5 * breath, 0, 2 + breath),
        "upper_arm_r": (1.5 * breath, 0, -2 - breath),
        "forearm_l": (-5 - 1.5 * breath, 0, 0),
        "forearm_r": (-5 - 1.5 * breath, 0, 0),
    }


def walk(t):
    step = math.sin(TAU * t)
    passing = math.cos(TAU * t)
    left_knee = 5 + 31 * max(0, -passing) ** 2
    right_knee = 5 + 31 * max(0, passing) ** 2
    return {
        "hips": (0, 2.8 * step, 1.7 * passing),
        "spine": (2, -2.5 * step, -1.7 * passing),
        "chest": (1, -3.2 * step, 0),
        "head": (-2, 1.6 * step, -0.8 * passing),
        "thigh_l": (-22 * step - 0.50 * left_knee, 0, 1),
        "thigh_r": (22 * step - 0.50 * right_knee, 0, -1),
        "shin_l": (left_knee, 0, 0),
        "shin_r": (right_knee, 0, 0),
        "foot_l": (14 * step - 0.42 * left_knee, 0, 0),
        "foot_r": (-14 * step - 0.42 * right_knee, 0, 0),
        "upper_arm_l": (16 * step, 0, 4),
        "upper_arm_r": (-16 * step, 0, -4),
        "forearm_l": (-11 + 6 * step, 0, 0),
        "forearm_r": (-11 - 6 * step, 0, 0),
    }


def wave(t):
    beat = math.sin(3 * TAU * t)
    sway = math.sin(TAU * t)
    return {
        "hips": (0, -3, 1),
        "chest": (-1.5, 3.5, -2.5 + sway),
        "head": (1, -7, -5 + 2 * sway),
        "shoulder_l": (-2, 0, 12),
        "upper_arm_l": (10, 0, 55),
        "forearm_l": (25, 1.5 * beat, 67 + 5 * beat),
        "hand_l": (2, -10 + 3 * beat, 14 * beat),
        "upper_arm_r": (3, 0, -5),
        "forearm_r": (5, 0, -2),
    }


def hover(t):
    lift = math.sin(TAU * t)
    return {
        "spine": (3 + 1.8 * lift, 0, 0),
        "head": (-4, 6 * lift, 3 * lift),
        "thigh_l": (-22 + 4 * lift, 0, 4),
        "thigh_r": (-12 - 4 * lift, 0, -4),
        "shin_l": (34 + 5 * lift, 0, 0),
        "shin_r": (22 - 4 * lift, 0, 0),
        "foot_l": (-4, 0, 0),
        "foot_r": (2, 0, 0),
        "upper_arm_l": (6, 0, 25 + 4 * lift),
        "upper_arm_r": (6, 0, -25 - 4 * lift),
        "forearm_l": (18, 0, 6),
        "forearm_r": (18, 0, -6),
    }


def quaternion(angles):
    """Convert XYZ Euler angles in degrees to glTF's [x, y, z, w]."""
    x, y, z = (math.radians(angle) / 2 for angle in angles)
    cx, cy, cz = math.cos(x), math.cos(y), math.cos(z)
    sx, sy, sz = math.sin(x), math.sin(y), math.sin(z)
    return (
        sx * cy * cz + cx * sy * sz,
        cx * sy * cz - sx * cy * sz,
        cx * cy * sz + sx * sy * cz,
        cx * cy * cz - sx * sy * sz,
    )


def append_accessor(document, binary, rows, kind):
    offset = len(binary)
    values = [value for row in rows for value in row]
    binary.extend(struct.pack(f"<{len(values)}f", *values))
    views = document["bufferViews"]
    views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(binary) - offset})
    accessor = {"bufferView": len(views) - 1, "componentType": 5126, "count": len(rows), "type": kind}
    if kind == "SCALAR":
        accessor.update(min=[values[0]], max=[values[-1]])
    accessors = document["accessors"]
    accessors.append(accessor)
    return len(accessors) - 1


def embed_animations(source, target):
    data = source.read_bytes()
    magic, version, total, json_size, json_tag = struct.unpack_from("<5I", data)
    if (magic, version, total, json_tag) != (0x46546C67, 2, len(data), 0x4E4F534A):
        raise ValueError("Expected a complete glTF 2.0 binary")
    document = json.loads(data[20:20 + json_size])
    if not document.get("skins") or document.get("animations"):
        raise ValueError("Expected Luna's unanimated rig")
    binary_size, binary_tag = struct.unpack_from("<2I", data, 20 + json_size)
    binary = bytearray(data[28 + json_size:])
    if (binary_size, binary_tag) != (len(binary), 0x004E4942):
        raise ValueError("Invalid glTF binary chunk")
    document["animations"] = []

    nodes = document["nodes"]
    hips = next(index for index, node in enumerate(nodes) if node.get("name") == "hips")
    hip_x, hip_y, hip_z = nodes[hips]["translation"]
    names = {node["name"]: index for index, node in enumerate(nodes) if "name" in node}

    for name, duration, motion in (
        ("idle", 4, idle), ("walk", 1.2, walk), ("wave", 2.4, wave), ("hover", 3.2, hover),
    ):
        frames = math.ceil(FPS * duration)
        phases = [frame / frames for frame in range(frames + 1)]
        poses = [motion(phase) for phase in phases]
        time = append_accessor(document, binary, [(p * duration,) for p in phases], "SCALAR")
        clip = {"name": name, "samplers": [], "channels": []}

        def append_track(node, path, rows, kind):
            output = append_accessor(document, binary, rows, kind)
            clip["channels"].append({
                "sampler": len(clip["samplers"]), "target": {"node": node, "path": path},
            })
            clip["samplers"].append({"input": time, "output": output, "interpolation": "LINEAR"})

        for bone in poses[0]:
            append_track(names[bone], "rotation", [quaternion(pose[bone]) for pose in poses], "VEC4")

        if name == "hover":
            append_track(hips, "translation", [
                (hip_x, hip_y + 0.084 + 0.017 * math.sin(TAU * phase), hip_z) for phase in phases
            ], "VEC3")
        if name == "walk":
            append_track(hips, "translation", [
                (
                    hip_x + .005 * math.cos(TAU * phase),
                    hip_y - .020 + .009 * math.cos(2 * TAU * phase) + walk_floor_lift(phase),
                    hip_z,
                )
                for phase in phases
            ], "VEC3")
        if name == "wave":
            append_track(hips, "translation", [(hip_x, hip_y + .001, hip_z)] * len(phases), "VEC3")
        document["animations"].append(clip)

    document["buffers"][0]["byteLength"] = len(binary)
    metadata = json.dumps(document, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    metadata += b" " * (-len(metadata) % 4)
    size = 28 + len(metadata) + len(binary)
    target.write_bytes(
        struct.pack("<5I", magic, version, size, len(metadata), json_tag) + metadata
        + struct.pack("<2I", len(binary), 0x004E4942) + binary
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rigged_source", type=Path)
    parser.add_argument("animated_target", type=Path)
    args = parser.parse_args()
    embed_animations(args.rigged_source, args.animated_target)
