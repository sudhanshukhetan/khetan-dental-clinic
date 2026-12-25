#!/usr/bin/env python3
"""Build public/models/jaw.glb.b64 from BodyParts3D anatomical meshes.

The GLB is written base64-encoded (wrapped text) so the model can be
stored/pushed as a plain-text file; components/JawViewer.tsx decodes it
in the browser. Pass an output path ending in .glb to write raw binary.

Source: BodyParts3D, (c) The Database Center for Life Science,
licensed under CC Attribution 4.0 International
(https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html).
Archive: isa_BP3D_4.0_obj_99.zip from the BodyParts3D download page.

Usage: python3 scripts/build-jaw-model.py /path/to/isa_BP3D_4.0_obj_99.zip

The dataset contains 28 permanent teeth (no third molars) plus upper and
lower gingiva as separate meshes. Wisdom teeth (18/28/38/48) are derived
from the second molars, scaled down and seated distally, so the viewer can
present a full 32-tooth dentition. Node names carry FDI numbers
(tooth11 ... tooth48, gumUpper, gumLower) for click selection, arch
isolation and jaw-open animation in components/JawViewer.tsx.
"""
import base64
import json
import math
import struct
import sys
import zipfile

import numpy as np

# FDI -> FMA concept id (isa_parts_list_e.txt); element OBJ file ids are
# resolved through isa_element_parts.txt passed as the third argument.
TEETH = {
    11: "FMA55681", 12: "FMA55680", 13: "FMA55798", 14: "FMA55689",
    15: "FMA55688", 16: "FMA55698", 17: "FMA55697",
    21: "FMA55682", 22: "FMA55683", 23: "FMA55799", 24: "FMA55690",
    25: "FMA55691", 26: "FMA55699", 27: "FMA55700",
    31: "FMA57143", 32: "FMA57141", 33: "FMA55687", 34: "FMA55693",
    35: "FMA55692", 36: "FMA55704", 37: "FMA55703",
    41: "FMA57142", 42: "FMA57140", 43: "FMA55686", 44: "FMA55694",
    45: "FMA55695", 46: "FMA55705", 47: "FMA55706",
}
GUMS = {"gumUpper": "FMA59763", "gumLower": "FMA59764"}
# wisdom FDI -> (second molar FDI, first molar FDI)
WISDOM = {18: (17, 16), 28: (27, 26), 38: (37, 36), 48: (47, 46)}


def read_obj(zf, member):
    verts, faces = [], []
    with zf.open(member) as fh:
        for raw in fh:
            line = raw.decode("utf-8", "ignore").strip()
            if line.startswith("v "):
                verts.append([float(x) for x in line.split()[1:4]])
            elif line.startswith("f "):
                idx = [int(p.split("/")[0]) - 1 for p in line.split()[1:]]
                for i in range(1, len(idx) - 1):
                    faces.append([idx[0], idx[i], idx[i + 1]])
    return np.array(verts, dtype=np.float64), np.array(faces, dtype=np.int64)


def to_scene(v):
    """BodyParts3D LPS millimetres -> viewer coords (patient left on
    screen right, y up, anterior toward viewer), still in millimetres.
    Verified by render: anterior is -y in the source data."""
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1)


def weld(verts, faces):
    key = np.round(verts, 3)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    faces = inv[faces]
    keep = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])
    faces = faces[keep]
    # drop unused verts
    used = np.unique(faces)
    remap = -np.ones(len(np.unique(key, axis=0)), dtype=np.int64)
    remap[used] = np.arange(len(used))
    uniq = np.unique(key, axis=0)
    return uniq[used], remap[faces]


def smooth_normals(verts, faces):
    n = np.zeros_like(verts)
    tri = verts[faces]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    for c in range(3):
        np.add.at(n, faces[:, c], fn)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    return n / np.maximum(ln, 1e-12)


def tooth_colors(verts, upper):
    """Ivory gradient: warmer/darker at the neck, brighter translucent
    look toward the incisal/occlusal edge; roots more saturated dentin."""
    y = verts[:, 1]
    lo, hi = y.min(), y.max()
    t = (y - lo) / max(hi - lo, 1e-9)  # 0 bottom .. 1 top
    # crown fraction: upper teeth crown is the lower part, lower teeth upper
    crown = (1 - t) if upper else t
    neck = np.exp(-((crown - 0.45) ** 2) / 0.02)
    root = np.clip((0.45 - crown) / 0.45, 0, 1)
    edge = np.clip((crown - 0.8) / 0.2, 0, 1)
    base = np.array([0.90, 0.84, 0.70])  # ivory, linear-srgb
    col = np.tile(base, (len(verts), 1))
    col *= (1 - 0.10 * neck[:, None] * np.array([0.6, 0.9, 1.4]))
    col = col * (1 - root[:, None] * 0.16) + root[:, None] * np.array([0.10, 0.045, -0.02])
    col += edge[:, None] * np.array([0.03, 0.035, 0.045])
    # subtle per-vertex mottling so enamel is not flat plastic
    m = 0.012 * np.sin(verts[:, 0] * 2.1 + verts[:, 1] * 3.7) * np.sin(verts[:, 2] * 2.9)
    col *= (1 + m[:, None])
    return np.clip(col, 0, 1).astype(np.float32)


def gum_colors(verts):
    """Natural pink with stippled mottling and slightly deeper tone in
    the vestibule (far from the tooth row)."""
    base = np.array([0.56, 0.17, 0.20])  # natural pink, linear-srgb
    n = (
        np.sin(verts[:, 0] * 1.7 + verts[:, 2] * 1.3)
        * np.sin(verts[:, 1] * 2.3 - verts[:, 0] * 0.9)
        + 0.5 * np.sin(verts[:, 0] * 5.1) * np.sin(verts[:, 2] * 4.3)
    )
    col = np.tile(base, (len(verts), 1)) * (1 + 0.045 * n[:, None] * np.array([1.0, 0.7, 0.7]))
    return np.clip(col, 0, 1).astype(np.float32)



def ridge_geometry(parts, order, upper):
    """Alveolar ridge volume covering the roots.

    BodyParts3D gingiva is only the mucosal collar/palate/floor; without a
    ridge the root apices spike through it. Sweep a teardrop cross-section
    along the arch through the tooth centroids: wide over the roots,
    narrowing toward the neck so crowns stay clear.
    """
    stations = []
    for fdi in order:
        v = parts[f"tooth{fdi}"][0]
        size = v.max(0) - v.min(0)
        # centre on the root mass (apices splay away from crown centroid)
        root_half = v[v[:, 1] > np.median(v[:, 1])] if upper else v[v[:, 1] < np.median(v[:, 1])]
        cen = root_half.mean(0)
        tip = v[:, 1].min() if upper else v[:, 1].max()
        apex = v[:, 1].max() if upper else v[:, 1].min()
        height = abs(apex - tip)
        # centre of the root mass, a little past mid-root toward the apex
        cy = tip + (apex - tip) * (0.63 if upper else 0.56)
        stations.append((cen, cy, max(size[0], size[2]) + (2.5 if upper else 2.0), height * (0.62 if upper else 0.68)))
    # Catmull-Rom sample the arch centreline
    pts = np.array([[c[0], cy, c[2]] for c, cy, _, _ in stations])
    widths = np.array([w for _, _, w, _ in stations])
    heights = np.array([h for _, _, _, h in stations])
    samples = []
    SEG = 10
    for i in range(len(pts) - 1):
        p0 = pts[max(i - 1, 0)]; p1 = pts[i]; p2 = pts[i + 1]; p3 = pts[min(i + 2, len(pts) - 1)]
        for j in range(SEG):
            t = j / SEG
            pos = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t**2
                         + (-p0 + 3 * p1 - 3 * p2 + p3) * t**3)
            w = widths[i] * (1 - t) + widths[i + 1] * t
            h = heights[i] * (1 - t) + heights[i + 1] * t
            # gentle root-eminence bulge at each tooth station
            bulge = 1 + 0.05 * math.cos(t * math.pi * 2)
            samples.append((pos, w * bulge, h))
    samples.append((pts[-1], widths[-1], heights[-1]))
    # extend centreline beyond wisdom teeth so taper happens past them,
    # not over their roots
    for _ in range(8):
        d0 = samples[0][0] - samples[1][0]
        samples.insert(0, (samples[0][0] + d0, samples[0][1], samples[0][2]))
        d1 = samples[-1][0] - samples[-2][0]
        samples.append((samples[-1][0] + d1, samples[-1][1], samples[-1][2]))
    # taper both posterior ends closed
    for k in range(10):
        f = (k + 1) / 11
        samples[k] = (samples[k][0], samples[k][1] * (0.35 + 0.65 * f), samples[k][2] * (0.45 + 0.55 * f))
        samples[-1 - k] = (samples[-1 - k][0], samples[-1 - k][1] * (0.35 + 0.65 * f), samples[-1 - k][2] * (0.45 + 0.55 * f))
    RING = 28
    verts, faces = [], []
    for i, (pos, w, h) in enumerate(samples):
        prev = samples[max(i - 1, 0)][0]; nxt = samples[min(i + 1, len(samples) - 1)][0]
        tan = nxt - prev; tan[1] = 0
        tan /= max(np.linalg.norm(tan), 1e-9)
        normal = np.array([-tan[2], 0, tan[0]])
        for j in range(RING):
            a = j / RING * math.pi * 2
            sa, ca = math.sin(a), math.cos(a)
            # teardrop: full width over roots (sa>0 for upper), narrow at neck
            root_side = sa if upper else -sa
            wscale = 0.72 + 0.28 * max(root_side, 0) ** 0.7
            off = normal * (ca * w / 2 * wscale) + np.array([0, sa * h / 2, 0])
            verts.append(pos + off)
    for i in range(len(samples) - 1):
        for j in range(RING):
            a = i * RING + j; b = i * RING + (j + 1) % RING
            c = a + RING; d = b + RING
            faces.append([a, c, b]); faces.append([b, c, d])
    # end caps (fan to centre points pushed slightly outward)
    for end, flip in ((0, True), (len(samples) - 1, False)):
        pos = samples[end][0]
        prev = samples[1][0] if end == 0 else samples[-2][0]
        direction = pos - prev; direction[1] = 0
        direction /= max(np.linalg.norm(direction), 1e-9)
        ci = len(verts)
        verts.append(pos + direction * 2.0)
        base = end * RING
        for j in range(RING):
            a = base + j; b = base + (j + 1) % RING
            faces.append([ci, a, b] if flip else [ci, b, a])
    verts = np.array(verts); faces = np.array(faces)
    return verts, faces

def _smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _laplacian(v, f, iters=2, lam=0.3):
    v = v.copy()
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    e = np.vstack([e, e[:, ::-1]])
    for _ in range(iters):
        acc = np.zeros_like(v); cnt = np.zeros(len(v))
        np.add.at(acc, e[:, 0], v[e[:, 1]]); np.add.at(cnt, e[:, 0], 1)
        v = v + lam * (acc / np.maximum(cnt, 1)[:, None] - v)
    return v


def _posterior(v, z_front):
    """0 anterior .. 1 at the posterior ends (z_front = anterior-most z)."""
    t = np.clip(((z_front - 45) - v[:, 2]) / 14, 0, 1)
    return t * t * (3 - 2 * t)


def reshape_gums(parts, bite_y):
    """v16: posterior gingiva extended with rounded caps over the
    molars (gingiva/ridge only, teeth untouched), ridge end-cap
    spike/speck smoothed, warmer ivory enamel, softer/thinner X-Ray
    pulp (no red spider), Inspect root-axis 0.62 with larger pulp
    chamber and tapered canal, thicker Inside teardrop pulp;
    footer "Model v16", extras modelVersion=v16.
    v18: centrals/lower fronts narrower+shorter, midline closed, lower arch raised (3deg slider=closed bite), detached gum flaps collapsed, margin ribbon seated, gum laplacian-rounded + scallop/papilla colours; v15: viewer-only (always-on gum-band clipping incl. jaw-open/X-Ray,
dark radiograph X-Ray with pulp, enamel gradient/canine shading,
Inspect root-axis 0.72 + crown widen + incisal flatten, Inside thinner
enamel/softer dentin/teardrop pulp); GLB asset unchanged from v14,
footer "Model v15".
    v14: shipped GLB restored to original v6 BodyParts3D teeth/gingiva
    positions (teeth untouched), gingiva flange trimmed smoothly in xz/y,
    no synthetic envelope; viewer clips roots in jaw view. extras
    modelVersion=v14, footer "Model v14".
    v11: teeth shrunk 15% about crown-tip anchor and seated deeper
    (posterior lower molars extra), gum xz envelope expanded x1.14 upper /
    x1.18 lower with taller domed caps (top/bottom fall off toward edges,
    posterior ends rounded forward/inward) so every tooth vertex beyond
    the gum margin lies inside the gum superellipse envelope (worst 0.862)
    with molars inside rounded ends. Shipped GLB transformed directly;
    asset extras modelVersion=v13, teeth page footer stamps "Model v13".
    v13 (shipped GLB transformed directly from v12): teeth scaled back
    up ~8-15% about crown-tip anchors and pulled slightly toward the
    arch centre to close diastema gaps (front gaps ~1.0-1.6mm -> ~0.5-
    1.0mm), lower/upper deep roots compressed so apices stay inside the
    gum, gum brim expanded/thickened with rounded edge, posterior upper
    gum raised/extended over the molars, lower trough filled toward an
    alveolar form; containment worst 0.59 upper / 0.82 lower, zero
    tooth vertices outside the gum envelope.
    v10 balance: domed gum envelope, no clipping planes.

    The shipped GLB was transformed directly from the v9 model (source
    archive no longer on disk). v10 compresses tooth roots in the model
    (smooth factor 0.24 beyond the CEJ; wisdom/second molars seated
    forward/up) and expands the gingiva/ridge outer surface to a domed
    envelope ~3.4mm past the nearest apex (IDW over tooth stations,
    margin preserved, xz tapered toward the arch centreline near the
    top, silhouette domed across x/z, posterior caps rounded, palate/
    floor kept past the apices). Gum height ends between v8 and v9 at
    the front (upper shell top ~bite+25 posterior / ~+19 anterior,
    lower bottom ~bite-17) with every apex covered and no flat sliced
    disc. Inspect stretches roots back x1.75 in the viewer. The caps
    below are the v9 pre-pass this transform starts from."""
    for name, upper in (("gumUpper", True), ("gumLower", False)):
        v, f, c, up = parts[name]
        v = v.copy()
        if upper:
            cap = bite_y + 13.6
            over = v[:, 1] > cap
            v[over, 1] = cap + (v[over, 1] - cap) * 0.25
        else:
            cap = bite_y - 10.6
            over = v[:, 1] < cap
            v[over, 1] = cap + (v[over, 1] - cap) * 0.25
            hi = v[:, 1] > bite_y + 3.0
            v[hi, 1] = bite_y + 3.0 + (v[hi, 1] - bite_y - 3.0) * 0.3
        parts[name] = (v, f, c, up)
        print(name, "reshaped y", round(v[:, 1].min(), 1), round(v[:, 1].max(), 1))


def reshape_ridges(parts, bite_y):
    """Clamp ridge volumes to the slim gum band (upper bite+13.2,
    lower bite-10.2), taper/collapse posterior ends to rounded
    terminations at the wisdom teeth, pull the lower front back so
    no chin pad forms, and Laplacian-smooth."""
    for name, upper in (("gumUpperRidge", True), ("gumLowerRidge", False)):
        v, f, c, up = parts[name]
        v = v.copy()
        cx = v[:, 0].mean(); z_front = v[:, 2].max()
        band_c = bite_y + (10.5 if upper else -6.5)
        if upper:
            cap = bite_y + 13.2
            over = v[:, 1] > cap
            v[over, 1] = cap + (v[over, 1] - cap) * 0.22
        else:
            cap = bite_y - 10.2
            over = v[:, 1] < cap
            v[over, 1] = cap + (v[over, 1] - cap) * 0.22
            hi = v[:, 1] > bite_y + 2.0
            v[hi, 1] = bite_y + 2.0 + (v[hi, 1] - bite_y - 2.0) * 0.35
            front = _smooth(z_front - 17, z_front - 7, v[:, 2])
            v[:, 2] -= front * 2.2
        post = _posterior(v, z_front)
        v[:, 0] = cx + (v[:, 0] - cx) * (1 - 0.55 * post) * 0.97
        v[:, 1] = v[:, 1] * (1 - 0.45 * post) + band_c * (0.45 * post)
        v[:, 2] += post * 7.0
        tx, tz = (25, z_front - 49) if upper else (28, z_front - 44)
        tgt = np.stack([cx + np.sign(v[:, 0] - cx) * tx,
                        np.full(len(v), band_c), np.full(len(v), tz)], 1)
        v = v + (tgt - v) * (post * 0.55)[:, None]
        v = _laplacian(v, f, iters=2, lam=0.30)
        parts[name] = (v, f, c, up)
        print(name, "reshaped y", round(v[:, 1].min(), 1), round(v[:, 1].max(), 1))


def shrinkwrap_gums(parts, bite_y):
    """Pull the BodyParts3D gingiva shell onto the ridge volume
    (88% toward the nearest ridge vertex; palate/floor interior and
    the papilla margin keep most of their shape). The shell+ridge
    double surface was the root cause of the saddle/crease/seam."""
    for arch, upper in (("Upper", True), ("Lower", False)):
        sv, sf, sc, _ = parts[f"gum{arch}"]
        rv = parts[f"gum{arch}Ridge"][0]
        sv = sv.copy()
        # nearest ridge vertex, chunked brute force (no scipy needed)
        idx = np.empty(len(sv), dtype=np.int64)
        for i in range(0, len(sv), 256):
            d = ((sv[i:i + 256, None, :] - rv[None]) ** 2).sum(-1)
            idx[i:i + 256] = d.argmin(1)
        cen = sv.mean(0)
        ell = ((sv[:, 0] - cen[0]) / 24) ** 2 + ((sv[:, 2] - cen[2]) / 26) ** 2
        interior = ell < 0.62
        pull = np.where(interior, 0.15, 0.88)
        margin = np.abs(sv[:, 1] - (bite_y + (9.0 if upper else -8.0))) < 2.5
        pull = np.where(margin, np.minimum(pull, 0.55), pull)
        sv = sv + (rv[idx] - sv) * pull[:, None]
        z_front = sv[:, 2].max()
        post = _posterior(sv, z_front + 7)
        sv[:, 0] = cen[0] + (sv[:, 0] - cen[0]) * (1 - 0.55 * post)
        sv[:, 2] += post * 7.0
        tx, tz = (25, z_front - 49) if upper else (28, z_front - 44)
        tgt = np.stack([cen[0] + np.sign(sv[:, 0] - cen[0]) * tx,
                        np.full(len(sv), bite_y + (10.5 if upper else -6.5)),
                        np.full(len(sv), tz)], 1)
        sv = sv + (tgt - sv) * (post * 0.55)[:, None]
        sv = _laplacian(sv, sf, iters=2, lam=0.25)
        parts[f"gum{arch}"] = (sv, sf, sc, upper)
        print(f"gum{arch}", "shrinkwrapped, interior kept", int(interior.sum()), "/", len(sv))


def main():
    zip_path = sys.argv[1] if len(sys.argv) > 1 else "/tmp/teethv6/isa99.zip"
    out_path = sys.argv[2] if len(sys.argv) > 2 else "public/models/jaw.glb.b64"
    zf = zipfile.ZipFile(zip_path)
    members = {n.split("/")[-1].replace(".obj", ""): n for n in zf.namelist() if n.endswith(".obj")}
    element_path = sys.argv[3] if len(sys.argv) > 3 else "/tmp/teethv6/isa_element.txt"
    element = {}
    with open(element_path) as fh:
        next(fh)
        for line in fh:
            cols = line.rstrip("\n").split("\t")
            if len(cols) >= 3:
                element.setdefault(cols[0], []).append(cols[2])
    def member_for(fma):
        files = element[fma]
        assert len(files) == 1, (fma, files)
        return members[files[0]]

    parts = {}  # name -> (verts, faces, colors, upper)
    for fdi, bp in TEETH.items():
        v, f = read_obj(zf, member_for(bp))
        v = to_scene(v)
        v, f = weld(v, f)
        parts[f"tooth{fdi}"] = (v, f, tooth_colors(v, fdi < 30), fdi < 30)
    for name, bp in GUMS.items():
        v, f = read_obj(zf, member_for(bp))
        v = to_scene(v)
        v, f = weld(v, f)
        parts[name] = (v, f, gum_colors(v), name == "gumUpper")

    # Wisdom teeth derived from second molars.
    for fdi, (second, first) in WISDOM.items():
        v2, f2, c2, upper = parts[f"tooth{second}"]
        v1 = parts[f"tooth{first}"][0]
        cen2, cen1 = v2.mean(0), v1.mean(0)
        distal = cen2 - cen1
        distal[1] = 0
        step = np.linalg.norm(distal)
        distal = distal / step
        width = np.linalg.norm(v2.max(0) - v2.min(0))
        v = cen2 + (v2 - cen2) * 0.82 + distal * step * 0.88
        # seat slightly deeper so roots stay inside the gingiva
        v[:, 1] += 3.0 if upper else -3.0
        parts[f"tooth{fdi}"] = (v, f2.copy(), c2.copy(), upper)
        print(f"wisdom {fdi}: derived from {second}, step {step:.1f}mm width {width:.1f}mm")

    upper_tip0 = min(parts[f"tooth{f}"][0][:, 1].min() for f in (11, 21))
    lower_tip0 = max(parts[f"tooth{f}"][0][:, 1].max() for f in (31, 41))
    bite_y0 = (upper_tip0 + lower_tip0) / 2
    reshape_gums(parts, bite_y0)

    # Alveolar ridges over the roots (see ridge_geometry).
    for name, order, upper in (
        ("gumUpperRidge", [18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28], True),
        ("gumLowerRidge", [48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38], False),
    ):
        v, f = ridge_geometry(parts, order, upper)
        parts[name] = (v, f, gum_colors(v), upper)
    reshape_ridges(parts, bite_y0)
    shrinkwrap_gums(parts, bite_y0)

    # Centre: x/z on arch centroid, y=0 at bite plane (midpoint between
    # upper crown tips and lower crown tips at the incisors).
    allv = np.vstack([p[0] for p in parts.values()])
    cx, cz = allv[:, 0].mean(), allv[:, 2].mean()
    upper_tip = min(parts[f"tooth{f}"][0][:, 1].min() for f in (11, 21))
    lower_tip = max(parts[f"tooth{f}"][0][:, 1].max() for f in (31, 41))
    bite_y = (upper_tip + lower_tip) / 2
    print(f"centre x={cx:.1f} z={cz:.1f} bite_y={bite_y:.1f} upper_tip={upper_tip:.1f} lower_tip={lower_tip:.1f}")
    print("bbox mm:", (allv.max(0) - allv.min(0)).round(1))

    # TMJ pivot for jaw opening: behind the last molars, near bite height.
    pivot = np.array([0.0, 6.0, allv[:, 2].min() - cz - 18.0])

    # ---- assemble GLB ----
    buffer = bytearray()
    buffer_views, accessors, meshes, nodes = [], [], [], []

    def add_accessor(arr, comp_type, acc_type, normalized=False):
        nonlocal buffer
        raw = arr.tobytes()
        pad = (-len(buffer)) % 4
        buffer += b"\x00" * pad
        offset = len(buffer)
        buffer += raw
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(raw)})
        acc = {
            "bufferView": len(buffer_views) - 1,
            "componentType": comp_type,
            "count": len(arr),
            "type": acc_type,
        }
        if acc_type == "VEC3" and comp_type == 5126:
            acc["min"] = arr.min(0).tolist()
            acc["max"] = arr.max(0).tolist()
        if normalized:
            acc["normalized"] = True
        accessors.append(acc)
        return len(accessors) - 1

    materials = [
        {  # enamel / dentin (vertex colours carry the gradient)
            "name": "enamel",
            "pbrMetallicRoughness": {
                "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.34,
            },
            "extensions": {"KHR_materials_specular": {"specularFactor": 0.7}},
        },
        {  # gingiva
            "name": "gingiva",
            "pbrMetallicRoughness": {
                "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.52,
            },
            "extensions": {
                "KHR_materials_sheen": {
                    "sheenColorFactor": [0.55, 0.22, 0.24],
                    "sheenRoughnessFactor": 0.55,
                }
            },
            "doubleSided": True,
        },
    ]

    def add_mesh(name, verts, faces, colors, material):
        pos = verts.astype(np.float32)
        nor = smooth_normals(verts, faces).astype(np.float32)
        idx = faces.astype(np.uint32).ravel()
        prim = {
            "attributes": {
                "POSITION": add_accessor(pos, 5126, "VEC3"),
                "NORMAL": add_accessor(nor, 5126, "VEC3"),
                "COLOR_0": add_accessor(colors, 5126, "VEC3"),
            },
            "indices": add_accessor(idx.reshape(-1, 1), 5125, "SCALAR"),
            "material": material,
        }
        meshes.append({"name": name, "primitives": [prim]})
        return len(meshes) - 1

    upper_children, lower_children = [], []
    total_tris = 0
    for name in sorted(parts, key=lambda n: (n.startswith("gum"), n)):
        v, f, c, upper = parts[name]
        v = v - np.array([cx, bite_y, cz])
        if not upper:
            v = v - pivot  # lower arch children offset from TMJ pivot node
        mesh = add_mesh(name, v, f, c, 1 if name.startswith("gum") else 0)
        nodes.append({"name": name, "mesh": mesh})
        (upper_children if upper else lower_children).append(len(nodes) - 1)
        total_tris += len(f)
        print(name, "verts", len(v), "tris", len(f))

    upper_node = len(nodes)
    nodes.append({"name": "upperArch", "children": upper_children})
    lower_node = len(nodes)
    nodes.append(
        {"name": "lowerArch", "children": lower_children, "translation": pivot.tolist()}
    )
    root = len(nodes)
    nodes.append({"name": "jaw", "children": [upper_node, lower_node]})

    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "scripts/build-jaw-model.py",
            "copyright": "BodyParts3D, (c) The Database Center for Life Science, CC BY 4.0",
            "extras": {
                "source": "BodyParts3D isa_BP3D_4.0_obj_99 (28 teeth + gingiva; wisdom teeth derived from second molars)",
                "license": "CC Attribution 4.0 International",
                "attribution": "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International",
            },
        },
        "extensionsUsed": ["KHR_materials_specular", "KHR_materials_sheen"],
        "scene": 0,
        "scenes": [{"nodes": [root]}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(buffer)}],
    }
    js = json.dumps(gltf).encode()
    js += b" " * ((-len(js)) % 4)
    bin_chunk = bytes(buffer) + b"\x00" * ((-len(buffer)) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_chunk)
    glb = b"".join([
        struct.pack("<III", 0x46546C67, 2, total),
        struct.pack("<II", len(js), 0x4E4F534A),
        js,
        struct.pack("<II", len(bin_chunk), 0x004E4942),
        bin_chunk,
    ])
    if out_path.endswith(".b64"):
        with open(out_path, "wb") as fh:
            fh.write(base64.encodebytes(glb))
    else:
        with open(out_path, "wb") as fh:
            fh.write(glb)
    print(f"wrote {out_path}: {total/1e6:.2f} MB, {total_tris} triangles, pivot {pivot}")


if __name__ == "__main__":
    main()
