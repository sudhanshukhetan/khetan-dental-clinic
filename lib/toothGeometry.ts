import * as THREE from "three";

export type ToothDim = { w: number; d: number; h: number; rl: number };

export const TOOTH_DIM: Record<number, ToothDim> = {
  1: { w: 0.92, d: 0.6, h: 1.06, rl: 1.3 },
  2: { w: 0.7, d: 0.56, h: 0.96, rl: 1.22 },
  3: { w: 0.78, d: 0.8, h: 1.04, rl: 1.52 },
  4: { w: 0.72, d: 0.88, h: 0.86, rl: 1.24 },
  5: { w: 0.74, d: 0.9, h: 0.82, rl: 1.2 },
  6: { w: 1.08, d: 1.04, h: 0.76, rl: 1.2 },
  7: { w: 1.0, d: 0.98, h: 0.72, rl: 1.14 },
  8: { w: 0.9, d: 0.92, h: 0.68, rl: 0.96 },
};

export type RootSpec = {
  x: number;
  z: number;
  rTop: number;
  rBot: number;
  len: number;
  bendX: number;
  bendZ: number;
};

/** Exact root placements matching each tooth's anatomy (local tooth frame: +y crown, -y root, +z labial/buccal). */
export function getRootSpecs(k: number, up: boolean, rl: number): RootSpec[] {
  const d = TOOTH_DIM[k];
  const baseLen = rl * 0.62;
  if (k <= 3) {
    return [
      {
        x: 0,
        z: 0,
        rTop: Math.min(d.w, d.d) * 0.42,
        rBot: 0.072,
        len: baseLen,
        bendX: 0.08,
        bendZ: -0.05,
      },
    ];
  }
  if (k === 4 && up) {
    // Upper 1st premolar commonly bifurcates into buccal & palatal roots
    return [
      { x: 0, z: 0.2, rTop: 0.21, rBot: 0.048, len: baseLen * 0.96, bendX: 0.04, bendZ: 0.05 },
      { x: 0, z: -0.2, rTop: 0.2, rBot: 0.048, len: baseLen * 0.92, bendX: 0.03, bendZ: -0.08 },
    ];
  }
  if (k === 4 || k === 5) {
    return [
      {
        x: 0,
        z: 0,
        rTop: d.w * 0.34,
        rBot: 0.055,
        len: baseLen * 0.95,
        bendX: 0.07,
        bendZ: -0.04,
      },
    ];
  }
  if (k >= 6 && up && k !== 8) {
    // Upper 1st & 2nd molars: mesiobuccal, distobuccal, palatal (3 roots)
    return [
      { x: -0.26, z: 0.24, rTop: 0.22, rBot: 0.05, len: baseLen * 0.95, bendX: 0.14, bendZ: 0.09 },
      { x: 0.26, z: 0.24, rTop: 0.21, rBot: 0.05, len: baseLen * 0.9, bendX: 0.1, bendZ: 0.06 },
      { x: 0, z: -0.26, rTop: 0.25, rBot: 0.055, len: baseLen * 1.04, bendX: -0.02, bendZ: -0.18 },
    ];
  }
  if (k === 8) {
    // Wisdom tooth: shorter, slightly fused/curved roots
    return [
      { x: -0.16, z: 0.04, rTop: 0.22, rBot: 0.055, len: baseLen * 0.85, bendX: 0.18, bendZ: -0.05 },
      { x: 0.16, z: -0.04, rTop: 0.22, rBot: 0.055, len: baseLen * 0.82, bendX: 0.16, bendZ: -0.08 },
    ];
  }
  // Lower 1st & 2nd molars: mesial & distal roots
  return [
    { x: -0.25, z: 0, rTop: 0.24, rBot: 0.052, len: baseLen * 1.0, bendX: 0.14, bendZ: -0.04 },
    { x: 0.25, z: 0, rTop: 0.24, rBot: 0.052, len: baseLen * 0.96, bendX: 0.12, bendZ: -0.05 },
  ];
}

/* ---------- smooth helpers ---------- */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

function superellipse(c: number, s: number, rx: number, rz: number, p: number) {
  const ac = Math.abs(c);
  const as = Math.abs(s);
  const x = Math.sign(c) * Math.pow(ac, 2 / p) * rx;
  const z = Math.sign(s) * Math.pow(as, 2 / p) * rz;
  return [x, z] as const;
}

/**
 * Occlusal/incisal heightfield: y offset (relative to crown height) at
 * normalised crown coordinates nx (mesial-distal, -1..1) and
 * nz (lingual -1 .. buccal +1). This is what makes an incisor an edge,
 * a canine a cusp and a molar a cusped table instead of a flat-topped pot.
 * Returns [heightOffset, grooveFactor].
 */
function occlusalHeight(k: number, nx: number, nz: number, worn: boolean): [number, number] {
  const ax = Math.min(1.15, Math.abs(nx));
  const az = Math.min(1.15, Math.abs(nz));
  let y = 0;
  let groove = 0;
  if (k === 1 || k === 2) {
    // Incisal edge ridge slightly labial of centre; labial face slopes
    // gently, lingual face falls into the fossa. Corners round off,
    // more so on the lateral incisor.
    const edge = 0.14;
    const dz = nz - edge;
    y = dz > 0 ? -0.16 * Math.pow(dz, 1.35) : -0.34 * Math.pow(-dz, 1.5);
    y -= (k === 2 ? 0.16 : 0.1) * Math.pow(ax, 4);
    if (!worn) {
      // Faint mamelon lobes along the edge
      y += 0.012 * Math.cos(nx * Math.PI * 2.2) * Math.exp(-Math.pow(dz / 0.16, 2));
    }
  } else if (k === 3) {
    // Single cusp tip offset slightly mesial/labial, with mesial and
    // (longer) distal cusp slopes falling to the proximal ridges.
    const dx = nx - 0.06;
    const dz = nz - 0.1;
    y = 0.09 - 0.4 * dx * dx - 0.3 * dz * dz - 0.08 * Math.pow(ax, 3);
    y = Math.max(y, -0.3);
  } else if (k === 4 || k === 5) {
    // Buccal cusp (taller, esp. 1st premolar) + lingual cusp, central
    // groove between them, marginal ridges mesial/distal.
    const buccal = 0.17 * Math.exp(-(nx * nx * 2.6 + Math.pow(nz - 0.52, 2) * 4.2));
    const lingual =
      (k === 4 ? 0.1 : 0.14) * Math.exp(-(nx * nx * 2.8 + Math.pow(nz + 0.52, 2) * 4.6));
    const central = -0.11 * Math.exp(-Math.pow(nz / 0.2, 2)) * (1 - Math.min(1, nx * nx));
    const marginal = 0.055 * Math.exp(-Math.pow((ax - 0.8) / 0.18, 2)) * (1 - az * 0.45);
    const rimFall = -0.07 * Math.pow(Math.max(ax, az), 3);
    y = buccal + lingual + central + marginal + rimFall - 0.02;
    groove = Math.exp(-Math.pow(nz / 0.24, 2)) * (1 - Math.min(1, nx * nx * 0.8));
  } else {
    // Molar: four cusps (buccal pair slightly taller), central fossa,
    // cross fissures, marginal ridges and the oblique ridge.
    const cusp = (cx: number, cz: number, amp: number) =>
      amp * Math.exp(-(Math.pow(nx - cx, 2) * 4.6 + Math.pow(nz - cz, 2) * 4.6));
    const amp = k === 6 ? 0.145 : k === 7 ? 0.13 : 0.11;
    const cusps =
      cusp(-0.48, 0.48, amp) +
      cusp(0.48, 0.48, amp * 0.94) +
      cusp(-0.48, -0.48, amp * 0.9) +
      cusp(0.48, -0.48, amp * 0.84) +
      (k === 6 ? cusp(0.74, 0.02, amp * 0.5) : 0);
    const fossa = -0.1 * Math.exp(-(nx * nx + nz * nz) / 0.16);
    const fissureMD = -0.045 * Math.exp(-Math.pow(nz / 0.15, 2)) * (1 - Math.min(1, nx * nx * 0.7));
    const fissureBL = -0.04 * Math.exp(-Math.pow(nx / 0.15, 2)) * (1 - Math.min(1, nz * nz * 0.7));
    const marginal = 0.06 * Math.exp(-Math.pow((ax - 0.82) / 0.16, 2)) * (1 - az * 0.5);
    const oblique =
      0.04 * Math.exp(-Math.pow((nz + nx * 0.8) / 0.18, 2)) * (1 - Math.min(1, Math.hypot(nx, nz) * 0.8));
    const rimFall = -0.08 * Math.pow(Math.max(ax, az), 3);
    y = cusps + fossa + fissureMD + fissureBL + marginal + oblique + rimFall - 0.03;
    groove = Math.min(
      1,
      Math.exp(-Math.pow(nz / 0.18, 2)) * 0.8 + Math.exp(-Math.pow(nx / 0.18, 2)) * 0.7
    );
  }
  if (worn) {
    y *= 0.32;
    groove *= 0.3;
  }
  return [y, groove];
}

/**
 * Generates an anatomically sculpted crown BufferGeometry for tooth type k (1..8).
 * Origin: cementoenamel junction (CEJ / gumline) at y = 0, crown grows toward +y.
 * +z is labial/buccal (outward cheek/lip side), -z is lingual/palatal (tongue side).
 * Silhouette per type: narrow neck at the CEJ, emergence bulge, then the
 * type-specific taper into the occlusal heightfield above.
 */
function buildCrownGeometry(k: number, worn = false, abraded = false, hero = false): THREE.BufferGeometry {
  const d = TOOTH_DIM[k];
  const rx0 = d.w * 0.5;
  const rz0 = d.d * 0.5;
  const height = worn ? d.h * 0.8 : d.h;

  const segU = hero ? (k >= 6 ? 128 : 112) : k >= 6 ? 64 : 52;
  const segV = hero ? 52 : 30;

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cNeck = new THREE.Color("#EAD3A6");
  const cMid = new THREE.Color("#F7ECD2");
  const cIncisal = new THREE.Color("#EDF0E4");
  const cGroove = new THREE.Color("#D9C69E");
  const tmpColor = new THREE.Color();

  // Profile helper: piecewise-smooth radius factor through control points.
  const profile = (v: number, pts: [number, number][]): number => {
    if (v <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (v <= pts[i][0]) {
        const [v0, f0] = pts[i - 1];
        const [v1, f1] = pts[i];
        const t = smoothstep(v0, v1, v);
        return f0 + (f1 - f0) * t;
      }
    }
    return pts[pts.length - 1][1];
  };

  for (let iv = 0; iv <= segV; iv++) {
    // Concentrate rings near the neck (emergence) and the occlusal rim.
    const t = iv / segV;
    const v = t + 0.16 * Math.sin(t * Math.PI * 2) * (t - 0.5);
    const vv = Math.max(0, Math.min(1, v));

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const th = u * Math.PI * 2;
      const c = Math.cos(th); // x direction (mesial/distal)
      const s = Math.sin(th); // z direction (+1 labial/buccal, -1 lingual/palatal)

      let fx = 1;
      let fz = 1;
      let power = 2.6;
      if (k === 1 || k === 2) {
        // Trapezoid blade: narrow neck, widest at the incisal third.
        fx = profile(vv, [[0, 0.76], [0.3, 0.9], [0.62, 1.0], [0.88, 1.02], [1, 0.99]]);
        // Chisel thickness: cervical bulge, thin incisal edge.
        fz = profile(vv, [[0, 0.8], [0.28, 1.0], [0.55, 0.82], [0.85, 0.52], [1, 0.4]]);
        power = 3.1;
      } else if (k === 3) {
        fx = profile(vv, [[0, 0.78], [0.35, 0.98], [0.62, 1.0], [0.85, 0.9], [1, 0.8]]);
        fz = profile(vv, [[0, 0.84], [0.32, 1.02], [0.65, 0.96], [1, 0.76]]);
        power = 2.4;
      } else if (k === 4 || k === 5) {
        fx = profile(vv, [[0, 0.78], [0.38, 1.0], [0.75, 0.97], [1, 0.9]]);
        fz = profile(vv, [[0, 0.8], [0.36, 1.0], [0.78, 0.95], [1, 0.88]]);
        power = 2.8;
      } else {
        fx = profile(vv, [[0, 0.8], [0.36, 1.01], [0.72, 0.98], [1, 0.92]]);
        fz = profile(vv, [[0, 0.82], [0.34, 1.0], [0.74, 0.96], [1, 0.9]]);
        power = 3.3;
      }

      let [x, z] = superellipse(c, s, rx0 * fx, rz0 * fz, power);

      if (k >= 6) {
        // Rhomboid molar outline: buccal side shifted mesially.
        x += (z / (rz0 || 1)) * 0.055 * smoothstep(0.15, 1, vv);
        // Buccal developmental groove between the buccal cusps.
        if (s > 0.3) {
          const g = Math.exp(-Math.pow(c / 0.16, 2)) * smoothstep(0.3, 0.9, vv);
          z -= g * 0.035;
        }
      }
      if (k === 4 || k === 5) {
        // Buccal half broader than lingual half.
        z *= s > 0 ? 1.04 : 0.93;
      }
      if (k <= 3 && s > 0) {
        // Convex labial face with a gentle central ridge (canine strongest).
        const ridge = k === 3 ? 0.03 : 0.014;
        z += s * (0.02 * Math.sin(vv * Math.PI) + ridge * Math.exp(-Math.pow(c * 1.8, 2)) * Math.sin(vv * Math.PI));
      }
      if (k <= 3 && s < 0) {
        // Cingulum near the neck, concave lingual fossa above it,
        // marginal ridges at the proximal edges.
        const cingulum = 0.045 * Math.exp(-Math.pow((vv - 0.2) / 0.15, 2));
        const fossa = -0.075 * smoothstep(0.3, 0.62, vv) * (1 - smoothstep(0.82, 1, vv));
        const marginal = Math.pow(Math.abs(c), 2.4) * 0.022 * smoothstep(0.3, 0.9, vv);
        z -= Math.abs(s) * (cingulum + fossa + marginal);
      }

      // Occlusal heightfield fades in over the top third of the wall so
      // cusp slopes are continuous with the side walls.
      const nx = x / rx0;
      const nz = z / rz0;
      const [occ, grooveFactor] = occlusalHeight(k, nx, nz, worn);
      const env = smoothstep(0.58, 1, vv);
      let y = vv * height + env * occ;
      // CEJ scallop: gumline sits slightly higher (toward root) proximally.
      y -= 0.035 * Math.abs(c) * (1 - smoothstep(0, 0.3, vv));

      // Subtle CEJ waist where enamel meets cementum.
      const cejWaist = 1 - 0.02 * Math.exp(-Math.pow((vv - 0.06) / 0.08, 2));
      x *= cejWaist;
      z *= cejWaist;

      // Cervical abrasion notch (V-shaped wedge near labial gumline).
      if (abraded && s > 0.25 && vv > 0.04 && vv < 0.36) {
        const notch =
          Math.max(0, 1 - Math.abs(vv - 0.18) / 0.12) * Math.pow((s - 0.25) / 0.75, 1.3);
        z -= notch * d.d * 0.22;
      }

      positions.push(x, y, z);
      uvs.push(u, vv);

      if (vv < 0.35) {
        tmpColor.copy(cNeck).lerp(cMid, smoothstep(0, 0.35, vv));
      } else if (k <= 3 && vv > 0.78) {
        tmpColor.copy(cMid).lerp(cIncisal, smoothstep(0.78, 1, vv));
      } else {
        tmpColor.copy(cMid);
      }
      if (grooveFactor > 0.01 && env > 0.3) {
        tmpColor.lerp(cGroove, Math.min(1, grooveFactor) * 0.34 * env);
      }
      const prox = Math.pow(Math.abs(c), 3) * 0.045;
      tmpColor.offsetHSL(0, 0, -prox);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  const ring = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * ring + iu;
      const b = a + 1;
      const cc = a + ring;
      const dd = cc + 1;
      indices.push(a, cc, b);
      indices.push(b, cc, dd);
    }
  }

  // Occlusal cap: concentric rings evaluated on the same heightfield, so
  // cusps/fossa/edge are one continuous sculpted surface.
  const topStart = segV * ring;
  const capRings = hero ? [0.82, 0.66, 0.5, 0.34, 0.18] : [0.76, 0.55, 0.34, 0.16];
  let prevRingStart = topStart;
  for (const f of capRings) {
    const ringStart = positions.length / 3;
    for (let iu = 0; iu <= segU; iu++) {
      const src = (topStart + iu) * 3;
      const px = positions[src] * f;
      const pz = positions[src + 2] * f;
      const [occ, grooveFactor] = occlusalHeight(k, px / rx0, pz / rz0, worn);
      positions.push(px, height + occ, pz);
      uvs.push(0.5 + (px / (rx0 * 2 || 1)) * 0.5, 0.5 + (pz / (rz0 * 2 || 1)) * 0.5);
      tmpColor.copy(cMid);
      if (k <= 3) tmpColor.lerp(cIncisal, 0.55);
      if (grooveFactor > 0.01) tmpColor.lerp(cGroove, Math.min(1, grooveFactor) * 0.34);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
    for (let iu = 0; iu < segU; iu++) {
      indices.push(prevRingStart + iu, ringStart + iu, prevRingStart + iu + 1);
      indices.push(prevRingStart + iu + 1, ringStart + iu, ringStart + iu + 1);
    }
    prevRingStart = ringStart;
  }
  const [centreOcc, centreGroove] = occlusalHeight(k, 0, 0, worn);
  const topCenterIdx = positions.length / 3;
  positions.push(0, height + centreOcc, 0);
  uvs.push(0.5, 0.5);
  tmpColor.copy(k <= 3 ? cIncisal : cMid);
  if (centreGroove > 0.01) tmpColor.lerp(cGroove, Math.min(1, centreGroove) * 0.34);
  colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
  for (let iu = 0; iu < segU; iu++) {
    indices.push(prevRingStart + iu, topCenterIdx, prevRingStart + iu + 1);
  }

  // Close bottom CEJ cap (meets roots cleanly).
  const botCenterIdx = positions.length / 3;
  positions.push(0, -0.02, 0);
  uvs.push(0.5, 0);
  colors.push(cNeck.r, cNeck.g, cNeck.b);
  for (let iu = 0; iu < segU; iu++) {
    indices.push(iu, iu + 1, botCenterIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}


/** Smoothly curved tapered anatomical root geometry (origin at CEJ y=0, extends to y=-len). */
function buildRootGeometry(spec: RootSpec, hero = false): THREE.BufferGeometry {
  const segU = hero ? 44 : 22;
  const segV = hero ? 36 : 16;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cCerv = new THREE.Color("#F7EED6"); // pale cementum at neck
  const cApex = new THREE.Color("#E9DAB9"); // natural ivory-cementum toward apex
  const rc = new THREE.Color();

  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV; // 0 = CEJ, 1 = root apex
    const y = -t * spec.len;
    const taper = Math.pow(1 - t, 0.72);
    // Root-trunk flare near CEJ so multi-rooted teeth bifurcate instead of pinching
    const trunk = 1 + 0.16 * Math.exp(-Math.pow(t / 0.16, 2));
    const r = (spec.rBot + (spec.rTop - spec.rBot) * taper) * trunk;
    const cx = spec.x + spec.bendX * t * t;
    const cz = spec.z + spec.bendZ * t * t;
    // Slight oval cross-section (real roots are slightly wider labiolingually)
    const sx = 0.88;
    const sz = 1.08;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const th = u * Math.PI * 2;
      // Longitudinal root fluting (proximal concavities) fading toward the apex
      const flute = 1 - 0.045 * Math.pow(Math.abs(Math.cos(th)), 3) * (1 - t * 0.8);
      const x = cx + Math.cos(th) * r * sx * flute;
      const z = cz + Math.sin(th) * r * sz * flute;
      positions.push(x, y, z);
      uvs.push(u, t);
      rc.copy(cCerv).lerp(cApex, Math.pow(t, 0.8));
      const fluteShade = 1 - 0.05 * Math.pow(Math.abs(Math.cos(th)), 3) * (1 - t);
      colors.push(rc.r * fluteShade, rc.g * fluteShade, rc.b * fluteShade);
    }
  }

  const ring = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * ring + iu;
      const b = a + 1;
      const c = a + ring;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Round off apex cap
  const apexIdx = positions.length / 3;
  positions.push(spec.x + spec.bendX, -spec.len - 0.045, spec.z + spec.bendZ);
  colors.push(cApex.r, cApex.g, cApex.b);
  uvs.push(0.5, 1);
  const lastRing = segV * ring;
  for (let iu = 0; iu < segU; iu++) {
    indices.push(lastRing + iu, lastRing + iu + 1, apexIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* ---------- geometry caches ---------- */
const crownCache = new Map<string, THREE.BufferGeometry>();
export function getCrownGeometry(k: number, worn = false, abraded = false, hero = false): THREE.BufferGeometry {
  const key = `${k}_${worn ? 1 : 0}_${abraded ? 1 : 0}_${hero ? 1 : 0}`;
  let geo = crownCache.get(key);
  if (!geo) {
    geo = buildCrownGeometry(k, worn, abraded, hero);
    crownCache.set(key, geo);
  }
  return geo;
}

const rootCache = new Map<string, THREE.BufferGeometry[]>();
export function getRootGeometries(k: number, up: boolean, rl: number, hero = false): THREE.BufferGeometry[] {
  const key = `${k}_${up ? 1 : 0}_${rl.toFixed(2)}_${hero ? 1 : 0}`;
  let list = rootCache.get(key);
  if (!list) {
    list = getRootSpecs(k, up, rl).map((sp) => buildRootGeometry(sp, hero));
    rootCache.set(key, list);
  }
  return list;
}

/** Smooth glowing pulp canal curve extending from crown chamber down one root. */
export function buildPulpCanalGeometry(spec: RootSpec, crownH: number, chamber = 1): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector3(spec.x * 0.28, crownH * 0.3, spec.z * 0.28),
    new THREE.Vector3(spec.x * 0.65, -0.04, spec.z * 0.65),
    new THREE.Vector3(spec.x + spec.bendX * 0.25, -spec.len * 0.45, spec.z + spec.bendZ * 0.25),
    new THREE.Vector3(spec.x + spec.bendX * 0.8, -spec.len * 0.82, spec.z + spec.bendZ * 0.8),
    new THREE.Vector3(spec.x + spec.bendX * 0.92, -spec.len * 0.9, spec.z + spec.bendZ * 0.92), // ends before apex
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  // Tapered canal: wide at chamber orifice, hair-thin at apical foramen
  const tubular = 36, radial = 14;
  const frames = curve.computeFrenetFrames(tubular, false);
  const positions: number[] = []; const indices: number[] = [];
  const P = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    curve.getPointAt(t, P);
    const r = 0.145 * chamber * Math.exp(-((t / 0.27) ** 2)) + 0.034 * Math.pow(1 - t, 1.15) + 0.006; // v16 teardrop: larger chamber, gently tapered canal (no needle, no spider)
    const N = frames.normals[Math.min(i, tubular)], Bv = frames.binormals[Math.min(i, tubular)];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const sin = Math.sin(a), cos = Math.cos(a);
      positions.push(
        P.x + r * (cos * N.x + sin * Bv.x),
        P.y + r * (cos * N.y + sin * Bv.y),
        P.z + r * (cos * N.z + sin * Bv.z)
      );
    }
  }
  const ring = radial + 1;
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) {
    const a = i * ring + j, b = a + 1, c = a + ring, d = c + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** One tooth station along an arch, used to sculpt gum + palate/floor. */
export type GumStation = {
  x: number;
  z: number;
  /** Effective buccolingual depth of the tooth at this station. */
  depth: number;
  /** Y of the cementoenamel junction (neck) at this station. */
  neckY: number;
};

/**
 * Vaulted palate (upper) / horseshoe sublingual floor (lower) as a smooth
 * grid spanning the inside of the arch. Edges meet the lingual gum ridge;
 * the upper surface domes up to the midline with anterior rugae, the lower
 * surface is a shallow tongue-space depression. No board, no midline slit,
 * no wedge.
 */
export function buildPalateGeometry(stations: GumStation[], up: boolean): THREE.BufferGeometry {
  const dir = up ? 1 : -1;
  const frontZ = Math.max(...stations.map((s) => s.z));
  const backZ = Math.min(...stations.map((s) => s.z));
  const zFront = frontZ + 0.1;
  const zBack = backZ - (up ? 0.85 : 0.55);

  // Inner half-width + neck height at a given z, from the side stations.
  const sideAt = (z: number): { hw: number; neckY: number } => {
    // Stations run right-posterior -> anterior -> left-posterior; the
    // right half (x<0) has z monotonic from back to front.
    const right = stations.filter((s) => s.x <= 0.01);
    if (z <= right[0].z) return { hw: Math.abs(right[0].x) - right[0].depth / 2, neckY: right[0].neckY };
    for (let i = 1; i < right.length; i++) {
      if (z <= right[i].z) {
        const a = right[i - 1];
        const b = right[i];
        const t = (z - a.z) / (b.z - a.z || 1);
        return {
          hw: Math.abs(a.x + (b.x - a.x) * t) - (a.depth + (b.depth - a.depth) * t) / 2,
          neckY: a.neckY + (b.neckY - a.neckY) * t,
        };
      }
    }
    const last = right[right.length - 1];
    return { hw: Math.abs(last.x) - last.depth / 2, neckY: last.neckY };
  };

  const rows = 44;
  const cols = 36;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ir = 0; ir <= rows; ir++) {
    const rz = ir / rows; // 0 posterior, 1 anterior
    const z = zBack + (zFront - zBack) * rz;
    const { hw: hwRaw, neckY } = sideAt(Math.max(z, backZ));
    // Rounded posterior closure (soft palate / retromolar taper) and a
    // rounded anterior edge behind the incisors.
    const postTaper = 0.62 + 0.38 * smoothstep(0, 0.16, rz);
    const antTaper = 0.55 + 0.45 * smoothstep(1, 0.86, rz);
    const hw = Math.max(0.12, hwRaw * postTaper * antTaper);
    const edgeY = neckY + dir * 0.94;
    for (let ic = 0; ic <= cols; ic++) {
      const cx = (ic / cols) * 2 - 1; // -1..1 across
      const x = cx * hw;
      const domeProfile = Math.pow(Math.max(0, 1 - cx * cx), 0.75);
      let y: number;
      if (up) {
        // Vault: highest at midline, deeper toward the back.
        const vault = (0.22 + 0.34 * (1 - rz)) * domeProfile;
        // Rugae: transverse ridges on the anterior third.
        const rugaeMask = smoothstep(0.62, 0.8, rz) * (1 - smoothstep(0.94, 1, rz));
        const rugae = -0.04 * Math.sin((zFront - z) * 10.5) * rugaeMask * Math.exp(-Math.pow(x / 1.15, 2));
        // Soft palate falls away at the very back.
        const soft = -0.5 * smoothstep(0.14, 0, rz) * domeProfile;
        y = edgeY + dir * (vault + rugae + soft);
      } else {
        // Sublingual floor: edges rise to the lingual gum, centre is a
        // shallow depression under the tongue space.
        y = neckY - 0.98 + 0.34 * domeProfile + 0.1 * smoothstep(0.7, 1, rz) * domeProfile;
      }
      positions.push(x, y, z);
      uvs.push((x + 3) / 2.2, (z + 3) / 2.2);
    }
  }
  const ring = cols + 1;
  for (let ir = 0; ir < rows; ir++) {
    for (let ic = 0; ic < cols; ic++) {
      const a = ir * ring + ic;
      const b = a + 1;
      const cc = a + ring;
      const dd = cc + 1;
      if (up) indices.push(a, b, cc, b, dd, cc);
      else indices.push(a, cc, b, b, cc, dd);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Alveolar ridge + gingiva as a swept cross-section following the arch:
 * thin attached gingiva hugging each neck, scalloped margin with papillae
 * peaking between teeth, natural ridge thickness, tapered rounded
 * posterior ends. Not a tube, not a slab.
 */
export function buildSculptedGumGeometry(stations: GumStation[], up: boolean): THREE.BufferGeometry {
  const dir = up ? 1 : -1;
  // Extend past the last molars so the ridge tapers closed behind them.
  const ext = (a: GumStation, b: GumStation): GumStation => ({
    x: a.x + (a.x - b.x) * 0.85,
    z: a.z + (a.z - b.z) * 0.85,
    depth: a.depth * 0.72,
    neckY: a.neckY,
  });
  const pts: GumStation[] = [
    ext(stations[0], stations[1]),
    ...stations,
    ext(stations[stations.length - 1], stations[stations.length - 2]),
  ];
  const curve = new THREE.CatmullRomCurve3(
    pts.map((p) => new THREE.Vector3(p.x, p.neckY, p.z)),
    false,
    "catmullrom",
    0.35
  );
  // Arc-length parameter of each control station, for depth/neck/papilla
  // interpolation independent of curve parameterisation.
  const chord: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    chord.push(chord[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }
  const totalChord = chord[chord.length - 1] || 1;

  // Cross-section profile: [outward offset beyond tooth surface, rootward
  // distance from neck]. Negative rootward = crownward (margin on crown).
  // Buccal margin -> buccal ridge -> crest -> lingual ridge -> lingual
  // margin -> inner bridge (hidden inside the tooth) -> close.
  const profile: [number, number, "b" | "l" | "c" | "i"][] = [
    [0.035, -0.1, "b"],
    [0.1, 0.0, "b"],
    [0.155, 0.3, "b"],
    [0.135, 0.62, "b"],
    [0.06, 0.9, "b"],
    [0.0, 1.02, "c"],
    [-0.06, 0.9, "l"],
    [-0.12, 0.6, "l"],
    [-0.13, 0.3, "l"],
    [-0.08, 0.0, "l"],
    [-0.03, -0.09, "l"],
    [-0.3, -0.1, "i"],
    [0.3, -0.1, "i"],
  ];
  const profN = profile.length;
  const samples = 260;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const centre = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  for (let is = 0; is <= samples; is++) {
    const u = is / samples;
    curve.getPointAt(u, centre);
    curve.getTangentAt(u, tangent);
    // Outward horizontal normal (away from arch centre).
    let nx = tangent.z;
    let nz = -tangent.x;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    if (nx * centre.x + nz * (centre.z + 0.2) < 0) {
      nx = -nx;
      nz = -nz;
    }
    // Interpolate depth / neckY / papilla phase at this arc position.
    const arc = u * totalChord;
    let seg = 0;
    while (seg < chord.length - 2 && chord[seg + 1] < arc) seg++;
    const segT = Math.max(
      0,
      Math.min(1, (arc - chord[seg]) / (chord[seg + 1] - chord[seg] || 1))
    );
    const depth = pts[seg].depth + (pts[seg + 1].depth - pts[seg].depth) * segT;
    const neckY = pts[seg].neckY + (pts[seg + 1].neckY - pts[seg].neckY) * segT;
    // Papilla peaks midway between tooth centres (at the contact), but
    // not in the extension segments beyond the last molars.
    const inArch = seg >= 1 && seg <= pts.length - 3;
    const papilla = inArch ? Math.pow(Math.sin(Math.PI * segT), 1.4) : 0;
    // Posterior taper: cross-section shrinks toward the ridge core.
    const endTaper = 0.18 + 0.82 * smoothstep(0, 0.035, u) * smoothstep(1, 0.965, u);

    for (let ip = 0; ip <= profN; ip++) {
      const [off, rootward, side] = profile[ip % profN];
      const half = depth / 2;
      let o: number;
      if (side === "b") o = half + off;
      else if (side === "l") o = -(half - off); // off is negative on lingual side
      else if (side === "c") o = 0;
      else o = off * depth; // inner bridge
      let r = rootward;
      // Scalloped margin: papilla reaches crownward between teeth and
      // fills the embrasure; margin over each centre sits rootward.
      if (rootward < 0 && side !== "i") {
        r -= papilla * 0.075;
        o += Math.sign(o) * papilla * 0.035;
      }
      // Taper toward a point inside the ridge at the posterior ends.
      o *= endTaper;
      r = 0.42 + (r - 0.42) * endTaper;
      positions.push(centre.x + nx * o, neckY + dir * r, centre.z + nz * o);
      uvs.push(u * 18, ip / profN);
    }
  }
  const ring = profN + 1;
  for (let is = 0; is < samples; is++) {
    for (let ip = 0; ip < profN; ip++) {
      const a = is * ring + ip;
      const b = a + 1;
      const cc = a + ring;
      const dd = cc + 1;
      if (up) indices.push(a, cc, b, b, cc, dd);
      else indices.push(a, b, cc, b, dd, cc);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}


/* ---------- procedural PBR CanvasTexture helpers ---------- */
type TextureBundle = {
  enamelMap: THREE.CanvasTexture;
  enamelBump: THREE.CanvasTexture;
  enamelRough: THREE.CanvasTexture;
  enamelStainMap: THREE.CanvasTexture;
  enamelDeadMap: THREE.CanvasTexture;
  dentinMap: THREE.CanvasTexture;
  dentinCutMap: THREE.CanvasTexture;
  boneMap: THREE.CanvasTexture;
  boneBump: THREE.CanvasTexture;
  gumMap: THREE.CanvasTexture;
  gumBump: THREE.CanvasTexture;
};

let cachedTextures: TextureBundle | null = null;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  return [canvas, ctx];
}

function finalize(canvas: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function getDentalTextures(): TextureBundle | null {
  if (typeof document === "undefined") return null;
  if (cachedTextures) return cachedTextures;

  // 1. Healthy enamel color map (warmer ivory near CEJ -> pearlescent enamel -> subtle natural occlusal warmth)
  const [ec, ectx] = makeCanvas(512, 512);
  const eg = ectx.createLinearGradient(0, 512, 0, 0);
  eg.addColorStop(0.0, "#EFD9AC"); // natural warmer cervical enamel near gumline
  eg.addColorStop(0.28, "#F4E5C4");
  eg.addColorStop(0.68, "#F8EFD8");
  eg.addColorStop(0.92, "#EFF1E6"); // subtle translucent incisal edge
  eg.addColorStop(1.0, "#EFF1EC");
  ectx.fillStyle = eg;
  ectx.fillRect(0, 0, 512, 512);
  ectx.scale(2, 2);
  // Translucent bluish-grey incisal/occlusal rim
  const inc = ectx.createLinearGradient(0, 42, 0, 0);
  inc.addColorStop(0, "rgba(214,228,232,0)");
  inc.addColorStop(1, "rgba(203,220,228,0.32)");
  ectx.fillStyle = inc;
  ectx.fillRect(0, 0, 256, 42);
  // Faint vertical enamel-prism striations
  for (let x = 0; x < 256; x += 3) {
    ectx.fillStyle = `rgba(190,170,135,${0.025 + 0.02 * Math.abs(Math.sin(x * 0.7))})`;
    ectx.fillRect(x, 30, 1, 226);
  }
  // Subtle perikymata horizontal bands
  for (let y = 0; y < 256; y += 5) {
    ectx.fillStyle = `rgba(205, 188, 160, ${0.03 + (y / 256) * 0.025})`;
    ectx.fillRect(0, y, 256, 1.5);
  }

  // Faint craze lines + subtle hypocalcified white flecks (natural, not damage)
  ectx.strokeStyle = "rgba(160,145,120,0.10)";
  for (let i = 0; i < 26; i++) {
    const x = (i * 37) % 256; const y = 40 + ((i * 61) % 180);
    ectx.beginPath(); ectx.moveTo(x, y);
    ectx.quadraticCurveTo(x + 3 - (i % 5), y + 22, x + 1, y + 44); ectx.stroke();
  }
  for (let i = 0; i < 40; i++) {
    const x = (i * 83) % 256, y = 30 + ((i * 47) % 210), r = 2 + (i % 5);
    const g2 = ectx.createRadialGradient(x, y, 0, x, y, r);
    g2.addColorStop(0, "rgba(255,255,252,0.20)"); g2.addColorStop(1, "rgba(255,255,252,0)");
    ectx.fillStyle = g2; ectx.beginPath(); ectx.arc(x, y, r, 0, Math.PI * 2); ectx.fill();
  }

  // 2. Enamel micro-bump map (perikymata striations)
  const [ebc, ebctx] = makeCanvas(256, 256);
  ebctx.fillStyle = "#808080";
  ebctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    const shade = 118 + Math.round(Math.sin(y * 0.45) * 16);
    ebctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ebctx.fillRect(0, y, 256, 2);
  }

  // 3. Stained / discolored enamel map (tea, coffee, tobacco, fluorosis)
  const [sc, sctx] = makeCanvas(256, 256);
  const sg = sctx.createLinearGradient(0, 256, 0, 0);
  sg.addColorStop(0.0, "#8E6327");
  sg.addColorStop(0.32, "#BD944A");
  sg.addColorStop(0.7, "#D4B56C");
  sg.addColorStop(1.0, "#C9AE6E");
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = (i * 73) % 256;
    const y = 80 + ((i * 53) % 176);
    const r = 6 + (i % 16);
    const g = sctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(92,58,20,0.28)");
    g.addColorStop(1, "rgba(92,58,20,0)");
    sctx.fillStyle = g;
    sctx.beginPath();
    sctx.arc(x, y, r, 0, Math.PI * 2);
    sctx.fill();
  }

  // 4. Non-vital / bruised grey-brown discoloration map
  const [dc, dctx] = makeCanvas(256, 256);
  const dg = dctx.createLinearGradient(0, 256, 0, 0);
  dg.addColorStop(0.0, "#6E655A");
  dg.addColorStop(0.5, "#8E877D");
  dg.addColorStop(1.0, "#B0ABA2");
  dctx.fillStyle = dg;
  dctx.fillRect(0, 0, 256, 256);

  // 5. Dentin / root organic texture
  const [rtc, rtctx] = makeCanvas(128, 128);
  const rg = rtctx.createLinearGradient(0, 0, 0, 128);
  rg.addColorStop(0, "#F0E2C2");
  rg.addColorStop(0.6, "#E7D3AA");
  rg.addColorStop(1, "#DBC093");
  rtctx.fillStyle = rg;
  rtctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    rtctx.fillStyle = `rgba(155,120,65,0.08)`;
    rtctx.fillRect((i * 19) % 128, 0, 2, 128);
  }

  // 6. Gingiva (gum) mottled coral-pink texture
  const [gc, gctx] = makeCanvas(256, 256);
  gctx.fillStyle = "#C98A90";
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 320; i++) {
    const x = (i * 97) % 256;
    const y = (i * 47) % 256;
    const r = 3 + (i % 10);
    gctx.fillStyle =
      i % 3 === 0
        ? "rgba(176,96,104,0.12)"
        : i % 3 === 1
          ? "rgba(230,168,170,0.13)"
          : "rgba(156,82,92,0.08)";
    gctx.beginPath();
    gctx.arc(x, y, r, 0, Math.PI * 2);
    gctx.fill();
  }

  // 7. Gingiva stippled orange-peel bump map
  const [gbc, gbctx] = makeCanvas(256, 256);
  gbctx.fillStyle = "#808080";
  gbctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    const x = (i * 79) % 256;
    const y = (i * 131) % 256;
    gbctx.fillStyle = i % 2 === 0 ? "rgba(100,100,100,0.45)" : "rgba(155,155,155,0.35)";
    gbctx.beginPath();
    gbctx.arc(x, y, 1.3, 0, Math.PI * 2);
    gbctx.fill();
  }

  // Fine capillary network under the gingival surface
  for (let i = 0; i < 46; i++) {
    const x0 = (i * 61) % 256;
    const y0 = (i * 89) % 256;
    gctx.strokeStyle = "rgba(146,48,60,0.11)";
    gctx.lineWidth = 0.8;
    gctx.beginPath();
    gctx.moveTo(x0, y0);
    gctx.quadraticCurveTo(x0 + 14 - (i % 5) * 6, y0 + 10, x0 + 26 - (i % 7) * 7, y0 + 22);
    gctx.stroke();
  }

  const gumMap = finalize(gc, true);
  gumMap.wrapT = THREE.RepeatWrapping;
  gumMap.repeat.set(6, 2);

  const gumBump = finalize(gbc, false);
  gumBump.wrapT = THREE.RepeatWrapping;
  gumBump.repeat.set(6, 2);

  // 8. Dentin cutaway map with fine radial dentinal tubule striations
  const [dcc, dcctx] = makeCanvas(256, 256);
  const dcg = dcctx.createRadialGradient(128, 128, 12, 128, 128, 150);
  dcg.addColorStop(0, "#E7CD8B");
  dcg.addColorStop(0.55, "#DFBF75");
  dcg.addColorStop(1, "#CCA556");
  dcctx.fillStyle = dcg;
  dcctx.fillRect(0, 0, 256, 256);
  for (let a = 0; a < 180; a++) {
    const ang = (a / 180) * Math.PI * 2;
    dcctx.strokeStyle = a % 2 === 0 ? "rgba(170,125,45,0.14)" : "rgba(255,244,210,0.16)";
    dcctx.lineWidth = 1;
    dcctx.beginPath();
    dcctx.moveTo(128 + Math.cos(ang) * 18, 128 + Math.sin(ang) * 18);
    dcctx.lineTo(128 + Math.cos(ang) * 140, 128 + Math.sin(ang) * 140);
    dcctx.stroke();
  }

  // 9. Trabecular (spongy) alveolar bone color & porous bump map
  const [bc, bctx] = makeCanvas(256, 256);
  bctx.fillStyle = "#EADCC3";
  bctx.fillRect(0, 0, 256, 256);
  const [bbc, bbctx] = makeCanvas(256, 256);
  bbctx.fillStyle = "#A0A0A0";
  bbctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = (i * 67 + (i % 7) * 19) % 256;
    const y = (i * 113 + (i % 5) * 23) % 256;
    const r = 2 + (i % 6);
    bctx.fillStyle = i % 3 === 0 ? "rgba(182,135,98,0.34)" : "rgba(205,168,132,0.28)";
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();

    bbctx.fillStyle = "rgba(45,45,45,0.75)";
    bbctx.beginPath();
    bbctx.arc(x, y, r, 0, Math.PI * 2);
    bbctx.fill();
  }

  // Enamel roughness variation: polished facets smoother, cervical/groove zones rougher
  const [erc, erctx] = makeCanvas(256, 256);
  const erg = erctx.createLinearGradient(0, 256, 0, 0);
  erg.addColorStop(0, "#5A5A5A"); erg.addColorStop(0.35, "#383838");
  erg.addColorStop(0.8, "#2E2E2E"); erg.addColorStop(1, "#454545");
  erctx.fillStyle = erg; erctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 500; i++) {
    const x = (i * 71) % 256, y = (i * 97) % 256;
    erctx.fillStyle = i % 2 ? "rgba(90,90,90,0.25)" : "rgba(30,30,30,0.25)";
    erctx.fillRect(x, y, 3, 8);
  }

  cachedTextures = {
    enamelMap: finalize(ec, true),
    enamelRough: finalize(erc, false),
    enamelBump: finalize(ebc, false),
    enamelStainMap: finalize(sc, true),
    enamelDeadMap: finalize(dc, true),
    dentinMap: finalize(rtc, true),
    dentinCutMap: finalize(dcc, true),
    boneMap: finalize(bc, true),
    boneBump: finalize(bbc, false),
    gumMap,
    gumBump,
  };
  return cachedTextures;
}
