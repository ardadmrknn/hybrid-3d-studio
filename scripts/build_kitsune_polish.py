"""Fit the rigged Kitsune-09 GLB to its turnarounds and repair sleeve skinning.

Usage: python scripts/build_kitsune_polish.py source.glb fitted.glb
Requires NumPy. Keep the rigged source separate from the fitted export.
"""

import argparse
import json
from pathlib import Path
import struct

import numpy as np


def smoothstep(value, low, high):
    fraction = np.clip((value - low) / (high - low), 0.0, 1.0)
    return fraction**2 * (3 - 2 * fraction)


def band(value, start, peak_start, peak_end, end):
    return smoothstep(value, start, peak_start) * (1 - smoothstep(value, peak_end, end))


def fit_surface(positions):
    x, y, z = positions.T
    lateral = np.abs(x)
    result = positions.copy()

    # Shape the outer sleeve and shoulder seam while retaining the collar opening.
    shoulder = band(y, .57, .64, .77, .814) * smoothstep(lateral, .095, .164)
    result[:, 0] -= np.sign(x) * .014 * shoulder
    coat_depth = band(y, .64, .72, .76, .815)
    result[:, 2] -= .075 * z * coat_depth

    # Pull in the abdominal plate and jacket hem, with a soft transition into the belt.
    waist = band(y, .478, .553, .591, .641) * (1 - smoothstep(lateral, .093, .163))
    result[:, 0] -= .035 * x * waist
    result[:, 2] -= .105 * (z - .005) * waist

    # Angle each tread inward around its ankle, and give the instep more volume.
    tread = 1 - smoothstep(y, .020, .071)
    stance = smoothstep(lateral, .058, .150)
    result[:, 0] -= np.sign(x) * .0095 * tread * stance
    instep = band(y, .025, .049, .063, .100) * smoothstep(z, -.041, .043)
    result[:, 2] += .023 * instep
    return result


def read_glb(path):
    source = path.read_bytes()
    magic, version, file_length, json_length, json_type = struct.unpack_from('<4sIIII', source)
    if (magic, version, file_length, json_type) != (b'glTF', 2, len(source), 0x4E4F534A):
        raise ValueError('Expected a glTF 2.0 binary with a valid JSON chunk')
    binary_header = 20 + json_length
    binary_length, binary_type = struct.unpack_from('<II', source, binary_header)
    if binary_type != 0x004E4942 or binary_header + 8 + binary_length != len(source):
        raise ValueError('Expected a single, complete BIN chunk')
    return json.loads(source[20:binary_header]), bytearray(source[binary_header + 8:])


def write_glb(path, document, binary):
    data = json.dumps(document, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    data += b' ' * (-len(data) % 4)
    header = struct.pack('<4sIIII', b'glTF', 2, 28 + len(data) + len(binary), len(data), 0x4E4F534A)
    path.write_bytes(header + data + struct.pack('<II', len(binary), 0x004E4942) + binary)


def vector_accessor(document, binary, accessor_id, gltf_type='VEC3', component_type=5126):
    accessor = document['accessors'][accessor_id]
    view = document['bufferViews'][accessor['bufferView']]
    if (accessor['type'], accessor['componentType'], view['buffer']) != (gltf_type, component_type, 0) or 'sparse' in accessor:
        raise ValueError(f'Kitsune accessor {accessor_id} does not match the expected dense {gltf_type}')
    width = 16 if gltf_type == 'MAT4' else int(gltf_type[-1])
    dtype = np.dtype({5121: 'u1', 5126: '<f4'}[component_type])
    return np.ndarray(
        (accessor['count'], width), dtype=dtype, buffer=binary,
        offset=view.get('byteOffset', 0) + accessor.get('byteOffset', 0),
        strides=(view.get('byteStride', width * dtype.itemsize), dtype.itemsize),
    )


def preserve_face_orientation(original, fitted, faces):
    # The source contains long, thin triangles. Project any folded triangle back
    # onto a valid plane while moving coincident vertices together across seams.
    _, weld = np.unique(original, axis=0, return_inverse=True)
    bind_corners = original[faces]
    bind_normals = np.cross(bind_corners[:, 1] - bind_corners[:, 0], bind_corners[:, 2] - bind_corners[:, 0])
    bind_areas = np.linalg.norm(bind_normals, axis=1)
    valid = bind_areas > 1e-10
    faces = faces[valid]
    minimum_areas = bind_areas[valid] * .18
    bind_normals = bind_normals[valid] / bind_areas[valid, None]
    weld_count = weld.max() + 1
    for _ in range(24):
        corners = fitted[faces]
        normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
        signed_areas = np.einsum('ij,ij->i', normal, bind_normals)
        repair = signed_areas < minimum_areas * .5
        if not repair.any():
            return fitted
        corners = corners[repair]
        edges = np.roll(corners, -1, axis=1) - np.roll(corners, 1, axis=1)
        gradients = np.cross(edges, bind_normals[repair, None, :])
        gradients[:, :, 1] = 0
        needed = (minimum_areas[repair] - signed_areas[repair]) / np.sum(gradients**2, axis=(1, 2))
        correction = gradients * needed[:, None, None]
        affected = weld[faces[repair]].ravel()
        totals = np.zeros((weld_count, 3))
        np.add.at(totals, affected, correction.reshape(-1, 3))
        counts = np.bincount(affected, minlength=weld_count)
        fitted += (totals / np.maximum(counts[:, None], 1))[weld]
    raise ValueError('Fitting could not preserve every nondegenerate face')


def triangle_indices(document, binary, accessor_id):
    accessor = document['accessors'][accessor_id]
    view = document['bufferViews'][accessor['bufferView']]
    index_types = {5121: 'u1', 5123: '<u2', 5125: '<u4'}
    return np.frombuffer(
        binary, dtype=index_types[accessor['componentType']], count=accessor['count'],
        offset=view.get('byteOffset', 0) + accessor.get('byteOffset', 0),
    ).reshape(-1, 3)


def fit_normals(original, normals):
    # The cofactor of the deformation Jacobian transports smooth normals across UV seams.
    step = 1e-5
    tangents = [(fit_surface(original + axis) - fit_surface(original - axis)) / (2 * step)
                for axis in step * np.eye(3)]
    x_axis, y_axis, z_axis = tangents
    cofactors = np.stack((np.cross(y_axis, z_axis), np.cross(z_axis, x_axis), np.cross(x_axis, y_axis)), axis=1)
    determinant = np.einsum('ij,ij->i', x_axis, cofactors[:, 0, :])
    if determinant.min() <= 0:
        raise ValueError('The fit folded part of the skin')
    transported = np.einsum('ij,ijk->ik', normals, cofactors)
    return transported / np.linalg.norm(transported, axis=1, keepdims=True)


def fit_sleeve_weights(document, binary, mesh_node, attributes, positions):
    skin = document['skins'][mesh_node['skin']]
    joint_names = [document['nodes'][index]['name'] for index in skin['joints']]
    inverse_binds = vector_accessor(document, binary, skin['inverseBindMatrices'], 'MAT4')
    bind_centers = np.linalg.inv(inverse_binds.reshape(-1, 4, 4).transpose(0, 2, 1))[:, :3, 3]
    joints = vector_accessor(document, binary, attributes['JOINTS_0'], 'VEC4', 5121)
    weights = vector_accessor(document, binary, attributes['WEIGHTS_0'], 'VEC4')
    dense = np.zeros((len(positions), len(joint_names)))
    np.add.at(dense, (np.arange(len(positions))[:, None], joints), weights)

    # UV and normal seams split vertices. Use a single influence vector per bind
    # position so these coincident points cannot separate under an elbow bend.
    unique, group, counts = np.unique(positions, axis=0, return_inverse=True, return_counts=True)
    totals = np.zeros((len(unique), len(joint_names)))
    np.add.at(totals, group, dense)
    average = (totals / counts[:, None])[group]
    lateral, height, _ = positions.T
    for side, sign in (('l', 1), ('r', -1)):
        upper, forearm, hand = [joint_names.index(f'{bone}_{side}') for bone in ('upper_arm', 'forearm', 'hand')]
        elbow = bind_centers[forearm]
        arm_axis = bind_centers[hand] - bind_centers[upper]
        arm_axis /= np.linalg.norm(arm_axis)
        position_along_arm = (positions - elbow) @ arm_axis
        wrist = (bind_centers[hand] - elbow) @ arm_axis
        forearm_mix = smoothstep(position_along_arm, -.072, .075)
        hand_mix = smoothstep(position_along_arm, wrist - .043, wrist + .033)

        # Feather into the imported shoulder and wrist skin, outside the torso.
        coverage = band(height, .482, .545, .664, .741) * smoothstep(sign * lateral, .130, .155)
        affected = coverage > 0
        local = average[affected] * (1 - coverage[affected, None])
        sleeve_mix = (1 - hand_mix[affected]) * coverage[affected]
        local[:, upper] += (1 - forearm_mix[affected]) * sleeve_mix
        local[:, forearm] += forearm_mix[affected] * sleeve_mix
        local[:, hand] += hand_mix[affected] * coverage[affected]
        indices = np.argsort(-local, axis=1)[:, :4]
        values = np.take_along_axis(local, indices, axis=1)
        values /= values.sum(axis=1, keepdims=True)
        joints[affected] = np.where(values > 0, indices, 0)
        weights[affected] = values


def make_skinned_mesh_scene_root(document, mesh_node):
    # Blender groups the skinned mesh and rig under an identity organizer. Keep
    # the rig in that group and expose the skinned mesh directly under the scene.
    nodes = document['nodes']
    mesh_index = nodes.index(mesh_node)
    parent_indices = [i for i, node in enumerate(nodes) if mesh_index in node.get('children', [])]
    if not parent_indices:
        return
    parent_index, = parent_indices
    parent = nodes[parent_index]
    roots = [scene['nodes'] for scene in document['scenes'] if parent_index in scene.get('nodes', [])]
    animated = {channel['target'].get('node') for clip in document.get('animations', []) for channel in clip['channels']}
    referenced = {ref for skin in document['skins'] for ref in (*skin['joints'], skin.get('skeleton'))}
    if (set(parent) - {'name', 'children'} or parent_index in animated | referenced or not roots
            or any(parent_index in node.get('children', []) for node in nodes)):
        raise ValueError('Expected the Kitsune skin under its static identity organizer')
    parent['children'].remove(mesh_index)
    for scene_nodes in roots:
        scene_nodes.append(mesh_index)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        parser.error('Choose separate source and output paths')

    document, binary = read_glb(args.source)
    mesh_node, = (node for node in document['nodes'] if 'mesh' in node and 'skin' in node)
    primitive, = document['meshes'][mesh_node['mesh']]['primitives']
    attributes = primitive['attributes']
    positions = vector_accessor(document, binary, attributes['POSITION'])
    normals = vector_accessor(document, binary, attributes['NORMAL'])
    original = positions.astype(np.float64)
    if (np.max(np.abs(original), axis=0) > [.36, 1.01, .13]).any() or abs(original[:, 1].min()) > 1e-4:
        raise ValueError('Expected the centered, upright Kitsune bind mesh at unit height')

    faces = triangle_indices(document, binary, primitive['indices'])
    fitted = preserve_face_orientation(original, fit_surface(original), faces)
    updated_normals = fit_normals(original, normals)
    if not np.isfinite(fitted).all() or not np.isfinite(updated_normals).all():
        raise ValueError('Fitting produced invalid vertex data')
    positions[:] = fitted
    normals[:] = updated_normals
    fit_sleeve_weights(document, binary, mesh_node, attributes, positions.astype(np.float64))
    accessor = document['accessors'][attributes['POSITION']]
    accessor['min'] = positions.min(axis=0).tolist()
    accessor['max'] = positions.max(axis=0).tolist()
    make_skinned_mesh_scene_root(document, mesh_node)
    write_glb(args.output, document, binary)


if __name__ == '__main__':
    main()
