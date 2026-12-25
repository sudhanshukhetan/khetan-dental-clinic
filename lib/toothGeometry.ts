import * as THREE from "three";

export type ToothDim = { w: number; d: number; h: number; rl: number };

export const TOOTH_DIM: Record<number, ToothDim> = {
  1: { w: 0.88, d: 0.56, h: 1.04, rl: 1.28 },
  2: { w: 0.68, d: 0.52, h: 0.94, rl: 1.2 },
  3: { w: 0.76, d: 0.78, h: 1.02, rl: 1.5 },
  4: { w: 0.72, d: 0.84, h: 0.88, rl: 1.22 },
  5: { w: 0.74, d: 0.86, h: 0.84, rl: 1.18 },
  6: { w: 1.12, d: 1.1, h: 0.78, rl: 1.18 },
  7: { w: 1.02, d: 1.02, h: 0.74, rl: 1.12 },
  8: { w: 0.92, d: 0.94, h: 0.7, rl: 0.95 },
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
 * Generates an anatomically sculpted crown BufferGeometry for tooth type k (1..8).
 * Origin: cementoenamel junction (CEJ / gumline) at y = 0, crown grows toward +y.
 * +z is labial/buccal (outward cheek/lip side), -z is lingual/palatal (tongue side).
 */
function buildCrownGeometry(k: number, worn = false, abraded = false, hero = false): THREE.BufferGeometry {
  const d = TOOTH_DIM[k];
  const rx0 = d.w * 0.5;
  const rz0 = d.d * 0.5;
  const height = worn ? d.h * 0.78 : d.h;

  // Hero (inspected) tooth gets ~2x tessellation so speculars roll smoothly
  // with zero visible faceting; arch teeth stay perf-safe.
  const segU = hero ? (k >= 6 ? 144 : 120) : k >= 6 ? 72 : 56;
  const segV = hero ? (k >= 6 ? 64 : 56) : k >= 6 ? 32 : 28;

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cNeck = new THREE.Color("#F1E3C2");
  const cMid = new THREE.Color("#FFFDF4");
  const cIncisal = new THREE.Color("#F2F6F2");
  const cGroove = new THREE.Color("#D9C69E");
  const tmpColor = new THREE.Color();

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = CEJ collar, 1 = occlusal / incisal surface

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const th = u * Math.PI * 2;
      const c = Math.cos(th); // x direction (mesial/distal)
      const s = Math.sin(th); // z direction (+1 labial/buccal, -1 lingual/palatal)

      let x = 0;
      let y = v * height;
      let z = 0;
      let grooveFactor = 0;

      if (k === 1 || k === 2) {
        // ---- INCISOR: shovel crown, labial convexity, palatal fossa, cingulum, incisal edge ----
        const neck = 0.83;
        const flareX =
          v < 0.72
            ? neck + (1.0 - neck) * smoothstep(0, 0.72, v)
            : 1.0 - 0.05 * smoothstep(0.72, 1, v);
        // Thickness narrows sharply toward the incisal edge (chisel)
        const baseZ = v < 0.35 ? 0.88 + 0.16 * Math.sin((v / 0.35) * Math.PI * 0.5) : 1.04;
        const chiselZ = baseZ * (1 - 0.58 * Math.pow(smoothstep(0.28, 1, v), 1.35));
        const sqPower = 2.5 + 1.3 * smoothstep(0.15, 0.9, v);

        const [px, pz] = superellipse(c, s, rx0 * flareX, rz0 * chiselZ, sqPower);
        x = px;
        z = pz;

        // Labial subtle convexity & faint developmental depressions
        if (s > 0) {
          const lobe = Math.cos(c * Math.PI * 1.4) * 0.014 * smoothstep(0.2, 0.85, v);
          z += s * (0.07 * Math.sin(v * Math.PI) + lobe);
        }
        // Palatal cingulum bulge near CEJ + concave lingual fossa higher up
        if (s < 0) {
          const cingulum = 0.095 * Math.exp(-Math.pow((v - 0.22) / 0.16, 2));
          const fossa = -0.09 * smoothstep(0.26, 0.6, v) * (1 - smoothstep(0.8, 1, v));
          const marginal = Math.pow(Math.abs(c), 2.4) * 0.045 * smoothstep(0.25, 0.9, v);
          z -= Math.abs(s) * (cingulum + fossa + marginal);
        }

        // Slight crown curvature: lateral incisor has slightly rounder distal corner
        const incisalArch = k === 2 ? -0.08 * c * c - 0.025 * Math.max(0, c) : -0.04 * Math.pow(c, 4);
        y += incisalArch * smoothstep(0.6, 1, v) * height;
        // Very soft rounded incisal mamelons (only slightly visible on healthy unworn incisor)
        if (!worn) {
          // Three mamelon lobes (mesial / central / distal) on the incisal edge
          const mamelon =
            Math.exp(-Math.pow((c + 0.55) / 0.3, 2)) +
            Math.exp(-Math.pow(c / 0.3, 2)) +
            Math.exp(-Math.pow((c - 0.55) / 0.3, 2));
          y += 0.011 * mamelon * smoothstep(0.82, 1, v);
          const devGroove = Math.exp(-Math.pow((Math.abs(c) - 0.28) / 0.09, 2)) * smoothstep(0.3, 0.9, v) * Math.max(0, s);
          z -= devGroove * 0.012; // actual shallow labial developmental depressions
          grooveFactor = Math.max(grooveFactor, 0.35 * devGroove);
        }
        // Slight CEJ cervical line scallop
        y -= 0.045 * Math.abs(s) * (1 - smoothstep(0, 0.25, v));
      } else if (k === 3) {
        // ---- CANINE: bold labial ridge, pointed pentagonal cusp ----
        const neck = 0.82;
        const flareX =
          v < 0.56
            ? neck + (1.03 - neck) * smoothstep(0, 0.56, v)
            : 1.03 * (1 - 0.6 * Math.pow(smoothstep(0.56, 1, v), 1.45));
        const taperZ =
          v < 0.42
            ? 0.9 + 0.13 * smoothstep(0, 0.42, v)
            : 1.03 * (1 - 0.6 * Math.pow(smoothstep(0.42, 1, v), 1.35));

        const [px, pz] = superellipse(c, s, rx0 * flareX, rz0 * taperZ, 2.2);
        x = px;
        z = pz;

        // Prominent labial ridge
        if (s > 0) {
          z += s * Math.exp(-Math.pow(c * 1.9, 2)) * 0.075 * Math.sin(v * Math.PI);
        } else {
          // Lingual cingulum + subtle lingual ridge
          const cing = 0.085 * Math.exp(-Math.pow((v - 0.22) / 0.15, 2));
          const fossa = -0.055 * smoothstep(0.32, 0.65, v) * (1 - smoothstep(0.82, 1, v));
          z -= Math.abs(s) * (cing + fossa);
        }
        // Characteristic pointed cusp peak at tip
        if (!worn) {
          const cuspPeak = Math.pow(Math.max(0, 1 - Math.abs(c - 0.1) * (c < 0.1 ? 1.35 : 0.9)), 1.2) * 0.065;
          y += cuspPeak * smoothstep(0.6, 1, v);
        }
        y -= 0.04 * Math.abs(s) * (1 - smoothstep(0, 0.25, v));
      } else if (k === 4 || k === 5) {
        // ---- PREMOLAR: rounded buccal & lingual walls, 2 sculpted cusps + central groove ----
        const neck = 0.8;
        const bulge =
          v < 0.58
            ? neck + (1.02 - neck) * smoothstep(0, 0.58, v)
            : 1.02 - 0.16 * smoothstep(0.58, 1, v);
        const [px, pz] = superellipse(c, s, rx0 * bulge, rz0 * bulge, 2.9);
        x = px;
        z = pz;

        // Sculpted buccal (+z) and lingual (-z) cusps with central groove
        const nx = x / rx0;
        const nz = z / rz0;
        const env = smoothstep(0.62, 1, v);
        const buccalCusp = 0.17 * Math.exp(-(nx * nx * 1.4 + Math.pow(nz - 0.58, 2) * 4.5));
        const lingualCusp =
          (k === 4 ? 0.1 : 0.135) * Math.exp(-(nx * nx * 1.6 + Math.pow(nz + 0.58, 2) * 5.0));
        const groove = -0.1 * Math.exp(-Math.pow(nz / 0.22, 2)) * (1 - Math.min(1, nx * nx * 0.8));
        const centralPit = -0.05 * Math.exp(-(nx * nx + nz * nz) * 6.0);
        const marginalRidges = 0.045 * Math.exp(-Math.pow((Math.abs(nx) - 0.78) / 0.2, 2));
        const rim = 0.055 * Math.pow(Math.min(1, Math.hypot(nx, nz * 0.9)), 2.2);

        // Triangular ridges running from each cusp tip down to the central groove
        const triRidge = 0.05 * Math.exp(-Math.pow(nx / 0.16, 2)) * Math.abs(nz) * (1 - Math.abs(nz) * 0.55);
        y += env * (worn ? groove * 0.35 + rim * 0.2 : buccalCusp + lingualCusp + groove + centralPit + marginalRidges + rim + triRidge);
        grooveFactor = env * Math.exp(-Math.pow(nz / 0.28, 2)) * (1 - Math.min(1, nx * nx * 0.7));
        // Subtle inward dome near very top rim
        if (v > 0.9) {
          const cap = smoothstep(0.9, 1, v);
          x *= 1 - 0.08 * cap;
          z *= 1 - 0.08 * cap;
        }
        y -= 0.03 * Math.abs(s) * (1 - smoothstep(0, 0.25, v));
      } else {
        // ---- MOLAR (6, 7, 8): broad occlusal table, 4-5 anatomical cusps + central fossa & fissures ----
        const neck = 0.81;
        const bulge =
          v < 0.56
            ? neck + (1.02 - neck) * smoothstep(0, 0.56, v)
            : 1.02 - 0.13 * smoothstep(0.56, 1, v);
        const pwr = k === 8 ? 3.0 : 3.7;
        const [px, pz] = superellipse(c, s, rx0 * bulge, rz0 * bulge, pwr);
        x = px;
        z = pz;

        // Slight buccal/lingual anatomical grooves along side walls
        const sideGroove =
          -0.035 * Math.exp(-Math.pow(c / 0.18, 2)) * Math.abs(s) * smoothstep(0.25, 0.85, v);
        z += Math.sign(s) * sideGroove;

        // Occlusal cusps & central developmental cross-grooves
        const nx = x / rx0;
        const nz = z / rz0;
        const env = smoothstep(0.68, 1, v);

        const c1 = Math.exp(-(Math.pow(nx - 0.5, 2) * 3.8 + Math.pow(nz - 0.5, 2) * 3.8));
        const c2 = Math.exp(-(Math.pow(nx + 0.5, 2) * 3.8 + Math.pow(nz - 0.5, 2) * 3.8));
        const c3 = Math.exp(-(Math.pow(nx - 0.5, 2) * 3.8 + Math.pow(nz + 0.5, 2) * 3.8));
        const c4 = Math.exp(-(Math.pow(nx + 0.5, 2) * 3.8 + Math.pow(nz + 0.5, 2) * 3.8));
        const cuspAmp = k === 6 ? 0.078 : k === 7 ? 0.07 : 0.058;
        // 5th (distal) cusp, characteristic of the 1st molar
        const c5 = k === 6 ? Math.exp(-(Math.pow(nx - 0.72, 2) * 6.0 + Math.pow(nz - 0.05, 2) * 6.0)) : 0;
        const cusps = cuspAmp * (c1 + c2 * 1.05 + c3 * 0.96 + c4 * 0.92 + c5 * 0.62);

        const mdCentre = 0.07 * Math.sin(nx * 2.6 + k) + 0.03 * Math.sin(nx * 5.1);
        const blCentre = 0.06 * Math.sin(nz * 2.9 + k * 1.7);
        const mdGroove = -0.03 * Math.exp(-Math.pow((nz - mdCentre) / 0.26, 2));
        const blGroove = -0.027 * Math.exp(-Math.pow((nx - blCentre) / 0.26, 2));
        const centralPit = -0.04 * Math.exp(-(nx * nx + nz * nz) * 5.0);

        // Oblique ridge (diagonal enamel bridge) + mesial/distal marginal ridges
        const oblique = 0.045 * Math.exp(-Math.pow((nz + nx * 0.85) / 0.17, 2)) * (1 - Math.min(1, Math.hypot(nx, nz) * 0.75));
        const marginal = 0.04 * Math.exp(-Math.pow((Math.abs(nx) - 0.82) / 0.16, 2)) * (1 - Math.abs(nz) * 0.5);
        // Cusp of Carabelli: small accessory cusp on palatal side of upper 1st molar
        const carabelli = k === 6 ? 0.05 * Math.exp(-(Math.pow(nx + 0.52, 2) * 7 + Math.pow(nz + 0.78, 2) * 7)) : 0;
        const occOffset = worn
          ? (mdGroove + blGroove) * 0.25 + centralPit * 0.35
          : cusps + mdGroove + blGroove + centralPit + oblique + marginal + carabelli;
        y += env * occOffset;
        // Cross fissures + diagonal buccal/lingual fissure extensions (stained in vertex colour)
        const diagFissure = Math.exp(-Math.pow((nz - 0.55 * Math.abs(nx)) / 0.13, 2)) * Math.max(0, nz);
        const fissureBreak = 0.72 + 0.28 * Math.sin(nx * 9.3 + nz * 7.1 + k * 3.0);
        grooveFactor =
          env *
          Math.min(
            1,
            ((Math.exp(-Math.pow((nz - mdCentre) / 0.19, 2)) +
              Math.exp(-Math.pow((nx - blCentre) / 0.19, 2))) *
              0.75 +
              diagFissure * 0.45) *
              fissureBreak
          );

        if (v > 0.92) {
          const cap = smoothstep(0.92, 1, v);
          x *= 1 - 0.05 * cap;
          z *= 1 - 0.05 * cap;
        }
        y -= 0.028 * Math.abs(s) * (1 - smoothstep(0, 0.25, v));
      }

      // Cervical constriction: subtle CEJ waist where enamel meets cementum
      const cejWaist = 1 - 0.022 * Math.exp(-Math.pow((v - 0.07) / 0.09, 2));
      x *= cejWaist;
      z *= cejWaist;

      // Cervical abrasion notch (V-shaped wedge carved right near labial gumline)
      if (abraded && s > 0.25 && v > 0.04 && v < 0.36) {
        const notch =
          Math.max(0, 1 - Math.abs(v - 0.18) / 0.12) * Math.pow((s - 0.25) / 0.75, 1.3);
        z -= notch * d.d * 0.22;
      }

      positions.push(x, y, z);
      uvs.push(u, v);

      // Anatomical vertex shading: warm cervical ivory -> pearlescent enamel -> subtle incisal/groove depth
      if (v < 0.35) {
        tmpColor.copy(cNeck).lerp(cMid, smoothstep(0, 0.35, v));
      } else if (k <= 3 && v > 0.78) {
        tmpColor.copy(cMid).lerp(cIncisal, smoothstep(0.78, 1, v));
      } else {
        tmpColor.copy(cMid);
      }
      if (grooveFactor > 0.01 && !worn) {
        tmpColor.lerp(cGroove, Math.min(1, grooveFactor) * 0.38);
      }
      // Subtle interproximal contact darkening on mesial/distal sides
      const prox = Math.pow(Math.abs(c), 3) * 0.05;
      tmpColor.offsetHSL(0, 0, -prox);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  // Side walls indices
  const ring = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * ring + iu;
      const b = a + 1;
      const c = a + ring;
      const dIdx = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, dIdx);
    }
  }

  // Close top occlusal/incisal cap smoothly into a sculpted center vertex
  let topAvgX = 0,
    topAvgY = 0,
    topAvgZ = 0;
  const topStart = segV * ring;
  for (let iu = 0; iu < segU; iu++) {
    const idx = (topStart + iu) * 3;
    topAvgX += positions[idx];
    topAvgY += positions[idx + 1];
    topAvgZ += positions[idx + 2];
  }
  topAvgX /= segU;
  topAvgY /= segU;
  topAvgZ /= segU;

  // Center depth: molars/premolars dip slightly into central fossa; incisors/canines stay crisp
  if (k >= 6) topAvgY -= worn ? 0.02 : 0.06;
  else if (k === 4 || k === 5) topAvgY -= worn ? 0.015 : 0.08;
  else if (k === 3 && !worn) topAvgY += 0.02;

  const topCenterColor =
    k >= 4 && !worn ? cMid.clone().lerp(cGroove, 0.35) : k <= 3 ? cIncisal : cMid;
  // Concentric inner rings so the occlusal table shades as a continuous
  // sculpted surface instead of long star-fan triangles meeting at a point.
  const capRings = hero ? [0.8, 0.62, 0.44, 0.26] : [0.72, 0.5, 0.3];
  let prevRingStart = topStart;
  for (const f of capRings) {
    const ringStart = positions.length / 3;
    const lift = Math.pow(1 - f, 1.6); // ease height toward centre depth
    for (let iu = 0; iu <= segU; iu++) {
      const src = (topStart + iu) * 3;
      const px = topAvgX + (positions[src] - topAvgX) * f;
      const pz = topAvgZ + (positions[src + 2] - topAvgZ) * f;
      const py = positions[src + 1] + (topAvgY - positions[src + 1]) * lift;
      positions.push(px, py, pz);
      uvs.push(0.5 + (px / (rx0 * 2 || 1)) * 0.5, 0.5 + (pz / (rz0 * 2 || 1)) * 0.5);
      const cc = new THREE.Color(colors[src], colors[src + 1], colors[src + 2]).lerp(topCenterColor, lift * 0.85);
      colors.push(cc.r, cc.g, cc.b);
    }
    for (let iu = 0; iu < segU; iu++) {
      indices.push(prevRingStart + iu, ringStart + iu, prevRingStart + iu + 1);
      indices.push(prevRingStart + iu + 1, ringStart + iu, ringStart + iu + 1);
    }
    prevRingStart = ringStart;
  }
  const topCenterIdx = positions.length / 3;
  positions.push(topAvgX, topAvgY, topAvgZ);
  uvs.push(0.5, 0.5);
  colors.push(topCenterColor.r, topCenterColor.g, topCenterColor.b);
  for (let iu = 0; iu < segU; iu++) {
    indices.push(prevRingStart + iu, topCenterIdx, prevRingStart + iu + 1);
  }

  // Close bottom CEJ cap (meets roots cleanly)
  const botCenterIdx = positions.length / 3;
  positions.push(0, 0, 0);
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
  const cCerv = new THREE.Color("#F4EAD0"); // pale cementum at neck
  const cApex = new THREE.Color("#DEC9A2"); // natural ivory-cementum toward apex
  const rc = new THREE.Color();

  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV; // 0 = CEJ, 1 = root apex
    const y = -t * spec.len;
    const taper = Math.pow(1 - t, 0.58);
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
      const flute = 1 - 0.1 * Math.pow(Math.abs(Math.cos(th)), 3) * (1 - t * 0.8);
      const x = cx + Math.cos(th) * r * sx * flute;
      const z = cz + Math.sin(th) * r * sz * flute;
      positions.push(x, y, z);
      uvs.push(u, t);
      rc.copy(cCerv).lerp(cApex, Math.pow(t, 0.8));
      const fluteShade = 1 - 0.1 * Math.pow(Math.abs(Math.cos(th)), 3) * (1 - t);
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
  positions.push(spec.x + spec.bendX, -spec.len - 0.008, spec.z + spec.bendZ);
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
export function buildPulpCanalGeometry(spec: RootSpec, crownH: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector3(spec.x * 0.28, crownH * 0.3, spec.z * 0.28),
    new THREE.Vector3(spec.x * 0.65, -0.04, spec.z * 0.65),
    new THREE.Vector3(spec.x + spec.bendX * 0.25, -spec.len * 0.45, spec.z + spec.bendZ * 0.25),
    new THREE.Vector3(spec.x + spec.bendX * 0.8, -spec.len * 0.82, spec.z + spec.bendZ * 0.8),
    new THREE.Vector3(spec.x + spec.bendX, -spec.len * 0.985, spec.z + spec.bendZ),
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
    const r = 0.052 * Math.pow(1 - t, 0.65) + 0.008;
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

/**
 * Sculpted anatomical palatal vault (upper) or mandibular lingual floor (lower)
 * so the jaw looks like a complete, solid clinical specimen from every angle.
 */
export function buildPalateGeometry(
  archPoints: THREE.Vector3[],
  up: boolean
): THREE.BufferGeometry {
  // Arch points run from right posterior (18/48) -> anterior (11/21) -> left posterior (28/38)
  const curve = new THREE.CatmullRomCurve3(archPoints);
  const segU = 72;
  const segV = 18; // from outer dental arch inward toward midline palate/floor
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const baseY = archPoints[Math.floor(archPoints.length / 2)].y;
  const dir = up ? 1 : -1;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = gum arch, 1 = inner midline/posterior vault
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const p = curve.getPointAt(u);
      // Blend toward the midline seam: x -> 0 while z follows the palate's
      // own front-to-back span, so the vault is a shaped surface, not a fan
      // sheet converging on one point. Lower floor stays narrower/shallower.
      const zMid = -2.45 + 4.85 * Math.pow(Math.sin(Math.PI * u), 0.85);
      const x = p.x * (1 - v * (up ? 0.99 : 0.9));
      const z = p.z + (zMid - p.z) * v * (up ? 0.96 : 0.82);
      // Upper palate arches upward (+y); lower sublingual floor dips gently (-y)
      const dome = up
        ? Math.sin(v * Math.PI * 0.62) * 1.05 * (0.55 + 0.45 * Math.sin(Math.PI * u))
        : -Math.sin(v * Math.PI * 0.55) * 0.42;
      // Subtle palatal rugae ripples on anterior upper palate
      const rugae =
        up && v > 0.12 && v < 0.62
          ? Math.sin(v * Math.PI * 7) * 0.03 * (1 - Math.abs(u - 0.5) * 1.6)
          : 0;
      // Midpalatine raphe groove + incisive papilla bump (upper palate)
      const raphe = up ? -0.035 * Math.exp(-Math.pow((u - 0.5) / 0.035, 2)) * smoothstep(0.25, 0.8, v) : 0;
      const incisive = up ? 0.07 * Math.exp(-(Math.pow((u - 0.5) / 0.045, 2) + Math.pow((v - 0.18) / 0.09, 2))) : 0;
      const y = p.y * (1 - v * 0.2) + baseY * (v * 0.2) + dome + dir * 0.18 + rugae + raphe + incisive;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const ring = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * ring + iu;
      const b = a + 1;
      const c = a + ring;
      const d = c + 1;
      if (up) {
        indices.push(a, b, c);
        indices.push(b, d, c);
      } else {
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted gingival arch with organic scalloped collar ridges between teeth. */
export function buildSculptedGumGeometry(
  points: THREE.Vector3[],
  up: boolean
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const tubularSegments = 240;
  const radialSegments = 28;
  const baseRadius = 0.5;
  const geo = new THREE.TubeGeometry(curve, tubularSegments, baseRadius, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const dir = up ? 1 : -1;

  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const ringIdx = Math.floor(i / (radialSegments + 1));
    const u = ringIdx / tubularSegments;
    curve.getPointAt(u, c);

    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const dz = p.z - c.z;

    // Interdental papillae: triangular peaks between teeth, scalloped margin over each crown
    const papillaWave = Math.sin(u * Math.PI * 16 + Math.PI / 2);
    const scallop = Math.sign(papillaWave) * Math.pow(Math.abs(papillaWave), 0.3) * 0.15;
    // Taper the tube closed at both posterior ends (no pink oval blobs)
    const endTaper = 0.32 + 0.68 * smoothstep(0, 0.045, u) * smoothstep(1, 0.955, u);
    // Orange-peel stippling micro-relief (deterministic hash noise)
    const stipple =
      Math.sin(u * 620 + Math.atan2(dz, dx) * 9) * Math.sin(u * 430 - dy * 14) * 0.016;
    // Flatten slightly on the outer gingival crest toward the root apex and widen vertically
    const crestSide = (dy * dir > 0 ? 1.28 : 0.62) * endTaper;
    const outward = (Math.hypot(dx, dz) > 0 ? 0.68 + scallop * 0.35 + stipple : 1) * endTaper;

    pos.setXYZ(
      i,
      c.x + dx * outward,
      c.y + dy * crestSide + dir * scallop * (dy * dir < 0 ? 0.85 : 0.15),
      c.z + dz * outward
    );
  }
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
  eg.addColorStop(0.0, "#F3E7CB"); // natural warmer cervical enamel near gumline
  eg.addColorStop(0.28, "#F7EFDC");
  eg.addColorStop(0.68, "#FBF7EC");
  eg.addColorStop(0.92, "#F4F7F4"); // subtle translucent incisal edge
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
