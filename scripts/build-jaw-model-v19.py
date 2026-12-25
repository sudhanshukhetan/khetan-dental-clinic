#!/usr/bin/env python3
"""Teeth v19: transform shipped v18 jaw.glb.b64 in place (same topology).

- Front crowns (k<=3) shortened 20% about the gumline, then every tooth
  seated so tips meet at the bite plane (occlusion contact, anterior
  overbite). Gum margin displaced toward the tips (papilla/scallop
  geometry) so visible crown length really drops ~20% at the front.
- Molar occlusal cusp grooves displaced into the chewing surface.
- Gum cut edges rounded (inward pull + Laplacian smoothing).
Source model: "Dental Jaw Model" by vinish.dev, CC BY 4.0, modified.
Usage: python3 scripts/build-jaw-model-v19.py [in.b64] [out.b64]
"""
import base64, json, struct, sys
import numpy as np

inp = sys.argv[1] if len(sys.argv) > 1 else "public/models/jaw.glb.b64"
out = sys.argv[2] if len(sys.argv) > 2 else inp
raw = bytearray(base64.b64decode(open(inp).read()))
jl = struct.unpack("<I", raw[12:16])[0]
gltf = json.loads(raw[20:20 + jl])
bin_off = 20 + jl + 8

def view_bytes(vi):
    v = gltf["bufferViews"][vi]
    return bin_off + v.get("byteOffset", 0), v["byteLength"]

def get_pos(mesh):
    a = gltf["accessors"][mesh["primitives"][0]["attributes"]["POSITION"]]
    off, ln = view_bytes(a["bufferView"])
    return np.frombuffer(bytes(raw[off:off + ln]), dtype=np.float32).reshape(-1, 3).astype(np.float64), off

def get_idx(mesh):
    a = gltf["accessors"][mesh["primitives"][0]["indices"]]
    off, ln = view_bytes(a["bufferView"])
    return np.frombuffer(bytes(raw[off:off + ln]), dtype=np.uint32).reshape(-1, 3)

def put_pos(mesh, v):
    a = gltf["accessors"][mesh["primitives"][0]["attributes"]["POSITION"]]
    off, _ = view_bytes(a["bufferView"])
    vv = v.astype(np.float32)
    raw[off:off + vv.nbytes] = vv.tobytes()
    a["min"] = vv.min(0).tolist(); a["max"] = vv.max(0).tolist()
    # recompute smooth normals
    f = get_idx(mesh)
    n = np.zeros_like(v)
    tri = v[f]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    for i in range(3):
        np.add.at(n, f[:, i], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    na = gltf["accessors"][mesh["primitives"][0]["attributes"]["NORMAL"]]
    noff, _ = view_bytes(na["bufferView"])
    nn = n.astype(np.float32)
    raw[noff:noff + nn.nbytes] = nn.tobytes()

LOWER_DY = 6.0  # lowerArch node translation y (world = local + 6)
report = []
for node in gltf["nodes"]:
    if "mesh" not in node:
        continue
    name = node["name"]
    mesh = gltf["meshes"][node["mesh"]]
    v, _ = get_pos(mesh)
    if name.startswith("tooth_"):
        fdi = int(name.split("_")[1]); k = fdi % 10; up = fdi < 30
        # world-space y for reasoning
        wy = v[:, 1] + (0 if up else LOWER_DY)
        gumline = 9.0 if up else -10.0
        if k <= 3:
            # shorten crown 20% about gumline (tip moves toward gum)
            crown = (wy < gumline) if up else (wy > gumline)
            wy[crown] = gumline + (wy[crown] - gumline) * 0.80
            v[:, 1] = wy - (0 if up else LOWER_DY)
        if k >= 6:
            # cusp grooves: depress occlusal table along central fissures
            tip = wy.min() if up else wy.max()
            occ = (wy < tip + 2.2) if up else (wy > tip - 2.2)
            cx, cz = v[:, 0].mean(), v[:, 2].mean()
            nx = (v[:, 0] - cx) / max(v[:, 0].max() - v[:, 0].min(), 1e-6)
            nz = (v[:, 2] - cz) / max(v[:, 2].max() - v[:, 2].min(), 1e-6)
            fiss = np.exp(-(nx / 0.10) ** 2) + np.exp(-(nz / 0.10) ** 2)
            depth = np.clip(fiss, 0, 1.4) * 0.55
            v[occ, 1] += (depth[occ] if up else -depth[occ])  # into tooth
            wy = v[:, 1] + (0 if up else LOWER_DY)
        # seat to occlusion: anterior overbite, posterior contact at y~0
        if up:
            target = -1.5 if k <= 3 else -0.15
            shift = target - wy.min()
        else:
            target = 0.35 if k <= 3 else 0.0
            shift = target - wy.max()
        v[:, 1] += shift
        put_pos(mesh, v)
        report.append((name, round(float(shift), 2)))
    elif name.startswith("gum"):
        up = name == "gumUpper"
        wy = v[:, 1] + (0 if up else LOWER_DY)
        margin = 9.0 if up else -10.0
        # distance from margin into gum body
        d = (wy - margin) if up else (margin - wy)
        band = np.clip(1 - np.maximum(d, 0) / 7.0, 0, 1) ** 1.5
        # front-ness: anterior gum follows shortened front crowns most
        front = np.clip((v[:, 2] - (2 if up else 48)) / 18, 0, 1)
        # papilla phase along arch arc
        zz = v[:, 2] if up else v[:, 2] - 46
        arc = np.arctan2(v[:, 0], zz + 18) * 40.0
        papilla = (0.5 + 0.5 * np.cos(2 * np.pi * arc / 7.6)) ** 2
        # scallop: margin reaches toward tip at papillae, recedes at necks;
        # base advance covers the 20% front-crown shortening + seating
        advance = band * (front * 3.1 + (1 - front) * 1.7 + papilla * 0.55 - (1 - papilla) * 0.18)
        v[:, 1] += (-advance if up else advance)
        # rounded cut edge: pull far edge inward toward arch centre
        edge = np.clip((np.abs(wy - margin) - 9) / 4, 0, 1)
        v[:, 0] *= 1 - 0.07 * edge
        zz2 = v[:, 2] if up else v[:, 2] - 46
        v[:, 2] -= np.sign(zz2) * edge * 0.8
        # Laplacian smoothing (rounded, no slab facets)
        f = get_idx(mesh)
        adj = [[] for _ in range(len(v))]
        for a, b, c in f:
            adj[a] += [b, c]; adj[b] += [a, c]; adj[c] += [a, b]
        adj = [np.unique(a) if a else np.array([], dtype=int) for a in adj]
        for _ in range(3):
            nv = v.copy()
            for i, nb in enumerate(adj):
                if len(nb):
                    nv[i] = v[i] * 0.72 + v[nb].mean(0) * 0.28
            v = nv
        put_pos(mesh, v)
        report.append((name, "papilla/scallop+rounded"))

gltf["asset"]["generator"] = "build-jaw-model-v19.py"
gltf["asset"]["extras"] = {"modelVersion": "v19"}
js = json.dumps(gltf).encode()
js += b" " * ((4 - len(js) % 4) % 4)
blob = bytes(raw[bin_off:])
glb = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))
glb += struct.pack("<II", len(js), 0x4E4F534A) + js
glb += struct.pack("<II", len(blob), 0x004E4942) + blob
open(out, "w").write(base64.b64encode(glb).decode())
print("wrote", out, len(glb), "bytes")
for r in report:
    print(r)
