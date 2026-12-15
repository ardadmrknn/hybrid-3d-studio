"""Resize the embedded metallic-roughness atlas of a LocalMesh GLB.

Requires Pillow. Example: python scripts/resize_pbr_atlas.py source.glb output.glb 2048
"""

import argparse
import io
import json
import struct
from pathlib import Path

from PIL import Image


def resize_atlas(source: Path, target: Path, limit: int) -> None:
    if source.resolve() == target.resolve():
        raise ValueError("Use a separate output file")
    data = source.read_bytes()
    magic, version, byte_length, metadata_size, metadata_tag = struct.unpack_from("<4sIIII", data)
    if (magic, version, byte_length, metadata_tag) != (b"glTF", 2, len(data), 0x4E4F534A):
        raise ValueError("Expected a complete glTF 2.0 binary")
    document = json.loads(data[20:20 + metadata_size])
    binary_size, binary_tag = struct.unpack_from("<II", data, 20 + metadata_size)
    original = memoryview(data)[28 + metadata_size:]
    if binary_tag != 0x004E4942 or binary_size != len(original) or len(document["buffers"]) != 1:
        raise ValueError("Expected one embedded binary chunk")

    pbr = document["materials"][0]["pbrMetallicRoughness"]
    texture = document["textures"][pbr["metallicRoughnessTexture"]["index"]]
    image_number = texture["extensions"]["EXT_texture_webp"]["source"]
    image_view = document["images"][image_number]["bufferView"]
    repacked = bytearray()
    for index, view in enumerate(document["bufferViews"]):
        start = view.get("byteOffset", 0)
        payload = original[start:start + view["byteLength"]]
        if index == image_view:
            with Image.open(io.BytesIO(payload)) as source_image:
                image = source_image.convert("RGB")
            if max(image.size) <= limit:
                raise ValueError(f"Metallic-roughness texture is already {image.size}")
            image.thumbnail((limit, limit), Image.Resampling.BOX)
            output = io.BytesIO()
            image.save(output, "WEBP", quality=94, method=6, exact=True)
            payload = output.getvalue()
        view["byteOffset"] = len(repacked)
        view["byteLength"] = len(payload)
        repacked.extend(payload)
        repacked.extend(b"\0" * (-len(repacked) % 4))

    document["buffers"][0]["byteLength"] = len(repacked)
    metadata = json.dumps(document, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    header = struct.pack("<4sIIII", b"glTF", 2, 28 + len(metadata) + len(repacked), len(metadata), 0x4E4F534A)
    target.write_bytes(header + metadata + struct.pack("<II", len(repacked), 0x004E4942) + repacked)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("size", type=int)
    args = parser.parse_args()
    resize_atlas(args.source, args.target, args.size)
