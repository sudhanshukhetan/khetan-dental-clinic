#!/usr/bin/env python3
"""Build jaw.glb.b64 v17 from Vinish "Dental Jaw Model" (CC BY 4.0).

Usage: python3 scripts/build-jaw-model-v17.py <vinish-dental-jaw-model.glb> [out.b64]
Source: https://vinish.dev/free-3d-models/dentist (credit vinish.dev, CC BY 4.0).
Changes: plaster bases/hinge removed, 28 teeth split into FDI nodes,
wisdom teeth derived from second molars, gums cropped to alveolar band
and recoloured, arches seated at bite plane y=0 (mm), smooth normals,
gingival stipple vertex colours. Inspect/X-ray pulp overlays are drawn
by the viewer. Requires trimesh+numpy (build-time only).
"""
import collections, json, struct, sys
import numpy as np
import trimesh

src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else "public/models/jaw.glb.b64"
scene = trimesh.load(src)
geoms = list(scene.geometry.values())  # plastic, chrome, enamel, root, gum, plaster
enamel, root, gum = geoms[2], geoms[3], geoms[4]
BITE = 35.3  # mm, occlusal plane in source

def components(g):
    v = np.asarray(g.vertices) * 1000.0
    f = np.asarray(g.faces)
    key = np.round(v * 20).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    parent = list(range(len(f)))
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    first = {}
    for i, tri in enumerate(f):
        for vi in tri:
            k = inv[vi]
            if k in first:
                a, b = find(i), find(first[k])
                if a != b: parent[a] = b
            else:
                first[k] = i
    groups = collections.defaultdict(list)
    for i in range(len(f)): groups[find(i)].append(i)
    parts = []
    for idx in groups.values():
        ff = f[idx]
        used, remap = np.unique(ff, return_inverse=True)
        parts.append((v[used], remap.reshape(-1, 3)))
    return parts

def arch_order(parts):
    # order around arch: angle from centre behind front teeth
    return sorted(parts, key=lambda p: np.arctan2(p[0][:, 0].mean(), p[0][:, 2].mean() + 18))

e_parts = components(enamel); r_parts = components(root)
upper_e = arch_order([p for p in e_parts if p[0][:, 1].mean() > BITE])
lower_e = arch_order([p for p in e_parts if p[0][:, 1].mean() < BITE])
upper_r = arch_order([p for p in r_parts if p[0][:, 1].mean() > BITE])
lower_r = arch_order([p for p in r_parts if p[0][:, 1].mean() < BITE])
assert len(upper_e) == len(lower_e) == 14, (len(upper_e), len(lower_e))
# arch_order goes patient-right posterior -> front -> left posterior when
# viewed from front (+z toward viewer, +x viewer-right = patient left)
UP = [17,16,15,14,13,12,11,21,22,23,24,25,26,27]
LO = [47,46,45,44,43,42,41,31,32,33,34,35,36,37]
# verify side convention: first part x should be negative (patient right)
assert upper_e[0][0][:,0].mean() < 0 and upper_e[-1][0][:,0].mean() > 0

def merge(parts):
    vs, fs, off = [], [], 0
    for v, f in parts:
        vs.append(v); fs.append(f + off); off += len(v)
    return np.vstack(vs), np.vstack(fs)

teeth = {}
for fdi, e, r in zip(UP, upper_e, upper_r): teeth[fdi] = merge([e, r])
for fdi, e, r in zip(LO, lower_e, lower_r): teeth[fdi] = merge([e, r])

# wisdom teeth: second molar scaled 0.86, shifted posteriorly
for src_fdi, dst, dz in [(17,18,-7.0),(27,28,-7.0),(47,48,-7.0),(37,38,-7.0)]:
    v, f = teeth[src_fdi]
    c = v.mean(0); v2 = (v - c) * 0.86 + c + np.array([np.sign(c[0])*1.5, 0, dz])
    teeth[dst] = (v2, f)

g_parts = components(gum)
g_upper = max(g_parts, key=lambda p: p[0][:,1].mean())
g_lower = min(g_parts, key=lambda p: p[0][:,1].mean())

def crop_gum(part, upper):
    v, f = part
    v = v.copy()
    # stretch posterior to cover wisdom teeth
    post = v[:,2] < -8
    v[post,2] = -8 + (v[post,2] + 8) * 1.65
    # soft-cap height: compress beyond alveolar band instead of slicing
    if upper:
        # taper ridge: higher gum pulls back/inward (no vertical slab)
        h = np.clip((v[:,1] - (BITE + 7)) / 12, 0, 1)
        v[:,2] -= h * 2.2 * np.clip((v[:,2] + 5) / 30, 0, 1)
        v[:,0] *= 1 - 0.10 * h
        over = v[:,1] > BITE + 16
        v[over,1] = BITE + 16 + (v[over,1] - BITE - 14) * 0.3
    else:
        # deepen shallow lower gum and taper inward
        margin = BITE - 7.5
        below = v[:,1] < margin
        v[below,1] = margin - (margin - v[below,1]) * 1.9
        h = np.clip((margin - v[:,1]) / 12, 0, 1)
        v[:,2] -= h * 3.5 * np.clip((v[:,2] + 5) / 30, 0, 1)
        v[:,0] *= 1 - 0.10 * h
        over = v[:,1] < BITE - 14
        v[over,1] = BITE - 14 + (v[over,1] - BITE + 16) * 0.3
    # Laplacian smoothing: soften papilla spikes/slab facets
    adj=[[] for _ in range(len(v))]
    for a,b,c in f:
        adj[a]+= [b,c]; adj[b]+=[a,c]; adj[c]+=[a,b]
    for _ in range(3):
        nv=v.copy()
        for i,nb in enumerate(adj):
            if nb: nv[i]=v[i]*0.55+v[np.unique(nb)].mean(0)*0.45
        v=nv
    return v, f

gums = {"gumUpper": crop_gum(g_upper, True), "gumLower": crop_gum(g_lower, False)}

def smooth_normals(v, f):
    n = np.zeros_like(v)
    tri = v[f]
    fn = np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0])
    for i in range(3): np.add.at(n, f[:,i], fn)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    return n / np.maximum(ln, 1e-9)

def gum_colors(v, upper):
    # coral-pink gingiva: darker attached, lighter margin, stipple speckle
    t = np.clip((v[:,1] - (BITE - 12)) / 24, 0, 1)
    if not upper: t = 1 - t
    base = np.array([0.78,0.42,0.44]); margin = np.array([0.88,0.55,0.55])
    col = base[None,:] + (margin-base)[None,:] * t[:,None]
    sp = 1 + 0.05*np.sin(v[:,0]*7.1)*np.sin(v[:,1]*6.3)*np.sin(v[:,2]*7.7)
    return np.clip(col * sp[:,None], 0, 1).astype(np.float32)

PIVOT = np.array([0.0, BITE + 6, -46.0])  # TMJ-ish hinge, source mm
meshes = []  # (name, verts, faces, material, colors|None, arch)
for fdi in sorted(teeth):
    v, f = teeth[fdi]
    meshes.append((f"tooth_{fdi}", v, f, 0, None, "upper" if fdi < 30 else "lower"))
for name, (v, f) in gums.items():
    up = name == "gumUpper"
    meshes.append((name, v, f, 1, gum_colors(v, up), "upper" if up else "lower"))

# ---- GLB writer ----
bin_parts, views, accessors, gltf_meshes, nodes = [], [], [], [], []
offset = 0
def add_buffer(arr, target):
    global offset
    data = arr.tobytes()
    pad = (4 - len(data) % 4) % 4
    bin_parts.append(data + b"\0"*pad)
    views.append({"buffer":0,"byteOffset":offset,"byteLength":len(data),"target":target})
    offset += len(data) + pad
    return len(views)-1
def add_accessor(view, ctype, count, typ, mn=None, mx=None):
    a = {"bufferView":view,"componentType":ctype,"count":count,"type":typ}
    if mn is not None: a["min"], a["max"] = mn, mx
    accessors.append(a); return len(accessors)-1

upper_children, lower_children = [], []
for name, v, f, mat, colors, arch in meshes:
    vv = v.copy(); vv[:,1] -= BITE
    if arch == "lower": vv = vv - (PIVOT - np.array([0,BITE,0]))
    vv = vv.astype(np.float32)
    n = smooth_normals(vv.astype(np.float64), f).astype(np.float32)
    attrs = {
        "POSITION": add_accessor(add_buffer(vv,34962),5126,len(vv),"VEC3",vv.min(0).tolist(),vv.max(0).tolist()),
        "NORMAL": add_accessor(add_buffer(n,34962),5126,len(n),"VEC3"),
    }
    if colors is not None:
        attrs["COLOR_0"] = add_accessor(add_buffer(colors,34962),5126,len(colors),"VEC3")
    idx = f.astype(np.uint32).ravel()
    prim = {"attributes":attrs,"indices":add_accessor(add_buffer(idx,34963),5125,len(idx),"SCALAR"),"material":mat}
    gltf_meshes.append({"name":name,"primitives":[prim]})
    nodes.append({"name":name,"mesh":len(gltf_meshes)-1})
    (upper_children if arch=="upper" else lower_children).append(len(nodes)-1)

upper_node = len(nodes); nodes.append({"name":"upperArch","children":upper_children})
lower_node = len(nodes)
nodes.append({"name":"lowerArch","children":lower_children,
              "translation":[float(PIVOT[0]),float(PIVOT[1]-BITE),float(PIVOT[2])]})
root_node = len(nodes); nodes.append({"name":"jaw","children":[upper_node,lower_node]})

gltf = {
  "asset":{"version":"2.0","generator":"build-jaw-model-v17.py",
    "copyright":"\"Dental Jaw Model\" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0; modified",
    "extras":{"modelVersion":"v17"}},
  "scene":0,"scenes":[{"nodes":[root_node]}],
  "nodes":nodes,"meshes":gltf_meshes,
  "materials":[
    {"name":"Enamel","pbrMetallicRoughness":{"baseColorFactor":[0.965,0.925,0.85,1],"roughnessFactor":0.32,"metallicFactor":0}},
    {"name":"Gingiva","pbrMetallicRoughness":{"baseColorFactor":[1,1,1,1],"roughnessFactor":0.52,"metallicFactor":0}},
  ],
  "accessors":accessors,"bufferViews":views,
  "buffers":[{"byteLength":offset}],
}
js = json.dumps(gltf).encode(); js += b" " * ((4 - len(js)%4)%4)
blob = b"".join(bin_parts)
glb = struct.pack("<III",0x46546C67,2,12+8+len(js)+8+len(blob))
glb += struct.pack("<II",len(js),0x4E4F534A)+js
glb += struct.pack("<II",len(blob),0x004E4942)+blob
import base64
open(out,"w").write(base64.b64encode(glb).decode())
print(f"wrote {out}: glb {len(glb)} bytes, {len(meshes)} meshes, teeth {sorted(teeth)}")
