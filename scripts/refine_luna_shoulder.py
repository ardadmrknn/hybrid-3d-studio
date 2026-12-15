"""Smooth Luna's left shoulder skinning while preserving the original GLB payloads.

Requires NumPy and SciPy. Run on the rig before the shoulder correction:
    python scripts/refine_luna_shoulder.py source.glb corrected.glb
"""

import argparse
import json
import struct
from pathlib import Path

import numpy as np
from scipy import sparse


def smoothstep(values, start, end):
    phase = np.clip((values - start) / (end - start), 0, 1)
    return phase * phase * (3 - 2 * phase)


def refine_shoulder(source: Path, target: Path) -> int:
    if source.resolve() == target.resolve():
        raise ValueError("Use a separate output file")
    data = bytearray(source.read_bytes())
    magic, version, byte_length, json_length, json_tag = struct.unpack_from("<4sIIII", data)
    if (magic, version, byte_length, json_tag) != (b"glTF", 2, len(data), 0x4E4F534A):
        raise ValueError("Expected a complete glTF 2.0 binary")
    binary_length, binary_tag = struct.unpack_from("<II", data, 20 + json_length)
    binary_start = 28 + json_length
    document = json.loads(data[20:20 + json_length])
    if binary_tag != 0x004E4942 or binary_length != len(data) - binary_start or len(document["buffers"]) != 1:
        raise ValueError("Expected one embedded binary chunk")

    def array(accessor_id):
        accessor = document["accessors"][accessor_id]
        view = document["bufferViews"][accessor["bufferView"]]
        dtype = np.dtype({5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[accessor["componentType"]])
        width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[accessor["type"]]
        if view.get("byteStride", dtype.itemsize * width) != dtype.itemsize * width or "sparse" in accessor:
            raise ValueError("Expected tightly packed attributes")
        offset = binary_start + view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        return np.ndarray((accessor["count"], width), dtype, data, offset)

    mesh, = document["meshes"]
    primitive, = mesh["primitives"]
    skin, = document["skins"]
    bones = [document["nodes"][index]["name"] for index in skin["joints"]]
    if len(bones) != 19 or primitive.get("mode", 4) != 4:
        raise ValueError("Expected Luna's 19-joint triangle mesh")
    attributes = primitive["attributes"]
    positions = array(attributes["POSITION"])
    joints = array(attributes["JOINTS_0"])
    weights = array(attributes["WEIGHTS_0"])
    triangles = array(primitive["indices"]).reshape(-1, 3)

    # Weld UV seam duplicates in the adjacency graph. Keep the render mesh intact.
    quantized = np.round(positions.astype(np.float64) * 1e6).astype(np.int32)
    _, first, remap = np.unique(quantized, axis=0, return_index=True, return_inverse=True)
    remap = remap.reshape(-1)
    surface = positions[first]
    x, y, _ = surface.T
    influence = smoothstep(x, .024, .041) * (1 - smoothstep(x, .085, .111))
    influence *= smoothstep(y, .674, .702) * (1 - smoothstep(y, .783, .821))

    welded = remap[triangles]
    edges = np.concatenate((welded[:, [0, 1]], welded[:, [1, 2]], welded[:, [0, 2]]))
    edges = np.unique(np.sort(edges, axis=1), axis=0)
    edges = edges[edges[:, 0] != edges[:, 1]]
    edges = edges[(influence[edges[:, 0]] > 0) | (influence[edges[:, 1]] > 0)]
    start, end = edges.T
    length = np.linalg.norm(surface[start] - surface[end], axis=1)
    edge_weights = 1 / np.maximum(length, .001)
    graph = sparse.csr_matrix(
        (np.tile(edge_weights, 2), (np.r_[start, end], np.r_[end, start])),
        shape=(len(first), len(first)), dtype=np.float64,
    )
    degree = np.asarray(graph.sum(1)).reshape(-1)
    degree = np.where(degree > 0, degree, 1)

    vertex_weights = np.zeros((len(first), len(bones)), dtype=np.float64)
    rows = np.repeat(remap, joints.shape[1])
    np.add.at(vertex_weights, (rows, joints.reshape(-1)), weights.reshape(-1))
    epsilon = np.finfo(float).eps
    vertex_weights /= np.maximum(vertex_weights.sum(1, keepdims=True), epsilon)
    shoulder = [bones.index(name) for name in ("chest", "shoulder_l", "upper_arm_l", "forearm_l")]
    original = vertex_weights[:, shoulder]
    filtered = original.copy()
    smoothing = influence[:, None] * .62
    for _ in range(240):
        neighboring = (graph @ filtered) / degree[:, None]
        filtered += smoothing * (neighboring - filtered)
    filtered *= original.sum(1, keepdims=True) / np.maximum(filtered.sum(1, keepdims=True), epsilon)
    vertex_weights[:, shoulder] = filtered

    changed = np.flatnonzero(influence[remap] > 0)
    replacement = vertex_weights[remap[changed]]
    order = np.argsort(replacement, axis=1)[:, -4:][:, ::-1]
    best = np.take_along_axis(replacement, order, axis=1)
    normalized = (best / best.sum(axis=1, keepdims=True)).astype(weights.dtype)
    joints[changed] = np.where(normalized > 0, order, 0)
    weights[changed] = normalized
    target.write_bytes(data)
    return len(changed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    args = parser.parse_args()
    print(f"Refined {refine_shoulder(args.source, args.target):,} Luna shoulder vertices")
