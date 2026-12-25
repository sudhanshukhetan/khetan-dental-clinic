"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Html, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { TYPE, ISS, uni } from "@/lib/teethData";
import AnatomyCutaway from "@/components/AnatomyCutaway";
import {
  TOOTH_DIM,
  type ToothDim,
  buildPalateGeometry,
  buildPulpCanalGeometry,
  buildSculptedGumGeometry,
  getCrownGeometry,
  getDentalTextures,
  getRootGeometries,
  getRootSpecs,
} from "@/lib/toothGeometry";

/* ---------- jaw arch layout ---------- */
type Fx = {
  opacity?: number;
  tiltX?: number;
  rotY?: number;
  shiftZ?: number;
  stain?: boolean;
  dead?: boolean;
  worn?: boolean;
  abraded?: boolean;
};

// Anatomical arch form: narrow and deep (width:depth like a real dental
// arch), not a wide shallow ellipse. Upper arch slightly larger than
// lower; lower anteriors are much narrower than upper ones, and the
// layout spacing uses each tooth's effective width so proximal contacts
// are tight with no piano-key gaps.
const UPPER_ORDER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER_ORDER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const ALL_TEETH = [...UPPER_ORDER, ...LOWER_ORDER];

const widthScale = (f: number) =>
  f >= 30 ? [0.78, 0.86, 0.92, 0.96, 0.96, 0.99, 0.99, 0.96][(f % 10) - 1] : 1;
const depthScale = (f: number) => (f >= 30 ? 0.95 : 1);
const effW = (f: number) => TOOTH_DIM[f % 10].w * widthScale(f);
const effD = (f: number) => TOOTH_DIM[f % 10].d * depthScale(f);

const LAYOUT: Record<number, { x: number; z: number; ry: number }> = (() => {
  const out: Record<number, { x: number; z: number; ry: number }> = {};
  const arch = (quadrants: [number, number], A: number, B: number, zOff: number) => {
    const N = 800;
    const pts: { th: number; s: number }[] = [];
    let s = 0,
      px = 0,
      pz = 0;
    for (let i = 0; i <= N; i++) {
      const th = -Math.PI / 2 + (Math.PI * i) / N;
      const x = A * Math.sin(th);
      const z = B * Math.cos(th);
      if (i) s += Math.hypot(x - px, z - pz);
      pts.push({ th, s });
      px = x;
      pz = z;
    }
    const mid = pts[N / 2].s;
    const at = (sv: number) => {
      let lo = 0,
        hi = N;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (pts[m].s < sv) lo = m;
        else hi = m;
      }
      const a = pts[lo],
        b = pts[hi];
      const t = Math.min(1, Math.max(0, (sv - a.s) / (b.s - a.s || 1)));
      return a.th + (b.th - a.th) * t;
    };
    quadrants.forEach((q, qi) => {
      const dir = qi === 0 ? -1 : 1;
      let off = 0;
      [1, 2, 3, 4, 5, 6, 7, 8].forEach((n) => {
        const f = q * 10 + n;
        const w = effW(f);
        const th = at(mid + dir * (off + w / 2));
        // 0.99: proximal bulges just touch (contact area, no gap).
        off += w * 0.99;
        out[f] = {
          x: A * Math.sin(th),
          z: B * Math.cos(th) - zOff,
          ry: Math.atan2(B * Math.sin(th), A * Math.cos(th)),
        };
      });
    });
  };
  arch([1, 2], 3.25, 5.9, 3.3);
  arch([4, 3], 3.05, 5.6, 3.15);
  return out;
})();

// Curve of Spee: occlusal plane dips at the premolars and rises to the
// incisors/molars. tipY = distance of the crown tip from the bite plane.
const TIP_Y = [0.15, 0.15, 0.12, 0.05, 0.03, 0.06, 0.1, 0.14];
const gumY = (f: number) => (f < 30 ? 1 : -1) * (TOOTH_DIM[f % 10].h + TIP_Y[(f % 10) - 1]);

const toothWorldPos = (f: number): THREE.Vector3 => {
  const L = LAYOUT[f];
  const d = TOOTH_DIM[f % 10];
  const crownMidY = gumY(f) + (f < 30 ? -1 : 1) * (d.h * 0.45);
  return new THREE.Vector3(L.x, crownMidY, L.z);
};

/* Issue -> physical modification on the tooth itself */
const MOD: Record<string, Fx> = {
  pulp: { opacity: 0.42 },
  abscess: { opacity: 0.62 },
  cyst: { opacity: 0.6 },
  impact: { tiltX: 0.58, opacity: 0.88 },
  crowd: { rotY: 0.68, shiftZ: 0.36 },
  disc: { stain: true },
  trauma: { dead: false },
  wear: { worn: true },
  abras: { abraded: true },
  missing: { opacity: 0.13 },
};

const DEEP_ISSUES = new Set(["pulp", "abscess", "cyst", "impact"]);

/** Subtle deterministic per-tooth variation (tilt / rotation / shade / size). */
function toothVariation(f: number) {
  const rnd = (seed: number) => {
    const x = Math.sin(f * 127.1 + seed * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  return {
    tiltX: (rnd(1) - 0.5) * 0.02,
    tiltZ: (rnd(2) - 0.5) * 0.022,
    rotY: (rnd(3) - 0.5) * 0.03,
    scale: 0.995 + rnd(4) * 0.01,
    shade: 0.965 + rnd(5) * 0.035, // subtle ivory variation (multiplies map+vertex colour)
    width: 0.995 + rnd(6) * 0.01,
  };
}

/* ---------- ErrorBoundary for WebGL ---------- */
class CanvasErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="h-full grid place-items-center p-6 text-center text-sm opacity-80">
          <div>
            <p className="font-display text-xl mb-1">3D view unavailable</p>
            <p>WebGL could not start on this browser. Try hardware acceleration or another browser.</p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ---------- Realistic PBR Issue Overlays ---------- */
function FxMesh({
  k,
  d,
  toothType,
  up,
}: {
  k: string;
  d: ToothDim;
  toothType: number;
  up: boolean;
}) {
  const rootSpecs = useMemo(() => getRootSpecs(toothType, up, d.rl), [toothType, up, d.rl]);
  const pulpGeos = useMemo(
    () => (k === "pulp" ? rootSpecs.map((s) => buildPulpCanalGeometry(s, d.h)) : []),
    [k, rootSpecs, d.h]
  );

  useEffect(() => {
    return () => {
      pulpGeos.forEach((g) => g.dispose());
    };
  }, [pulpGeos]);

  switch (k) {
    case "decay":
      return (
        <group>
          {/* Matte chalky-white demineralized enamel margin + dark brown occlusal caries */}
          <mesh position={[0, d.h * 0.9, 0]} scale={[1.15, 0.25, 1.15]}>
            <sphereGeometry args={[d.w * 0.22, 20, 14]} />
            <meshStandardMaterial color="#D6D0C2" roughness={0.95} transparent opacity={0.78} />
          </mesh>
          <mesh position={[0.01, d.h * 0.89, 0.01]} scale={[1.0, 0.3, 0.95]}>
            <sphereGeometry args={[d.w * 0.14, 20, 14]} />
            <meshStandardMaterial color="#241309" roughness={0.92} />
          </mesh>
          {/* v19: clearly visible dark buccal lesion on the surface */}
          <mesh position={[d.w * 0.18, d.h * 0.58, d.d * 0.46]} scale={[1.0, 1.25, 0.42]}>
            <sphereGeometry args={[d.w * 0.21, 20, 16]} />
            <meshStandardMaterial color="#1E0E04" roughness={0.95} />
          </mesh>
          <mesh position={[d.w * 0.18, d.h * 0.58, d.d * 0.5]} scale={[0.62, 0.8, 0.3]}>
            <sphereGeometry args={[d.w * 0.21, 18, 14]} />
            <meshStandardMaterial color="#4A2708" roughness={0.92} />
          </mesh>
        </group>
      );

    case "pulp":
      return (
        <group>
          {/* Natural vascularized crimson pulp chamber & root canals (no neon glow) */}
          <mesh position={[0, d.h * 0.55, 0]} scale={[d.w * 0.2, d.h * 0.36, d.d * 0.15]}>
            <sphereGeometry args={[1, 20, 16]} />
            <meshStandardMaterial color="#9A3444" emissive="#4A121E" emissiveIntensity={0.22} roughness={0.5} transparent opacity={0.72} />
          </mesh>
          {pulpGeos.map((g, i) => (
            <mesh key={i} geometry={g}>
              <meshStandardMaterial color="#9A3444" emissive="#4A121E" emissiveIntensity={0.22} roughness={0.5} transparent opacity={0.72} />
            </mesh>
          ))}
        </group>
      );

    case "abscess": {
      const target = rootSpecs[0];
      const apexX = target.x + target.bendX;
      const apexZ = target.z + target.bendZ;
      return (
        <group>
          {/* Matte periapical purulent lesion at root apex + subtle mucosal swelling */}
          <mesh position={[apexX, -target.len - 0.04, apexZ]}>
            <sphereGeometry args={[0.26, 22, 18]} />
            <meshStandardMaterial color="#D9B75A" roughness={0.65} transparent opacity={0.92} />
          </mesh>
          <mesh position={[apexX, -target.len - 0.04, apexZ]}>
            <sphereGeometry args={[0.38, 22, 18]} />
            <meshStandardMaterial color="#A83834" transparent opacity={0.28} roughness={0.75} />
          </mesh>
          <mesh position={[0, -0.16, d.d * 0.54]} scale={[0.95, 0.78, 0.55]}>
            <sphereGeometry args={[0.18, 18, 14]} />
            <meshStandardMaterial color="#B83B38" roughness={0.42} />
          </mesh>
        </group>
      );
    }

    case "crack":
    case "trauma":
      return (
        <group>
          {/* Hairline enamel fracture lines */}
          <mesh position={[0.02, d.h * 0.62, d.d * 0.44]} rotation={[0.08, 0, 0.22]}>
            <boxGeometry args={[0.018, d.h * 0.52, 0.02]} />
            <meshStandardMaterial color="#2A190E" roughness={0.92} />
          </mesh>
          <mesh position={[-0.06, d.h * 0.36, d.d * 0.47]} rotation={[0.06, 0, -0.32]}>
            <boxGeometry args={[0.014, d.h * 0.3, 0.018]} />
            <meshStandardMaterial color="#2A190E" roughness={0.92} />
          </mesh>
          {k === "trauma" && (
            <mesh position={[d.w * 0.24, d.h * 0.9, d.d * 0.12]} scale={[0.95, 0.28, 0.7]}>
              <sphereGeometry args={[0.11, 12, 10]} />
              <meshStandardMaterial color="#CEB174" roughness={0.78} />
            </mesh>
          )}
        </group>
      );

    case "gum":
      return (
        <group rotation={[Math.PI / 2, 0, 0]}>
          {/* Inflamed deep coral-red marginal gingiva + matte calculus band */}
          <mesh position={[0, 0, 0.02]}>
            <torusGeometry args={[Math.max(d.w, d.d) * 0.49, 0.095, 16, 40]} />
            <meshPhysicalMaterial color="#A82C32" roughness={0.38} clearcoat={0.35} />
          </mesh>
          <mesh position={[0, 0, -0.13]}>
            <torusGeometry args={[Math.max(d.w, d.d) * 0.44, 0.058, 12, 36]} />
            <meshStandardMaterial color="#BFA76A" roughness={0.98} />
          </mesh>
          {/* Irregular matte calculus lumps + plaque film at the gumline */}
          {Array.from({ length: 14 }, (_, i) => {
            const a = (i / 14) * Math.PI * 2;
            const r = Math.max(d.w, d.d) * 0.47;
            return (
              <mesh key={i} position={[Math.cos(a) * r, Math.sin(a) * r, -0.1 - (i % 3) * 0.035]} scale={[1, 1, 0.7]}>
                <sphereGeometry args={[0.035 + (i % 4) * 0.012, 10, 8]} />
                <meshStandardMaterial color={i % 2 ? "#C9B078" : "#A98F52"} roughness={1} />
              </mesh>
            );
          })}
        </group>
      );

    case "impact":
      return (
        <mesh position={[0, d.h * 0.5, 0]} scale={[d.w * 0.76, d.h * 0.64, d.d * 0.76]}>
          <sphereGeometry args={[1, 24, 18]} />
          <meshPhysicalMaterial color="#D9828A" roughness={0.45} clearcoat={0.25} transparent opacity={0.42} />
        </mesh>
      );

    case "peri":
      return (
        <group>
          <mesh position={[0.04, d.h * 0.74, -d.d * 0.24]} scale={[d.w * 0.56, d.h * 0.42, d.d * 0.44]}>
            <sphereGeometry args={[1, 22, 16]} />
            <meshPhysicalMaterial color="#B53C45" roughness={0.4} clearcoat={0.3} transparent opacity={0.92} />
          </mesh>
        </group>
      );

    case "cyst": {
      const target = rootSpecs[0];
      return (
        <mesh position={[target.x + target.bendX, -target.len * 0.85, target.z + target.bendZ]}>
          <sphereGeometry args={[0.48, 26, 20]} />
          <meshPhysicalMaterial color="#88AFC9" roughness={0.35} clearcoat={0.4} transparent opacity={0.42} />
        </mesh>
      );
    }

    case "abras":
      return (
        <group>
          {/* Exposed warm amber dentin inside the carved cervical V-notch */}
          <mesh position={[0, d.h * 0.18, d.d * 0.38]} scale={[d.w * 0.38, 0.075, 0.1]}>
            <sphereGeometry args={[1, 18, 12]} />
            <meshStandardMaterial color="#B58434" roughness={0.75} />
          </mesh>
          <mesh position={[0, d.h * 0.18, d.d * 0.42]} scale={[d.w * 0.33, 0.032, 0.045]}>
            <sphereGeometry args={[1, 16, 10]} />
            <meshStandardMaterial color="#6B4616" roughness={0.9} />
          </mesh>
        </group>
      );

    default:
      return null;
  }
}

/* Simple flat exposed-dentin facet for worn crown */
function WearPatch({ d, k }: { d: ToothDim; k: number }) {
  const sx = k <= 2 ? d.w * 0.36 : d.w * 0.28;
  const sz = k <= 2 ? d.d * 0.14 : d.d * 0.28;
  return (
    <mesh position={[0, d.h * 0.78 + 0.008, 0]} scale={[sx, 0.018, sz]}>
      <sphereGeometry args={[1, 20, 12]} />
      <meshStandardMaterial color="#C89E4C" roughness={0.7} />
    </mesh>
  );
}

/* ---------- Individual Anatomical Tooth ---------- */
function AnatomicalTooth({
  f,
  sel,
  dimmed = false,
  issue,
  xrayEnamel = false,
  onPick,
  isolated = false,
}: {
  f: number;
  sel: boolean;
  dimmed?: boolean;
  issue: string | null;
  xrayEnamel?: boolean;
  onPick?: (f: number) => void;
  isolated?: boolean;
}) {
  const k = f % 10;
  const baseDim = TOOTH_DIM[k];
  // v16 Inspect: root-axis compressed to 0.62 (overlays/pulp follow).
  const d: ToothDim = isolated ? { ...baseDim, w: baseDim.w * 1.05, rl: baseDim.rl * 0.62 } : baseDim;
  const up = f < 30;
  const L = LAYOUT[f];
  const fx: Fx = sel && issue ? MOD[issue] ?? {} : {};

  const tex = useMemo(() => getDentalTextures(), []);
  const [hovered, setHovered] = useState(false);
  const variation = useMemo(() => toothVariation(f), [f]);
  const crownGeo = useMemo(
    () => getCrownGeometry(k, !!fx.worn, !!fx.abraded, isolated),
    [k, fx.worn, fx.abraded, isolated]
  );
  const rootGeos = useMemo(() => getRootGeometries(k, up, d.rl, isolated), [k, up, d.rl, isolated]);

  const effectiveOpacity = xrayEnamel
    ? Math.min(fx.opacity ?? 1, isolated ? 0.16 : 0.3)
    : dimmed
      ? 0.55
      : fx.opacity ?? 1;

  const isTranslucent = effectiveOpacity < 0.99;

  const enamelMap = fx.stain
    ? tex?.enamelStainMap
    : fx.dead
      ? tex?.enamelDeadMap
      : tex?.enamelMap;

  const hoverHandlers = onPick
    ? {
        onPointerOver: (e: any) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        },
        onPointerOut: () => {
          setHovered(false);
          document.body.style.cursor = "";
        },
      }
    : {};
  const enamelTint = new THREE.Color(
    fx.stain || fx.dead ? "#FFFFFF" : "#FFFFFF"
  ).multiplyScalar(k === 3 ? variation.shade * 0.95 : variation.shade);
  const archWidth = isolated ? 1 : widthScale(f);
  const archDepth = isolated ? 1 : depthScale(f);
  // Curve of Wilson / axial inclination: upper crowns tip buccally,
  // lower crowns tip lingually; anteriors procline labially. Posterior
  // crowns also tip slightly mesially.
  const side = f % 20 < 10 ? -1 : 1; // patient right quadrants 1/4
  const inclination = isolated
    ? 0
    : up
      ? k <= 3
        ? 0.09
        : 0.055
      : k <= 3
        ? -0.04
        : -0.075;
  const mesialTilt = isolated ? 0 : side * (k >= 6 ? 0.035 : k >= 4 ? 0.02 : 0.008);

  const toothBody = (
    <group
      rotation={[
        (fx.tiltX ?? 0) + inclination + (isolated ? 0 : variation.tiltX),
        (fx.rotY ?? 0) + (isolated ? 0 : variation.rotY),
        mesialTilt + (isolated ? 0 : variation.tiltZ),
      ]}
      position={[0, 0, fx.shiftZ ?? 0]}
      scale={isolated ? 1 : [variation.scale * variation.width * archWidth, variation.scale, variation.scale * archDepth]}
    >
      {/* Sculpted Anatomical Crown */}
      <mesh
        geometry={crownGeo}
        scale={isolated ? [1.05, 1, 1.04] : [1, 1, 1]}
        renderOrder={xrayEnamel ? 2 : 0}
        castShadow
        receiveShadow
        onClick={
          onPick
            ? (e) => {
                e.stopPropagation();
                onPick(f);
              }
            : undefined
        }
        {...hoverHandlers}
      >
        <meshPhysicalMaterial
          color={xrayEnamel ? "#F4F4F4" : enamelTint}
          vertexColors={!fx.stain && !fx.dead}
          map={enamelMap ?? null}
          bumpMap={tex?.enamelBump ?? null}
          bumpScale={isolated ? 0.006 : 0.012}
          roughnessMap={fx.stain ? null : tex?.enamelRough ?? null}
          roughness={fx.stain ? 0.42 : k === 3 ? 0.22 : 0.3 + (variation.shade - 0.965) * 1.2}
          metalness={0}
          ior={1.62}
          envMapIntensity={isolated ? 0.85 : k === 3 ? 0.95 : 0.65}
          specularIntensity={k === 3 ? 0.95 : 0.7}
          clearcoat={fx.stain ? 0.3 : k === 3 ? 0.55 : 0.42}
          clearcoatRoughness={0.28}
          clearcoatRoughnessMap={tex?.enamelRough ?? null}
          sheen={0}
          sheenColor="#FFF6E0"
          reflectivity={0.5}
          // Opaque enamel: transmission made the inspected tooth a glass
          // crown with the pulp ball showing through. Incisal translucency
          // is faked in the vertex colour / map gradient instead.
          transmission={0}
          thickness={0}
          attenuationColor="#F0DCB2"
          attenuationDistance={0.85}
          iridescence={0}
          iridescenceIOR={1.3}
          transparent={isTranslucent}
          opacity={effectiveOpacity}
          depthWrite={!isTranslucent || effectiveOpacity > 0.7}
          emissive={xrayEnamel ? "#9A9A9A" : sel && !isolated ? "#C98A1B" : hovered ? "#8A6A2F" : "#000000"}
          emissiveIntensity={xrayEnamel ? 0.38 : sel && !isolated ? 0.2 : hovered ? 0.1 : 0}
        />
      </mesh>

      {/* Worn exposed dentin strip */}
      {sel && issue === "wear" && <WearPatch d={d} k={k} />}

      {/* Sculpted Curved Dentin Roots — only where they should be visible:
          isolated inspect, X-ray, or deep-tissue conditions. In the normal
          jaw they stay hidden inside gum/bone (no tan tips poking out). */}
      {(isolated || xrayEnamel || (sel && !!issue && DEEP_ISSUES.has(issue))) &&
        rootGeos.map((rGeo, i) => (
        <mesh
          key={i}
          geometry={rGeo}
          scale={isolated ? [1, 0.62, 1] : [1, 1, 1]}
          renderOrder={1}
          castShadow={isolated}
          onClick={
            onPick
              ? (e) => {
                  e.stopPropagation();
                  onPick(f);
                }
              : undefined
          }
          {...hoverHandlers}
        >
          <meshPhysicalMaterial
            color="#FFFFFF"
            vertexColors
            map={tex?.dentinMap ?? null}
            roughness={0.6}
            clearcoat={0.15}
            clearcoatRoughness={0.5}
            envMapIntensity={0.7}
            transparent={xrayEnamel || issue === "missing"}
            opacity={xrayEnamel ? (isolated ? 0.5 : 0.92) : issue === "missing" ? 0.1 : 1}
          />
        </mesh>
        ))}

      {/* Clear selection highlight: brass outline shell + gumline ring */}
      {sel && !isolated && (
        <>
          <mesh geometry={crownGeo} scale={[1.045, 1.03, 1.045]} renderOrder={4}>
            <meshBasicMaterial color="#D99A26" transparent opacity={0.16} side={THREE.BackSide} depthWrite={false} />
          </mesh>
          <mesh position={[0, 0.1, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[archWidth, (d.d * archDepth) / (d.w * archWidth), 1]} renderOrder={5}>
            <torusGeometry args={[d.w * 0.56, 0.018, 10, 56]} />
            <meshStandardMaterial color="#C98F22" emissive="#9A6A10" emissiveIntensity={0.45} roughness={0.35} transparent opacity={0.9} />
          </mesh>
        </>
      )}

      {/* Healthy internal faint pulp preview when Inspect X-Ray is on with no active issue */}
      {isolated && xrayEnamel && issue !== "pulp" && (
        <InternalHealthyPulp k={k} up={up} d={d} />
      )}

      {/* Condition 3D Overlay */}
      {sel && issue && issue !== "wear" && (
        <FxMesh k={issue} d={d} toothType={k} up={up} />
      )}
    </group>
  );

  if (isolated) {
    // Fill ~70% of frame height (view height at reset distance 13.8,
    // fov 38, is ~9.5 units). Textbook Inspect orientation for every
    // tooth: crown UP, root DOWN (upper teeth flipped from jaw pose).
    const totalH = d.h + d.rl * 0.62; // d.rl already 0.62-compressed when isolated
    const isoScale = 6.6 / totalH;
    const centreY = (d.h - d.rl * 0.62) / 2; // midpoint crown tip..apex
    return (
      <group scale={isoScale} position={[0, -centreY * isoScale, 0]}>
        {toothBody}
      </group>
    );
  }

  return (
    <group
      position={[L.x, gumY(f), L.z]}
      rotation={[0, L.ry, 0]}
    >
      <group rotation={[0, 0, up ? Math.PI : 0]}>{toothBody}</group>
    </group>
  );
}

function InternalHealthyPulp({ k, up, d, faint = false, clipPlane = null }: { k: number; up: boolean; d: ToothDim; faint?: boolean; clipPlane?: THREE.Plane | null }) {
  const rootSpecs = useMemo(() => getRootSpecs(k, up, d.rl), [k, up, d.rl]);
  const canals = useMemo(
    () => rootSpecs.map((s) => buildPulpCanalGeometry(s, d.h, faint ? 0.7 : 1.25)),
    [rootSpecs, d.h, faint]
  );
  useEffect(() => () => canals.forEach((g) => g.dispose()), [canals]);
  const mat = (
    <meshPhysicalMaterial color="#26313F" emissive="#0E1620" emissiveIntensity={faint ? 0.05 : 0.12} roughness={0.6} transparent opacity={faint ? 0.5 : 0.88} clearcoat={0.2} clearcoatRoughness={0.5} clippingPlanes={clipPlane ? [clipPlane] : null} clipShadows />
  );
  // v14: single smooth tapered teardrop pulp (chamber merging into
  // canals via buildPulpCanalGeometry profile) — no ball, no horns.
  return (
    <group>
      {!faint && (
        <mesh position={[0, d.h * 0.45, 0]} scale={[d.w * 0.21, d.h * 0.32, d.d * 0.16]} renderOrder={4}>
          <sphereGeometry args={[1, 20, 16]} />
          {mat}
        </mesh>
      )}
      {canals.map((g, i) => (
        <mesh key={i} geometry={g} renderOrder={4}>
          {mat}
        </mesh>
      ))}
    </group>
  );
}

/* ---------- Sculpted Scalloped Gingiva (Gums) ---------- */
function SculptedGum({
  order,
  up,
  xray,
  onPick,
}: {
  order: number[];
  up: boolean;
  xray: boolean;
  onPick: (f: number) => void;
}) {
  const tex = useMemo(() => getDentalTextures(), []);

  const { geo, palateGeo } = useMemo(() => {
    const stations = order.map((f) => ({
      x: LAYOUT[f].x,
      z: LAYOUT[f].z,
      depth: effD(f),
      neckY: gumY(f),
    }));
    return {
      geo: buildSculptedGumGeometry(stations, up),
      palateGeo: buildPalateGeometry(stations, up),
    };
  }, [order, up]);

  useEffect(() => () => {
    geo.dispose();
    palateGeo.dispose();
  }, [geo, palateGeo]);

  return (
    <group>
      {/* Palatal vault / mandibular floor */}
      <mesh geometry={palateGeo} receiveShadow renderOrder={xray ? 3 : 0}>
        <meshPhysicalMaterial
          color="#F6E3E0"
          map={tex?.gumMap ?? null}
          bumpMap={tex?.gumBump ?? null}
          bumpScale={0.035}
          roughness={0.72}
          clearcoat={0.08}
          clearcoatRoughness={0.6}
          side={THREE.DoubleSide}
          transparent={xray}
          opacity={xray ? 0.05 : 1}
          depthWrite={!xray}
        />
      </mesh>
      {/* Posterior ends: gum tube tapers closed in geometry (no blob caps) */}
      <mesh
        geometry={geo}
        receiveShadow
        castShadow
        renderOrder={xray ? 3 : 0}
        onClick={(e) => {
          e.stopPropagation();
          let best = order[0];
          let bd = Infinity;
          order.forEach((f) => {
            const dx = LAYOUT[f].x - e.point.x;
            const dz = LAYOUT[f].z - e.point.z;
            const dd = dx * dx + dz * dz;
            if (dd < bd) {
              bd = dd;
              best = f;
            }
          });
          onPick(best);
        }}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <meshPhysicalMaterial
          color="#F6E3E0"
          map={tex?.gumMap ?? null}
          bumpMap={tex?.gumBump ?? null}
          bumpScale={0.045}
          roughness={0.7}
          clearcoat={0.1}
          clearcoatRoughness={0.65}
          sheen={0.05}
          sheenColor="#F6B8BE"
          envMapIntensity={0.45}
          side={THREE.DoubleSide}
          transparent={xray}
          opacity={xray ? 0.08 : 1}
          depthWrite={!xray}
        />
      </mesh>
    </group>
  );
}

/* ---------- Optional Custom GLB Model Support ---------- */
// The jaw model ships as base64 text (public/models/jaw.glb.b64) so it can
// live in the repo as a plain-text file; decode it back to the exact GLB
// bytes in the browser and hand them to GLTFLoader.parse. A direct .glb
// URL (NEXT_PUBLIC_JAW_MODEL override) is parsed as-is.
type JawSceneEntry = {
  promise: Promise<THREE.Group>;
  scene?: THREE.Group;
  error?: unknown;
};
const jawSceneCache = new Map<string, JawSceneEntry>();

function decodeBase64(text: string): ArrayBuffer {
  const b64 = text.replace(/\s+/g, "");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function loadJawScene(url: string): Promise<THREE.Group> {
  let entry = jawSceneCache.get(url);
  if (entry) return entry.promise;
  entry = {
    promise: (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`jaw model fetch failed: ${res.status}`);
      const buf = url.endsWith(".b64")
        ? decodeBase64(await res.text())
        : await res.arrayBuffer();
      const gltf = await new Promise<any>((resolve, reject) =>
        new GLTFLoader().parse(buf, "", resolve, reject)
      );
      return gltf.scene as THREE.Group;
    })(),
  };
  jawSceneCache.set(url, entry);
  entry.promise.then(
    (scene) => {
      entry!.scene = scene;
    },
    (error) => {
      entry!.error = error;
    }
  );
  return entry.promise;
}

/** Suspense hook: throws the load promise until the scene is parsed. */
function useJawScene(url: string): THREE.Group {
  const entry = jawSceneCache.get(url);
  if (entry?.scene) return entry.scene;
  if (entry?.error) throw entry.error;
  throw loadJawScene(url);
}

const fdiOf = (o: THREE.Object3D | null): number | null => {
  for (; o; o = o.parent) {
    const m = o.name.match(/(?:^|[^0-9])([1-4][1-8])(?:[^0-9]|$)/);
    if (m) return +m[1];
  }
  return null;
};

/* v15 enamel shading: absolute vertex-colour gradient (warm neck ->
   bright, slightly blue-translucent incisal/occlusal edge; warmer
   dentin root) with subtle per-tooth variation. Canine tips get a
   brighter, glossier highlight so the point reads by shading alone. */
function paintEnamelGradient(geo: THREE.BufferGeometry, f: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const up = f < 30;
  const k = f % 10;
  const rnd = (seed: number) => {
    const x = Math.sin(f * 127.1 + seed * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const shade = 0.90 + rnd(5) * 0.09;
  const warm = (rnd(7) - 0.5) * 0.045 + (k === 3 ? 0.024 : 0); // canines a touch deeper
  const colors = new Float32Array(pos.count * 3);
  const cRoot = new THREE.Color(0.80, 0.66, 0.46);
  const cNeck = new THREE.Color(0.91, 0.80, 0.59);
  const cMid = new THREE.Color(0.96, 0.90, 0.77);
  const cEdge = new THREE.Color(0.93, 0.95, 0.90); // translucent ivory edge, not veneer blue-white
  const tmp = new THREE.Color();
  const span = Math.max(bb.max.y - bb.min.y, 1e-6);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - bb.min.y) / span; // 0 bottom .. 1 top
    const crown = up ? 1 - t : t; // 0 apex .. 1 crown tip
    if (crown < 0.42) tmp.copy(cRoot).lerp(cNeck, Math.max(0, crown / 0.42));
    else if (crown < 0.72) tmp.copy(cNeck).lerp(cMid, (crown - 0.42) / 0.3);
    else tmp.copy(cMid).lerp(cEdge, (crown - 0.72) / 0.28);
    // canine point emphasis: brighten the cusp tip band
    if (k === 3 && crown > 0.86) tmp.lerp(new THREE.Color(0.97, 0.94, 0.86), (crown - 0.86) / 0.14 * 0.45);
    // faint vertical enamel mottling, deterministic per tooth
    // v19 enamel texture variation: vertical striations + mottling +
    // darker molar central fissures on the occlusal table
    let m = 1 + 0.04 * Math.sin(pos.getX(i) * 2.3 + f) * Math.sin(pos.getY(i) * 3.1)
      + 0.02 * Math.sin(pos.getZ(i) * 4.1 + f * 2)
      + 0.018 * Math.sin(pos.getX(i) * 9.0 + f * 3) * Math.sin(pos.getY(i) * 1.4);
    if (k >= 6 && crown > 0.8) {
      const nx = (pos.getX(i) - (bb.min.x + bb.max.x) / 2) / Math.max(bb.max.x - bb.min.x, 1e-6);
      const nz = (pos.getZ(i) - (bb.min.z + bb.max.z) / 2) / Math.max(bb.max.z - bb.min.z, 1e-6);
      const fiss = Math.exp(-((nx / 0.09) ** 2)) + Math.exp(-((nz / 0.09) ** 2));
      m *= 1 - 0.16 * Math.min(fiss, 1.3) * ((crown - 0.8) / 0.2);
    }
    colors[i * 3] = Math.min(1, tmp.r * shade * m + warm);
    colors[i * 3 + 1] = Math.min(1, tmp.g * shade * m);
    colors[i * 3 + 2] = Math.min(1, tmp.b * shade * m - warm * 0.6);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

function ModelJaw({
  url,
  sel,
  issue,
  xray = false,
  archView = "full",
  jawOpenDeg = 0,
  positionsRef,
  onPick,
}: {
  url: string;
  sel: number | null;
  issue: string | null;
  xray?: boolean;
  archView?: "full" | "upper" | "lower";
  jawOpenDeg?: number;
  positionsRef?: React.MutableRefObject<Record<number, THREE.Vector3>>;
  onPick: (f: number) => void;
}) {
  const scene = useJawScene(url);
  const { wrap, teeth, gums, arches, clip } = useMemo(() => {
    const c = scene.clone(true);
    const teeth: Record<number, { meshes: any[]; box: THREE.Box3; centre: THREE.Vector3 }> = {};
    const gums: any[] = [];
    const arches: Record<string, THREE.Object3D | null> = { upper: null, lower: null };
    c.traverse((o: any) => {
      if (o.name === "upperArch") arches.upper = o;
      if (o.name === "lowerArch") arches.lower = o;
      if (o.isMesh) {
        o.material = o.material.clone();
        o.castShadow = true;
        o.receiveShadow = true;
        const f = fdiOf(o);
        if (f) {
          o.geometry = o.geometry.clone();
          paintEnamelGradient(o.geometry, f);
          const k = f % 10;
          o.material.vertexColors = true;
          o.material.roughness = k === 3 ? 0.3 : 0.36 + ((f * 37) % 10) * 0.014;
          if ("clearcoat" in o.material) o.material.clearcoat = k === 3 ? 0.35 : 0.24;
          if ("envMapIntensity" in o.material) o.material.envMapIntensity = k === 3 ? 0.75 : 0.55;
          o.material.clipShadows = true;
        } else if (/^gum/i.test(o.name)) {
          o.material.vertexColors = true; // v17 stippled coral gingiva
          o.material.roughness = 0.48;
          if ("clearcoat" in o.material) o.material.clearcoat = 0.18;
          o.material.clipShadows = true;
        }
        if (f) (teeth[f] ??= { meshes: [], box: new THREE.Box3(), centre: new THREE.Vector3() }).meshes.push(o);
        else if (/^gum/i.test(o.name)) gums.push(o);
      }
    });
    // Model units are millimetres with y=0 at the bite plane. Scale the
    // arch width to ~7.2 scene units and centre x/z on the origin.
    const box = new THREE.Box3().setFromObject(c);
    const size = box.getSize(new THREE.Vector3());
    const ctr = box.getCenter(new THREE.Vector3());
    const wrap = new THREE.Group();
    const inner = new THREE.Group();
    inner.position.set(-ctr.x, 0, -ctr.z);
    inner.add(c);
    wrap.add(inner);
    wrap.scale.setScalar(7.2 / Math.max(size.x, 1e-6));
    wrap.updateMatrixWorld(true);
    Object.entries(teeth).forEach(([f, t]) => {
      t.meshes.forEach((m) => t.box.expandByObject(m));
      t.box.getCenter(t.centre);
      if (positionsRef) positionsRef.current[+f] = t.centre.clone();
    });
    const clip = {
      s: wrap.scale.x,
      ctrX: ctr.x,
      ctrZ: ctr.z,
      pivot: arches.lower ? (arches.lower as any).position.clone() : new THREE.Vector3(0, 6, -53.4),
    };
    return { wrap, teeth, gums, arches, clip };
  }, [scene, positionsRef]);

  // Arch isolation + jaw-open hinge (lowerArch node sits on the TMJ pivot).
  useEffect(() => {
    if (arches.upper) arches.upper.visible = archView !== "lower";
    if (arches.lower) {
      arches.lower.visible = archView !== "upper";
      arches.lower.rotation.x = (Math.max(0, jawOpenDeg - 3) * Math.PI) / 180; // v18: 3deg slider = closed bite
    }
  }, [arches, archView, jawOpenDeg]);

  // v15: clipping ALWAYS on in jaw view — roots/flange never leave the
  // gum band, including jaw-open and X-Ray (no fangs/icicles). The
  // lower plane rotates with the lower arch about the TMJ pivot so
  // opening the jaw never clips the lower crowns.
  const clipPlanes = useMemo(() => {
    const upPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 17 * clip.s);
    const rad = (Math.max(0, jawOpenDeg - 3) * Math.PI) / 180;
    const pivotWorld = new THREE.Vector3(
      (clip.pivot.x - clip.ctrX) * clip.s,
      clip.pivot.y * clip.s,
      (clip.pivot.z - clip.ctrZ) * clip.s
    );
    const q0 = new THREE.Vector3(0, -14 * clip.s, 0); // point on lower plane
    const q = q0.clone().sub(pivotWorld).applyAxisAngle(new THREE.Vector3(1, 0, 0), rad).add(pivotWorld);
    const n = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), rad);
    const loPlane = new THREE.Plane(n, -n.dot(q));
    return { upPlane, loPlane };
  }, [clip, jawOpenDeg]);

  useEffect(() => {
    Object.entries(teeth).forEach(([f, t]) =>
      t.meshes.forEach((m) => { m.material.clippingPlanes = [+f < 30 ? clipPlanes.upPlane : clipPlanes.loPlane]; })
    );
    gums.forEach((m) => { m.material.clippingPlanes = [/Upper/.test(m.name) ? clipPlanes.upPlane : clipPlanes.loPlane]; });
  }, [teeth, gums, clipPlanes]);

  useEffect(() => {
    Object.entries(teeth).forEach(([f, t]) =>
      t.meshes.forEach((m) => {
        const s = +f === sel;
        const fx = s && issue ? MOD[issue] ?? {} : {};
        m.material.emissive?.set(xray ? "#9A9A9A" : s ? "#B68D40" : "#000000");
        if (m.material.emissiveIntensity !== undefined)
          m.material.emissiveIntensity = xray ? (s ? 0.5 : 0.34) : s ? 0.55 : 0;
        if (m.material.color) {
          if (xray) m.material.color.set(s ? "#FFFFFF" : "#F4F4F4");
          else if (s && issue === "disc") m.material.color.set("#D8C49A");
          else if (s && issue === "trauma") m.material.color.set("#B9AFA4");
          else if (s) m.material.color.set("#F3D9A4");
          else m.material.color.set("#F6ECD8");
        }
        const op = xray ? Math.min(fx.opacity ?? 1, s ? 0.92 : 0.8) : fx.opacity ?? 1;
        m.material.transparent = op < 1;
        m.material.opacity = op;
        m.material.depthWrite = op >= 0.99;
        m.material.needsUpdate = true;
      })
    );
    gums.forEach((m) => {
      m.material.transparent = xray;
      m.material.opacity = xray ? 0.07 : 1;
      m.material.color?.set(xray ? "#6E6E6E" : "#FFFFFF");
      m.material.depthWrite = !xray;
      m.renderOrder = xray ? 3 : 0;
      m.material.needsUpdate = true;
    });
  }, [sel, issue, teeth, gums, xray]);

  const pivotWorld = new THREE.Vector3(
    (clip.pivot.x - clip.ctrX) * clip.s,
    clip.pivot.y * clip.s,
    (clip.pivot.z - clip.ctrZ) * clip.s
  );
  const jawRad = (Math.max(0, jawOpenDeg - 3) * Math.PI) / 180;
  const followArch = (node: React.ReactNode, up: boolean, key?: string) =>
    up ? (
      <React.Fragment key={key}>{node}</React.Fragment>
    ) : (
      <group key={key} position={pivotWorld} rotation={[jawRad, 0, 0]}>
        <group position={pivotWorld.clone().negate()}>{node}</group>
      </group>
    );
  const selInArch = sel !== null && (archView === "full" || (archView === "upper") === sel < 30);
  const t = sel && selInArch ? teeth[sel] : null;
  let ov = null;
  if (t && sel) {
    const s = t.box.getSize(new THREE.Vector3());
    const c = t.centre;
    const up = sel < 30;
    const d: ToothDim = { w: s.x * 0.85, d: s.z * 0.85, h: s.y * 0.42, rl: s.y * 0.92 };
    // FxMesh/pulp are built crown-up from the neck; flip for upper teeth.
    const neckY = c.y + (up ? s.y * 0.08 : -s.y * 0.08);
    ov = (
      <group position={[c.x, neckY, c.z]} rotation={[0, 0, up ? Math.PI : 0]}>
        {issue && issue !== "wear" && (
          <FxMesh k={issue} d={d} toothType={sel % 10} up={up} />
        )}
        {xray && issue !== "pulp" && (
          <InternalHealthyPulp k={sel % 10} up={up} d={d} clipPlane={up ? clipPlanes.upPlane : clipPlanes.loPlane} />
        )}
        {/* selection ring around the crown */}
        <mesh position={[0, d.h * 0.45, 0]} rotation={[Math.PI / 2, 0, 0]} renderOrder={5}>
          <torusGeometry args={[Math.max(s.x, s.z) * 0.52, 0.03, 10, 48]} />
          <meshStandardMaterial color="#C98F22" emissive="#9A6A10" emissiveIntensity={0.5} roughness={0.35} transparent opacity={0.92} depthTest={false} />
        </mesh>
      </group>
    );
  }
  // v15 X-Ray: pulp visible in every tooth (faint), selected tooth
  // gets the stronger overlay below. All clipped to the gum band.
  const xrayPulps = xray
    ? Object.entries(teeth)
        .filter(([f]) => +f !== sel && (archView === "full" || (archView === "upper") === +f < 30))
        .map(([f, t]) => {
          const s = t.box.getSize(new THREE.Vector3());
          const up = +f < 30;
          const d: ToothDim = { w: s.x * 0.85, d: s.z * 0.85, h: s.y * 0.42, rl: s.y * 0.92 };
          const neckY = t.centre.y + (up ? s.y * 0.08 : -s.y * 0.08);
          return followArch(
            <group position={[t.centre.x, neckY, t.centre.z]} rotation={[0, 0, up ? Math.PI : 0]}>
              <InternalHealthyPulp k={+f % 10} up={up} d={d} faint clipPlane={up ? clipPlanes.upPlane : clipPlanes.loPlane} />
            </group>,
            up,
            f
          );
        })
    : null;
  return (
    <>
      {xrayPulps}
      <primitive
        object={wrap}
        onClick={(e: any) => {
          e.stopPropagation();
          let f = fdiOf(e.object);
          if (!f) {
            // Gum click: pick the nearest tooth centre.
            let bd = Infinity;
            Object.entries(teeth).forEach(([k, tt]) => {
              const dd = tt.centre.distanceToSquared(e.point);
              if (dd < bd) { bd = dd; f = +k; }
            });
          }
          if (f) onPick(f);
        }}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      />
      {ov && sel ? followArch(ov, sel < 30) : ov}
    </>
  );
}

/* Inspect view using the real anatomical tooth mesh from the jaw model. */
function ModelTooth({
  url,
  f,
  issue,
  xray,
}: {
  url: string;
  f: number;
  issue: string | null;
  xray: boolean;
}) {
  const scene = useJawScene(url);
  const up = f < 30;
  const { mesh, size, quat, neckYRaw } = useMemo(() => {
    let found: any = null;
    scene.traverse((o: any) => {
      if (o.isMesh && fdiOf(o) === f) found = o;
    });
    if (!found) return { mesh: null, size: new THREE.Vector3(1, 2, 1), quat: new THREE.Quaternion(), neckYRaw: 0 };
    const geo = found.geometry.clone();
    paintEnamelGradient(geo, f);
    geo.computeBoundingBox();
    let bb = geo.boundingBox!;
    const rawSize = bb.getSize(new THREE.Vector3());
    const ctr = bb.getCenter(new THREE.Vector3());
    geo.translate(-ctr.x, -ctr.y, -ctr.z);
    // v16 Inspect presentation reshape (jaw model untouched): root-axis
    // compressed to 0.62 about the neck (no carrot/needle root), crown
    // widened slightly, incisal edge flattened mildly (anteriors).
    const k = f % 10;
    const crownDir = up ? -1 : 1; // toward crown tip along +a
    const L = rawSize.y;
    const aTip = L / 2;
    const aNeck = aTip - L * 0.44;
    const posA = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posA.count; i++) {
      let x = posA.getX(i);
      let y = posA.getY(i);
      let z = posA.getZ(i);
      let a = crownDir * y;
      if (a < aNeck) {
        a = aNeck + (a - aNeck) * 0.62; // root compress
      } else {
        const t = Math.min(1, (a - aNeck) / Math.max(aTip - aNeck, 1e-6));
        const widen = 1 + (k <= 3 ? 0.14 : 0.06) * t * t; // v18 flat blade crown (anteriors)
        x *= widen;
        z *= 1 + (k <= 3 ? -0.1 : 0.04) * t * t; // blade-thin front-to-back
        const flatBand = L * (k <= 3 ? 0.1 : 0.06);
        if (a > aTip - flatBand) {
          const flat = k <= 3 ? 0.72 : k <= 5 ? 0.3 : 0.1; // v18 crisp flat incisal edge
          a -= (a - (aTip - flatBand)) * flat; // mild incisal flatten
        }
      }
      posA.setXYZ(i, x, crownDir * a, z);
    }
    posA.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    bb = geo.boundingBox!;
    const size = bb.getSize(new THREE.Vector3());
    const ctr2 = bb.getCenter(new THREE.Vector3());
    geo.translate(-ctr2.x, -ctr2.y, -ctr2.z);
    // neck offset from new centre, in jaw-pose y
    const neckYRaw = crownDir * aNeck - ctr2.y;
    const mat = found.material.clone();
    mat.vertexColors = true;
    mat.roughness = f % 10 === 3 ? 0.3 : 0.37;
    if ("clearcoat" in mat) mat.clearcoat = 0.26;
    if ("envMapIntensity" in mat) mat.envMapIntensity = 0.6;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Orient by the tooth's own long axis (crown-tip centroid -> apex
    // centroid) so anterior teeth present a flat incisal edge to the
    // camera instead of a tilted fang/garlic-cone silhouette.
    const pos = geo.attributes.position;
    const tipC = new THREE.Vector3(); const apexC = new THREE.Vector3();
    let tipN = 0; let apexN = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (up ? y < -size.y * 0.38 : y > size.y * 0.38) {
        tipC.x += pos.getX(i); tipC.y += y; tipC.z += pos.getZ(i); tipN++;
      } else if (up ? y > size.y * 0.38 : y < -size.y * 0.38) {
        apexC.x += pos.getX(i); apexC.y += y; apexC.z += pos.getZ(i); apexN++;
      }
    }
    const axis = apexC.multiplyScalar(1 / Math.max(apexN, 1))
      .sub(tipC.multiplyScalar(1 / Math.max(tipN, 1))).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      axis, new THREE.Vector3(0, up ? 1 : -1, 0));
    return { mesh, size, quat, neckYRaw };
  }, [scene, f]);

  useEffect(() => {
    if (!mesh) return;
    const m: any = mesh.material;
    const fx: Fx = issue ? MOD[issue] ?? {} : {};
    const op = xray ? Math.min(fx.opacity ?? 1, 0.42) : fx.opacity ?? 1;
    m.transparent = op < 1;
    m.opacity = op;
    m.depthWrite = op >= 0.99;
    if (m.color) {
      if (issue === "disc") m.color.set("#D8C49A");
      else if (issue === "trauma") m.color.set("#B9AFA4");
      else if (xray) m.color.set("#F4F4F4");
      else m.color.set("#F6ECD8");
    }
    m.emissive?.set(xray ? "#9A9A9A" : "#000000");
    if (m.emissiveIntensity !== undefined) m.emissiveIntensity = xray ? 0.42 : 0;
    m.needsUpdate = true;
  }, [mesh, issue, xray]);

  if (!mesh) return null;
  const scale = 6.4 / Math.max(size.y, 1e-6);
  const aspect = 1; // v14 uniform scale, true proportions
  const crownLen = size.y * scale * 0.52;
  const rootLen = size.y * scale * 0.44; // already 0.62-compressed
  const d: ToothDim = {
    w: size.x * scale * aspect * 0.85,
    d: size.z * scale * 0.85,
    h: crownLen,
    rl: (rootLen / 0.62) * 0.92, // canal ends just before apex
  };
  const neckY = neckYRaw * scale;
  return (
    // Textbook Inspect orientation: crown UP, root DOWN for all teeth.
    // The mesh + overlays are aligned crown-down for upper teeth (jaw
    // pose), so flip the whole assembly about Z (keeps the buccal face
    // toward the camera; pulp/condition overlays flip with the mesh).
    <group rotation={[0, 0, up ? Math.PI : 0]}>
      <group quaternion={quat}>
        <primitive object={mesh} scale={[scale * aspect, scale, scale]} />
        <group position={[0, neckY, 0]} rotation={[0, 0, up ? Math.PI : 0]}>
          {issue && issue !== "wear" && (
            <FxMesh k={issue} d={d} toothType={f % 10} up={up} />
          )}
          {issue === "wear" && <WearPatch d={d} k={f % 10} />}
          {xray && issue !== "pulp" && (
            <InternalHealthyPulp k={f % 10} up={up} d={d} />
          )}
        </group>
      </group>
    </group>
  );
}

function LoadingMesh() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 1.6;
  });
  return (
    <group>
      <mesh ref={ref}>
        <torusGeometry args={[1.1, 0.16, 14, 40]} />
        <meshStandardMaterial color="#B68D40" roughness={0.35} />
      </mesh>
      <Html center position={[0, -1.8, 0]} zIndexRange={[20, 0]}>
        <span className="whitespace-nowrap rounded-full bg-white/90 px-3 py-1 text-[11px] font-medium text-ink shadow-sm border border-line">
          Loading 3D model…
        </span>
      </Html>
    </group>
  );
}

/* ---------- Smooth Camera Rig ---------- */
type CameraGoal = { pos: THREE.Vector3; target: THREE.Vector3 } | null;

function CameraRig({
  controlsRef,
  goal,
  onGoalReached,
}: {
  controlsRef: React.MutableRefObject<any>;
  goal: CameraGoal;
  onGoalReached: () => void;
}) {
  const { camera } = useThree();

  useFrame((_, delta) => {
    if (!goal || !controlsRef.current) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      camera.position.copy(goal.pos);
      controlsRef.current.target.copy(goal.target);
      controlsRef.current.update();
      onGoalReached();
      return;
    }
    const alpha = 1 - Math.exp(-5.5 * Math.min(delta, 0.05));
    camera.position.lerp(goal.pos, alpha);
    controlsRef.current.target.lerp(goal.target, alpha);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(goal.pos) < 0.05 &&
      controlsRef.current.target.distanceTo(goal.target) < 0.05
    ) {
      camera.position.copy(goal.pos);
      controlsRef.current.target.copy(goal.target);
      controlsRef.current.update();
      onGoalReached();
    }
  });

  return null;
}

/* ---------- Main 3D Scene ---------- */
function Scene({
  mode,
  inspectStyle,
  showSocket,
  showLabels,
  jawOpenDeg,
  sel,
  issue,
  xray,
  onPick,
  model,
  controlsRef,
  cameraGoal,
  clearGoal,
  archView = "full",
  autoRotate = false,
  explode = 0,
  positionsRef,
}: {
  mode: "jaw" | "inspect";
  inspectStyle: "cutaway" | "whole" | "xray";
  showSocket: boolean;
  showLabels: boolean;
  jawOpenDeg: number;
  sel: number | null;
  issue: string | null;
  xray: boolean;
  onPick: (f: number) => void;
  model: string | null;
  controlsRef: React.MutableRefObject<any>;
  cameraGoal: CameraGoal;
  clearGoal: () => void;
  archView?: "full" | "upper" | "lower";
  autoRotate?: boolean;
  explode?: number;
  positionsRef?: React.MutableRefObject<Record<number, THREE.Vector3>>;
}) {
  const effectiveXray = xray || (!!issue && DEEP_ISSUES.has(issue));
  const jawRad = (Math.max(0, jawOpenDeg - 3) * Math.PI) / 180;

  return (
    <>
      {/* Realistic studio dental softbox lighting (procedural, works offline) */}
      <Environment resolution={mode === "inspect" ? 512 : 256} frames={1}>
        <Lightformer
          form="rect"
          intensity={2.4}
          position={[0, 7, 6]}
          scale={[14, 6, 1]}
          color="#FFFFFF"
        />
        <Lightformer
          form="rect"
          intensity={1.5}
          position={[-8, 2, 5]}
          rotation={[0, Math.PI / 3, 0]}
          scale={[8, 6, 1]}
          color="#F5F8FF"
        />
        <Lightformer
          form="rect"
          intensity={1.3}
          position={[8, 2, 4]}
          rotation={[0, -Math.PI / 3, 0]}
          scale={[8, 6, 1]}
          color="#FFF7EB"
        />
        <Lightformer
          form="ring"
          intensity={0.9}
          position={[0, -5, 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={12}
          color="#FFF3E4"
        />
      </Environment>

      <ambientLight intensity={0.45} />
      <hemisphereLight args={["#FFFFFF", "#D9CFC2", 0.4]} />
      <directionalLight
        position={[5, 9, 10]}
        intensity={1.55}
        castShadow
        shadow-mapSize={mode === "inspect" ? [2048, 2048] : [1024, 1024]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.02}
        shadow-radius={4}
      />
      <directionalLight position={[-7, 2, -6]} intensity={0.55} color="#EEF3FF" />
      {mode === "inspect" && (
        <>
          {/* Studio key/fill/rim for the hero inspected tooth */}
          <spotLight position={[4, 6, 8]} angle={0.5} penumbra={1} intensity={55} color="#FFFFFF" />
          <pointLight position={[-6, 1, 5]} intensity={14} color="#EAF2FF" />
          <pointLight position={[0, 3, -7]} intensity={20} color="#FFE9D2" />
        </>
      )}

      <group position={[0, 0, 0]}>
        {mode === "inspect" && sel ? (
          inspectStyle === "cutaway" ? (
            <AnatomyCutaway
              fdi={sel}
              issue={issue}
              showSocket={showSocket}
              showLabels={showLabels}
              explode={explode}
            />
          ) : model && sel % 10 < 6 ? (
            <Suspense fallback={<LoadingMesh />}>
              <ModelTooth
                url={model}
                f={sel}
                issue={issue}
                xray={inspectStyle === "xray"}
              />
            </Suspense>
          ) : (
            <AnatomicalTooth
              f={sel}
              sel
              issue={issue}
              xrayEnamel={inspectStyle === "xray"}
              isolated
            />
          )
        ) : model ? (
          <Suspense fallback={<LoadingMesh />}>
            <ModelJaw
              url={model}
              sel={sel}
              issue={issue}
              xray={effectiveXray}
              archView={archView}
              jawOpenDeg={jawOpenDeg}
              positionsRef={positionsRef}
              onPick={onPick}
            />
          </Suspense>
        ) : (
          <>
            {/* Upper Maxillary Arch */}
            {archView !== "lower" && (
              <>
            <SculptedGum order={UPPER_ORDER} up xray={effectiveXray} onPick={onPick} />
            {UPPER_ORDER.map((f) => (
              <AnatomicalTooth
                key={f}
                f={f}
                sel={sel === f}
                dimmed={sel !== null && sel !== f && !!issue && DEEP_ISSUES.has(issue)}
                issue={issue}
                xrayEnamel={effectiveXray}
                onPick={onPick}
              />
            ))}
              </>
            )}
            {/* Lower Mandibular Arch hinged at TMJ pivot [0, 0.8, -5.8] */}
            {archView !== "upper" && (
            <group position={[0, 0.8, -5.8]} rotation={[jawRad, 0, 0]}>
              <group position={[0, -0.8, 5.8]}>
                <SculptedGum order={LOWER_ORDER} up={false} xray={effectiveXray} onPick={onPick} />
                {LOWER_ORDER.map((f) => (
                  <AnatomicalTooth
                    key={f}
                    f={f}
                    sel={sel === f}
                    dimmed={sel !== null && sel !== f && !!issue && DEEP_ISSUES.has(issue)}
                    issue={issue}
                    xrayEnamel={effectiveXray}
                    onPick={onPick}
                  />
                ))}
              </group>
            </group>
            )}
          </>
        )}
      </group>

      <ContactShadows
        position={[0, mode === "inspect" ? -3.1 : -3.25, 0]}
        opacity={xray || (mode === "inspect" && inspectStyle === "xray") ? 0 : 0.4}
        scale={17}
        blur={3.0}
        far={8}
        color="#6E5A58"
      />

      <CameraRig
        controlsRef={controlsRef}
        goal={cameraGoal}
        onGoalReached={clearGoal}
      />

      <OrbitControls
        ref={controlsRef}
        enablePan
        screenSpacePanning
        panSpeed={0.8}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.85}
        zoomSpeed={0.9}
        autoRotate={autoRotate && !cameraGoal}
        autoRotateSpeed={1.4}
        minDistance={mode === "inspect" ? 7.5 : 5}
        maxDistance={24}
        onStart={clearGoal}
      />
    </>
  );
}

/* ---------- Mini Interactive 32-Tooth Jaw Arch Map (SVG) ---------- */
function ArchMap({
  sel,
  onPick,
}: {
  sel: number | null;
  onPick: (f: number) => void;
}) {
  const renderRow = (order: number[], yBase: number, up: boolean) =>
    order.map((f, idx) => {
      const t = (idx / (order.length - 1)) * 2 - 1; // -1..1
      const x = 140 + t * 112;
      const curveY = (1 - t * t) * (up ? -22 : 22);
      const y = yBase + curveY;
      const k = f % 10;
      const r = k >= 6 ? 8.5 : k >= 4 ? 7 : 6.2;
      const active = sel === f;
      return (
        <g
          key={f}
          onClick={() => onPick(f)}
          className="cursor-pointer"
          role="button"
          tabIndex={0}
          aria-label={`Select tooth ${f} ${TYPE[k].n}`}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(f); }
          }}
        >
          <circle
            cx={x}
            cy={y}
            r={r}
            fill={active ? "#B68D40" : "#FAF7F2"}
            stroke={active ? "#8C6924" : "#C9BDA6"}
            strokeWidth={active ? 2 : 1.2}
          />
          <text
            x={x}
            y={y + 3}
            textAnchor="middle"
            fontSize="6.5"
            fontWeight={active ? 700 : 500}
            fill={active ? "#FFFFFF" : "#3E4A42"}
          >
            {f}
          </text>
        </g>
      );
    });

  return (
    <div className="card p-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] uppercase tracking-wider text-brass font-medium">
          Jaw locator map
        </span>
        {sel && (
          <span className="text-[11px] opacity-70">
            Tooth {sel} · #{uni(sel)}
          </span>
        )}
      </div>
      <svg viewBox="0 0 280 114" className="w-full h-auto" aria-label="Upper and lower jaw tooth chart">
        <text x="140" y="9" textAnchor="middle" fontSize="7" fill="#7D8780">
          UPPER JAW
        </text>
        {renderRow(UPPER_ORDER, 50, true)}
        <line x1="20" y1="58" x2="260" y2="58" stroke="#E6DFD3" strokeDasharray="3 3" />
        {renderRow(LOWER_ORDER, 66, false)}
        <text x="140" y="110" textAnchor="middle" fontSize="7" fill="#7D8780">
          LOWER JAW
        </text>
      </svg>
    </div>
  );
}

/* ---------- Main Exported Component ---------- */
export default function JawViewer() {
  const [sel, setSel] = useState<number | null>(null);
  const [issue, setIssue] = useState<string | null>(null);
  const [mode, setMode] = useState<"jaw" | "inspect">("jaw");
  const [inspectStyle, setInspectStyle] = useState<"cutaway" | "whole" | "xray">("cutaway");
  const [showSocket] = useState(true); // v17 education: bone/PDL/gingiva in cutaway
  const [showLabels, setShowLabels] = useState(true); // v17 education labels on
  const [jawOpenDeg, setJawOpenDeg] = useState(3);
  const [xray, setXray] = useState(false);
  const [model, setModel] = useState<string | null>(null);
  const [cameraGoal, setCameraGoal] = useState<CameraGoal>(null);
  const [archView, setArchView] = useState<"full" | "upper" | "lower">("full");
  const [autoRotate, setAutoRotate] = useState(false); // off by default (also respects reduced-motion)
  const [explode, setExplode] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsNote, setFsNote] = useState<string | null>(null);
  const controlsRef = useRef<any>(null);
  const modelPositionsRef = useRef<Record<number, THREE.Vector3>>({});
  const canvasWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (canvasWrapRef.current?.requestFullscreen) {
        await canvasWrapRef.current.requestFullscreen();
      } else {
        setFsNote("Fullscreen is not supported in this browser.");
        return;
      }
      setFsNote(null);
    } catch {
      setFsNote("Fullscreen was blocked by the browser.");
    }
  };

  const onCanvasKeyDown = (e: React.KeyboardEvent) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const target: THREE.Vector3 = controls.target.clone();
    const offset = new THREE.Vector3();
    // Current camera position via controls object
    offset.copy(controls.object.position).sub(target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    const step = Math.PI / 12;
    switch (e.key) {
      case "ArrowLeft": sph.theta -= step; break;
      case "ArrowRight": sph.theta += step; break;
      case "ArrowUp": sph.phi = Math.max(0.15, sph.phi - step); break;
      case "ArrowDown": sph.phi = Math.min(Math.PI - 0.15, sph.phi + step); break;
      case "+": case "=": sph.radius = Math.max(4.2, sph.radius * 0.85); break;
      case "-": case "_": sph.radius = Math.min(24, sph.radius * 1.18); break;
      default: return;
    }
    e.preventDefault();
    setCameraGoal({ pos: target.clone().add(new THREE.Vector3().setFromSpherical(sph)), target });
  };

  const switchArch = (next: "full" | "upper" | "lower") => {
    // Clear a selection that the isolated arch does not contain, so no
    // floating ring / wrong-arch label remains.
    if (sel !== null && next !== "full" && (next === "upper") !== sel < 30) {
      setSel(null);
      setIssue(null);
    }
    setArchView(next);
    if (next === "upper")
      setCameraGoal({ pos: new THREE.Vector3(0, -10.5, 10.5), target: new THREE.Vector3(0, 1.0, -0.2) });
    else if (next === "lower")
      setCameraGoal({ pos: new THREE.Vector3(0, 10.5, 10.5), target: new THREE.Vector3(0, -1.0, -0.2) });
    else
      setCameraGoal({ pos: new THREE.Vector3(0, 1.8, 12.6), target: new THREE.Vector3(0, 0, 0.1) });
  };

  useEffect(() => {
    const u = process.env.NEXT_PUBLIC_JAW_MODEL ?? "/models/jaw.glb.b64";
    // Preload + parse; only switch from the procedural jaw once the real
    // model is ready, so any failure keeps the procedural fallback.
    loadJawScene(u)
      .then(() => setModel(u))
      .catch(() => {});
  }, []);

  const focusToothInJaw = (f: number) => {
    const tooth = (model && modelPositionsRef.current[f]) || toothWorldPos(f);
    // Frame tooth + neighbours + gum: aim part-way toward the arch centre
    // and stay farther back so the model is never cropped.
    const target = tooth.clone().lerp(new THREE.Vector3(0, tooth.y * 0.55, 0.1), 0.12);
    const outward = new THREE.Vector3(tooth.x, 0, tooth.z + 1.8).normalize();
    if (outward.lengthSq() < 0.01) outward.set(0, 0, 1);
    const pos = target
      .clone()
      .addScaledVector(outward, 8.2)
      .add(new THREE.Vector3(0, f < 30 ? -1.1 : 1.3, 0));
    setCameraGoal({ pos, target });
  };

  const resetView = (targetMode = mode) => {
    if (targetMode === "inspect") {
      setExplode(0);
      setShowLabels(true); // v18 education labels always visible
      setCameraGoal({
        pos: new THREE.Vector3(0, 0.8, 13.8),
        target: new THREE.Vector3(0, -0.1, 0),
      });
    } else {
      // Reset always restores the full arch from the front and clears
      // X-Ray Gums, the selection highlight and any condition effect.
      setArchView("full");
      setJawOpenDeg(3);
      setAutoRotate(false);
      setXray(false);
      setSel(null);
      setIssue(null);
      setCameraGoal({
        pos: new THREE.Vector3(0, 1.8, 12.6),
        target: new THREE.Vector3(0, 0, 0.1),
      });
    }
  };

  const pick = (f: number) => {
    // Reveal the arch if the picked tooth is currently hidden by arch view
    if ((archView === "upper" && f >= 30) || (archView === "lower" && f < 30)) {
      setArchView("full");
    }
    setSel(f);
    setIssue(null);
    if (mode === "jaw") {
      focusToothInJaw(f);
    } else {
      resetView("inspect");
    }
  };

  const switchMode = (next: "jaw" | "inspect") => {
    if (next === "inspect" && !sel) {
      setSel(11);
    }
    setMode(next);
    resetView(next);
  };

  // Labels say what you will see: "Upper teeth" looks up at the upper
  // occlusal surfaces, "Lower teeth" looks down at the lower ones.
  const jawPresets: { label: string; pos: [number, number, number]; target?: [number, number, number] }[] = [
    { label: "Front", pos: [0, 1.8, 13.4], target: [0, 0, 0.1] },
    { label: "Upper teeth", pos: [0, -10.5, 10.5], target: [0, 1.0, -0.2] },
    { label: "Lower teeth", pos: [0, 10.5, 10.5], target: [0, -1.0, -0.2] },
    { label: "Left", pos: [-13.8, 2.4, 9.4], target: [0, 0, -0.4] },
    { label: "Right", pos: [13.8, 2.4, 9.4], target: [0, 0, -0.4] },
  ];

  const inspectPresets: { label: string; pos: [number, number, number] }[] = [
    { label: "Front", pos: [0, 0.8, 13.8] },
    { label: "Crown", pos: [0, 9.2, 7.8] },
    { label: "Side", pos: [11.2, 0.8, 6.4] },
    { label: "Roots", pos: [0, -7.4, 10.2] },
  ];

  const ty = sel ? TYPE[sel % 10] : null;
  const is = issue ? ISS[issue] : null;
  const autoXrayActive = !xray && !!issue && DEEP_ISSUES.has(issue);
  const radiograph =
    (mode === "jaw" && (xray || autoXrayActive)) ||
    (mode === "inspect" && inspectStyle === "xray");

  return (
    <div className="grid lg:grid-cols-[1.35fr_1fr] gap-5 items-start">
      <div className="space-y-3">
        {/* Top Mode & Inspection Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-full border border-line bg-white p-1 shadow-sm">
            <button
              className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                mode === "jaw"
                  ? "bg-brass text-white shadow-sm"
                  : "text-ink/80 hover:text-ink"
              }`}
              aria-pressed={mode === "jaw"}
              onClick={() => switchMode("jaw")}
            >
              Full Jaw View
            </button>
            <button
              className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                mode === "inspect"
                  ? "bg-brass text-white shadow-sm"
                  : "text-ink/80 hover:text-ink"
              }`}
              aria-pressed={mode === "inspect"}
              onClick={() => switchMode("inspect")}
            >
              Inspect Tooth
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === "inspect" ? (
              <>
                <div className="inline-flex rounded-full border border-line bg-white p-0.5 shadow-sm">
                  {(
                    [
                      ["cutaway", "Inside Tooth"],
                      ["whole", "Whole"],
                      ["xray", "X-Ray"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                        inspectStyle === k ? "bg-ink text-white" : "text-ink/80 hover:text-ink"
                      }`}
                      aria-pressed={inspectStyle === k}
                      onClick={() => { setInspectStyle(k); resetView("inspect"); }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                {inspectStyle === "cutaway" && (
                  <>
                    <button
                      className="pill !py-1 !px-3 !text-[11px] !min-h-[32px]"
                      aria-pressed={showLabels}
                      onClick={() => setShowLabels((s) => !s)}
                    >
                      Labels
                    </button>
                    <label className="flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1 text-[11px]">
                      <span className="opacity-75 whitespace-nowrap">Separate layers</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(explode * 100)}
                        aria-label="Separate enamel, pulp, dentin and socket layers"
                        onChange={(e) => setExplode(+e.target.value / 100)}
                        className="w-20 accent-[#B68D40]"
                      />
                    </label>
                  </>
                )}
              </>
            ) : (
              <>
                <button
                  className="pill !py-1.5 !px-3.5 !text-xs"
                  aria-pressed={xray || autoXrayActive}
                  onClick={() => setXray((x) => !x)}
                >
                  X-Ray Gums
                </button>
                {sel && (
                  <button
                    className="pill !py-1.5 !px-3.5 !text-xs"
                    onClick={() => focusToothInJaw(sel)}
                  >
                    Focus Tooth {sel}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* 3D Canvas */}
        <div
          ref={canvasWrapRef}
          tabIndex={0}
          role="application"
          aria-label="3D teeth viewer. Use arrow keys to rotate, plus and minus to zoom."
          onKeyDown={onCanvasKeyDown}
          className={`relative rounded-2xl border border-brass/40 overflow-hidden shadow-[0_8px_30px_rgba(31,42,36,0.06)] touch-none ${
            isFullscreen ? "h-[100dvh] w-full rounded-none" : "h-[340px] sm:h-[460px] lg:h-[560px]"
          }`}
          style={{
            background: radiograph
              ? "radial-gradient(circle at 50% 38%, #2A2A2A 0%, #141414 55%, #050505 100%)"
              : mode === "inspect"
                ? "radial-gradient(circle at 50% 35%, #E7F0ED, #FAF8F4 78%)"
                : "radial-gradient(circle at 50% 28%, #DCEAE6, #FAF8F4 76%)",
          }}
        >
          {/* Floating context badge */}
          <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap gap-1.5">
            <span className={`rounded-full backdrop-blur px-3 py-1 text-[11px] font-medium shadow-sm border ${radiograph ? "bg-neutral-900/85 text-neutral-100 border-neutral-700" : "bg-white/85 text-ink border-line"}`}>
              {radiograph ? "X-Ray · " : ""}
              {mode === "inspect" && sel
                ? `Inspecting Tooth ${sel} · ${TYPE[sel % 10].n}`
                : sel
                  ? `Showing Tooth ${sel} in ${archView === "full" ? "jaw" : archView + " jaw"}`
                  : archView === "upper"
                    ? "Upper 16-tooth jaw"
                    : archView === "lower"
                      ? "Lower 16-tooth jaw"
                      : "Full 32-tooth adult jaw"}
            </span>
            {issue && (
              <span className="rounded-full bg-brass/90 text-white px-3 py-1 text-[11px] font-medium shadow-sm">
                Effect: {ISS[issue].n}
              </span>
            )}
            {autoXrayActive && (
              <span className="rounded-full bg-white/85 backdrop-blur px-2.5 py-1 text-[11px] text-ink/80 border border-line">
                Auto X-Ray on
              </span>
            )}
          </div>

          <CanvasErrorBoundary>
            <Canvas
              shadows
              camera={{ position: [0, 1.8, 12.6], fov: 38 }}
              dpr={mode === "inspect" ? [1, 2] : [1, 1.75]}
              gl={{
                antialias: true,
                powerPreference: "high-performance",
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.0,
              }}
              onCreated={({ gl }) => { gl.localClippingEnabled = true; }}
              aria-label="Interactive realistic 3D model of human teeth and jaw"
            >
              <Scene
                mode={mode}
                inspectStyle={inspectStyle}
                showSocket={showSocket}
                showLabels={showLabels}
                jawOpenDeg={jawOpenDeg}
                sel={sel}
                issue={issue}
                xray={xray}
                onPick={pick}
                model={model}
                controlsRef={controlsRef}
                cameraGoal={cameraGoal}
                clearGoal={() => setCameraGoal(null)}
                archView={archView}
                autoRotate={autoRotate}
                explode={explode}
                positionsRef={modelPositionsRef}
              />
            </Canvas>
          </CanvasErrorBoundary>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "View 3D model fullscreen"}
            className="absolute right-3 top-3 z-10 rounded-full bg-white/85 backdrop-blur px-3 py-1 text-[11px] font-medium text-ink shadow-sm border border-line"
          >
            {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          </button>
          {sel && (
            <a
              href="#tooth-details"
              className="lg:hidden absolute right-3 bottom-3 z-10 rounded-full bg-brass text-white px-3 py-1.5 text-[11px] font-medium shadow-md"
            >
              Tooth details ↓
            </a>
          )}
        </div>

        {/* Camera Controls & Quick Angles */}
        <div className="flex flex-wrap gap-2 items-center">
          <button
            className="pill !py-1.5 !px-3.5 !text-xs"
            onClick={() => resetView(mode)}
          >
            Reset view
          </button>
          {mode === "jaw" && (
            <div
              className="inline-flex rounded-full border border-line bg-white p-0.5 shadow-sm"
              role="group"
              aria-label="Arch view"
            >
              {(
                [
                  ["full", "Full arch"],
                  ["upper", "Upper"],
                  ["lower", "Lower"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={archView === k}
                  className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                    archView === k ? "bg-ink text-white" : "text-ink/80 hover:text-ink"
                  }`}
                  onClick={() => switchArch(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="pill !py-1.5 !px-3.5 !text-xs"
            aria-pressed={autoRotate}
            aria-label="Toggle auto-rotate"
            onClick={() => setAutoRotate((a) => !a)}
          >
            Auto-rotate
          </button>
          <button
            type="button"
            className="pill !py-1.5 !px-3.5 !text-xs"
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "View 3D model fullscreen"}
            onClick={toggleFullscreen}
          >
            {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          </button>
          <select
            className="inp w-full sm:!w-auto !py-1.5 text-sm sm:!text-xs"
            aria-label="Select tooth"
            value={sel ?? ""}
            onChange={(e) => e.target.value && pick(+e.target.value)}
          >
            <option value="">Select a tooth…</option>
            {ALL_TEETH.map((f) => (
              <option key={f} value={f}>
                Tooth {f} · {TYPE[f % 10].n}
              </option>
            ))}
          </select>
          {mode === "jaw" && archView !== "upper" && (
            <label className="flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-xs">
              <span className="opacity-75 whitespace-nowrap">Open jaw ({jawOpenDeg}°)</span>
              <input
                type="range"
                aria-label="Open jaw angle in degrees"
                min={0}
                max={22}
                value={jawOpenDeg}
                onChange={(e) => setJawOpenDeg(+e.target.value)}
                className="w-24 accent-[#B68D40]"
              />
            </label>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 items-center">
          <span className="text-[11px] opacity-60 mr-1">Angle:</span>
          {mode === "jaw"
            ? jawPresets.map((p) => (
                <button
                  key={p.label}
                  className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] hover:border-brass transition"
                  onClick={() => {
                    if (p.label === "Upper teeth") switchArch("upper");
                    else if (p.label === "Lower teeth") switchArch("lower");
                    else if (p.label === "Front") switchArch("full");
                    setCameraGoal({
                      pos: new THREE.Vector3(...p.pos),
                      target: new THREE.Vector3(...(p.target ?? [0, 0, 0])),
                    });
                  }}
                >
                  {p.label}
                </button>
              ))
            : inspectPresets.map((p) => (
                <button
                  key={p.label}
                  className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] hover:border-brass transition"
                  onClick={() =>
                    setCameraGoal({
                      pos: new THREE.Vector3(...p.pos),
                      target: new THREE.Vector3(0, 0, 0),
                    })
                  }
                >
                  {p.label}
                </button>
              ))}
        </div>

        <p className="text-xs opacity-65">
          Drag to turn · scroll or pinch to zoom · right-drag or two-finger drag to pan · tap any tooth or gum to
          highlight it in the jaw, then switch to <b>Inspect Tooth</b> to examine its crown, roots, and disease
          effects up close.
          {model
            ? " Anatomical model: BodyParts3D, © The Database Center for Life Science, licensed under CC BY 4.0."
            : ""}
        </p>
        {fsNote && (
          <p className="text-xs text-brass-dark" role="status">
            {fsNote}
          </p>
        )}
      </div>

      {/* Right Side Educational Panel */}
      <aside id="tooth-details" className="space-y-3" aria-live="polite">
        <ArchMap sel={sel} onPick={pick} />

        {!sel || !ty ? (
          <div className="card p-6 text-center">
            <h2 className="font-display text-2xl font-semibold">Tap any tooth or gum</h2>
            <p className="text-sm opacity-75 mt-1.5">
              Click directly on the 3D jaw or the locator map above. The tooth will be highlighted right inside the jaw, and you can inspect it up close or preview common dental conditions.
            </p>
          </div>
        ) : (
          <>
            <div className="card p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] tracking-widest text-brass uppercase font-medium">
                    Tooth {sel} · #{uni(sel)} Universal
                  </p>
                  <h2 className="font-display text-2xl font-semibold mt-0.5">{ty.n}</h2>
                </div>
                <button
                  className="pill !py-1.5 !px-3 !text-xs whitespace-nowrap"
                  onClick={() => switchMode(mode === "inspect" ? "jaw" : "inspect")}
                >
                  {mode === "inspect" ? "Show in jaw" : "Inspect up close"}
                </button>
              </div>
              <p className="text-sm leading-relaxed">{ty.fn}</p>
              <p className="text-xs opacity-70">
                {sel < 30 ? "Upper" : "Lower"} jaw · {sel < 30 ? ty.roots[0] : ty.roots[1]} · erupts{" "}
                {sel < 30 ? ty.ero[0] : ty.ero[1]}
              </p>
              {mode === "inspect" && (
                <p className="text-xs opacity-75">Shown crown-up, root-down (textbook view) for every tooth, including upper teeth.</p>
              )}
              {ty.extra && (
                <p className="text-xs opacity-75 leading-relaxed pt-1 border-t border-line/70">
                  {ty.extra}
                </p>
              )}
            </div>

            <div className="card p-4">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h3 className="font-display text-lg font-semibold">
                  See effect on this tooth
                </h3>
                {issue && (
                  <button
                    className="text-xs underline text-brass-dark"
                    onClick={() => setIssue(null)}
                  >
                    Reset to healthy
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className="pill !py-1.5 !px-3 !text-xs"
                  aria-pressed={issue === null}
                  onClick={() => setIssue(null)}
                >
                  Healthy tooth
                </button>
                {ty.iss.map((k: string) => (
                  <button
                    key={k}
                    className="pill !py-1.5 !px-3 !text-xs"
                    aria-pressed={issue === k}
                    onClick={() => setIssue(issue === k ? null : k)}
                  >
                    {ISS[k].n}
                  </button>
                ))}
              </div>
              {!is && (
                <p className="text-xs opacity-70 mt-3">
                  Select a condition to see how it affects Tooth {sel} in 3D.
                </p>
              )}
            </div>

            {is && issue && (
              <div className="card p-4 space-y-2.5">
                <h3 className="font-display text-xl font-semibold">{is.n}</h3>
                <p className="text-sm leading-relaxed">{is.w}</p>
                <div>
                  <p className="font-semibold text-xs uppercase tracking-wider opacity-70 mb-1">
                    Signs
                  </p>
                  <ul className="list-disc ml-5 text-sm space-y-0.5">
                    {is.sy.map((x: string) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-xs uppercase tracking-wider opacity-70 mb-1">
                    Treatment
                  </p>
                  <ul className="list-disc ml-5 text-sm space-y-0.5">
                    {is.tx.map((x: string) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
                <a href="/#book" className="cta inline-flex mt-2">
                  Book a check-up
                </a>
              </div>
            )}
          </>
        )}

        <p className="text-[11px] opacity-60 leading-relaxed">
          This interactive 3D model is anatomically inspired for patient education, not a clinical diagnosis.
        </p>
      </aside>
    </div>
  );
}
