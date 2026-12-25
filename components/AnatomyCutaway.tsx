"use client";

import { Html, Line } from "@react-three/drei";
import * as THREE from "three";
import React, { useEffect, useMemo, useState } from "react";
import { TOOTH_DIM, getDentalTextures, getRootSpecs, type RootSpec } from "@/lib/toothGeometry";

type LayerInfo = {
  id: string;
  label: string;
  /** Exact anatomical point the leader line touches. */
  anchor: [number, number, number];
  /** Label chip centre, offset outward clear of the model/UI. */
  pos: [number, number, number];
  desc: string;
  color: string;
};

const LAYER_INFO: Record<string, { title: string; desc: string }> = {
  enamel: {
    title: "Enamel",
    desc: "Hardest tissue in the human body (96% mineral). Shields the crown from chewing forces and acid, with no nerves inside.",
  },
  dentin: {
    title: "Dentin",
    desc: "Living, yellowish-ivory bone-like layer beneath enamel containing microscopic tubules that transmit hot, cold, and sweet sensitivity.",
  },
  pulp: {
    title: "Pulp Chamber & Root Canals",
    desc: "The soft living core inside the tooth housing blood vessels, connective tissue, and sensory nerves.",
  },
  vessels: {
    title: "Arteries, Veins & Nerves",
    desc: "Enter through the apical foramen at the root tip to nourish the tooth and carry pain/temperature signals.",
  },
  cementum: {
    title: "Cementum",
    desc: "Thin bone-like layer covering the root surface that anchors periodontal ligament fibers to hold the tooth in its socket.",
  },
  gingiva: {
    title: "Gingiva (Gum)",
    desc: "Protective soft tissue collar sealing around the neck of the tooth (CEJ) to block bacteria from reaching the bone.",
  },
  pdl: {
    title: "Periodontal Ligament",
    desc: "Microscopic shock-absorbing fibers suspending the root inside the alveolar bone socket.",
  },
  bone: {
    title: "Alveolar Bone",
    desc: "Spongy trabecular jawbone surrounded by dense cortical bone that supports the tooth roots.",
  },
  apex: {
    title: "Apical Foramen",
    desc: "Tiny opening at the root tip where blood vessels and nerves enter and exit the tooth.",
  },
};

/** Builds a smooth 2D Shape rotated/extruded cleanly into a half-cutaway 3D layer. */
function makeHalfLathe(
  pts: [number, number][],
  segments = 96
): THREE.BufferGeometry {
  // Catmull-Rom resample so profile corners shade as continuous anatomy
  const raw = pts.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  const spline = new THREE.SplineCurve(raw);
  const vectors = spline.getPoints(Math.max(24, pts.length * 8)).map(
    (v) => new THREE.Vector2(Math.max(0.001, v.x), v.y)
  );
  // Back half: phi from Math.PI to 2*Math.PI (so the open cutaway faces +Z toward the camera!)
  const geo = new THREE.LatheGeometry(vectors, segments, Math.PI, Math.PI);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a flat cutaway cap Shape on the z = 0 plane facing +Z. */
function makeCutFace(pts: [number, number][]): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 32);
  // ShapeGeometry UVs are raw XY coords; normalize to 0..1 so the dentin /
  // bone / enamel procedural maps render as texture instead of one flat tone.
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const sx = bb.max.x - bb.min.x || 1;
  const sy = bb.max.y - bb.min.y || 1;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (posAttr.getX(i) - bb.min.x) / sx, (posAttr.getY(i) - bb.min.y) / sy);
  }
  uv.needsUpdate = true;
  return geo;
}

function makeTube(pts: [number, number, number][], radius: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, 40, radius, 14, false);
}

export default function AnatomyCutaway({
  fdi,
  issue,
  showSocket,
  showLabels,
  explode = 0,
}: {
  fdi: number;
  issue: string | null;
  showSocket: boolean;
  showLabels: boolean;
  /** 0 = assembled, 1 = enamel / pulp / dentin / socket layers separated along +z. */
  explode?: number;
}) {
  const k = fdi % 10;
  const up = fdi < 30;
  const d = TOOTH_DIM[k];
  const tex = useMemo(() => getDentalTextures(), []);
  const [activePin, setActivePin] = useState<string | null>(null);

  const isMolar = k >= 6;
  const isPremolar = k === 4 || k === 5;
  // Lathe radius (not width): keep the silhouette tooth-like, not a cup.
  const crownW = isMolar ? 0.74 : isPremolar ? 0.58 : k === 3 ? 0.52 : 0.5;
  const crownH = d.h;
  const worn = issue === "wear";
  const topH = worn ? crownH * 0.76 : crownH;
  const rootLen = d.rl * 0.62;
  const multiRoot = isMolar || (k === 4 && up);
  const rootSpread = multiRoot ? (isMolar ? 0.42 : 0.28) : 0;

  // 1. Sculpted Enamel Cap (outer shell + cut face)
  const { enamelGeo, enamelCutGeo, dentinGeo, dentinCutGeo, pulpCutGeo, boneGeo, boneCutGeo, pdlCutGeo, gumGeo, gumCutGeo } =
    useMemo(() => {
      // Enamel outer silhouette (right side r >= 0, mirrored smoothly via Lathe + Shape)
      const cuspDip = isMolar || isPremolar ? (worn ? 0.02 : 0.16) : 0;
      const topR = isMolar ? 0.86 : isPremolar ? 0.76 : k === 3 ? 0.5 : 0.6;
      const enamelOuter: [number, number][] = [
        [crownW * 0.8, 0.0],
        [crownW * 0.98, topH * 0.32],
        [crownW * 1.0, topH * 0.6],
        [crownW * topR, topH * 0.94],
        [crownW * topR * 0.55, topH - cuspDip * 0.6],
        [0.01, topH - cuspDip],
      ];

      // Dentin outer silhouette (slightly inside enamel in crown, continues down root)
      const dentinOuter: [number, number][] = [
        [0.01, topH * 0.74 - cuspDip * 0.5],
        [crownW * 0.54, topH * 0.72],
        [crownW * 0.78, topH * 0.4],
        [crownW * 0.72, 0.02],
        [crownW * 0.64, -rootLen * 0.35],
        [crownW * 0.44, -rootLen * 0.75],
        [0.14, -rootLen],
        [0.01, -rootLen - 0.04],
      ];

      // Full symmetric 2D cutaway shapes for crisp cross-section faces on z = 0
      const enamelFacePts: [number, number][] = [
        [-crownW * 0.8, 0],
        [-crownW * 0.98, topH * 0.32],
        [-crownW * 1.0, topH * 0.6],
        [-crownW * (isMolar ? 0.86 : isPremolar ? 0.76 : k === 3 ? 0.5 : 0.6), topH * 0.94],
        [-crownW * 0.34, topH - cuspDip * 0.6],
        [0, topH - cuspDip],
        [crownW * 0.34, topH - cuspDip * 0.6],
        [crownW * (isMolar ? 0.86 : isPremolar ? 0.76 : k === 3 ? 0.5 : 0.6), topH * 0.94],
        [crownW * 1.0, topH * 0.6],
        [crownW * 0.98, topH * 0.32],
        [crownW * 0.8, 0],
        [crownW * 0.72, 0.02],
        [crownW * 0.78, topH * 0.4],
        [crownW * 0.54, topH * 0.72],
        [0, topH * 0.74 - cuspDip * 0.5],
        [-crownW * 0.54, topH * 0.72],
        [-crownW * 0.78, topH * 0.4],
        [-crownW * 0.72, 0.02],
      ];

      const dentinFacePts: [number, number][] = multiRoot
        ? [
            [-crownW * 0.72, 0.02],
            [-crownW * 0.78, topH * 0.4],
            [-crownW * 0.54, topH * 0.72],
            [0, topH * 0.74 - cuspDip * 0.5],
            [crownW * 0.54, topH * 0.72],
            [crownW * 0.78, topH * 0.4],
            [crownW * 0.72, 0.02],
            // Right root
            [crownW * 0.68, -rootLen * 0.32],
            [rootSpread + 0.24, -rootLen * 0.75],
            [rootSpread + 0.08, -rootLen],
            [rootSpread - 0.14, -rootLen * 0.72],
            [0.08, -rootLen * 0.28],
            [-0.08, -rootLen * 0.28],
            // Left root
            [-rootSpread + 0.14, -rootLen * 0.72],
            [-rootSpread - 0.08, -rootLen],
            [-rootSpread - 0.24, -rootLen * 0.75],
            [-crownW * 0.68, -rootLen * 0.32],
          ]
        : [
            [-crownW * 0.72, 0.02],
            [-crownW * 0.78, topH * 0.4],
            [-crownW * 0.54, topH * 0.72],
            [0, topH * 0.74 - cuspDip * 0.5],
            [crownW * 0.54, topH * 0.72],
            [crownW * 0.78, topH * 0.4],
            [crownW * 0.72, 0.02],
            [crownW * 0.62, -rootLen * 0.38],
            [crownW * 0.4, -rootLen * 0.78],
            [0.11, -rootLen],
            [-0.11, -rootLen],
            [-crownW * 0.4, -rootLen * 0.78],
            [-crownW * 0.62, -rootLen * 0.38],
          ];

      const pulpFacePts: [number, number][] = multiRoot
        ? [
            [-crownW * 0.28, topH * 0.44],
            [-0.18, topH * 0.52],
            [0, topH * 0.46],
            [0.18, topH * 0.52],
            [crownW * 0.28, topH * 0.44],
            [crownW * 0.22, 0.04],
            [rootSpread + 0.05, -rootLen * 0.96],
            [rootSpread - 0.04, -rootLen * 0.96],
            [0.05, -rootLen * 0.14],
            [-0.05, -rootLen * 0.14],
            [-rootSpread + 0.04, -rootLen * 0.96],
            [-rootSpread - 0.05, -rootLen * 0.96],
            [-crownW * 0.22, 0.04],
          ]
        : [
            [-crownW * 0.22, topH * 0.42],
            [0, topH * 0.54],
            [crownW * 0.22, topH * 0.42],
            [crownW * 0.16, 0.02],
            [0.045, -rootLen * 0.96],
            [-0.045, -rootLen * 0.96],
            [-crownW * 0.16, 0.02],
          ];

      // Alveolar Bone socket cutaway
      const boneYTop = issue === "gum" ? -0.34 : -0.14;
      const boneW = crownW * 1.65;
      const boneBot = -rootLen - 0.55;

      const boneLathePts: [number, number][] = [
        [crownW * 0.72, boneYTop],
        [boneW, boneYTop - 0.08],
        [boneW * 1.04, boneBot + 0.2],
        [boneW * 0.78, boneBot],
        [0.01, boneBot],
      ];

      const boneFacePts: [number, number][] = [
        [-boneW, boneYTop - 0.08],
        [-crownW * 0.72, boneYTop],
        [-crownW * 0.65, -rootLen * 0.35],
        [-0.14, -rootLen - 0.08],
        [0.14, -rootLen - 0.08],
        [crownW * 0.65, -rootLen * 0.35],
        [crownW * 0.72, boneYTop],
        [boneW, boneYTop - 0.08],
        [boneW * 1.04, boneBot + 0.2],
        [boneW * 0.78, boneBot],
        [-boneW * 0.78, boneBot],
        [-boneW * 1.04, boneBot + 0.2],
      ];

      // Gingiva (Gum) cuff
      const gumTop = issue === "gum" ? -0.05 : 0.14;
      const gumBot = boneYTop - 0.06;
      const gumLathePts: [number, number][] = [
        [crownW * 0.76, gumTop],
        [crownW * 1.15, gumTop - 0.06],
        [boneW * 1.04, gumBot],
        [crownW * 0.72, boneYTop],
      ];
      const gumFacePts: [number, number][] = [
        [-boneW * 1.04, gumBot],
        [-crownW * 1.15, gumTop - 0.06],
        [-crownW * 0.76, gumTop],
        [-crownW * 0.72, boneYTop],
        [-boneW, boneYTop - 0.08],
        [boneW, boneYTop - 0.08],
        [crownW * 0.72, boneYTop],
        [crownW * 0.76, gumTop],
        [crownW * 1.15, gumTop - 0.06],
        [boneW * 1.04, gumBot],
      ];

      const boneCutGeo = makeCutFace(boneFacePts);

      // Periodontal ligament (PDL) thin fibrous sling lining the socket wall
      const pdlPts: [number, number][] = [
        [-crownW * 0.76, boneYTop],
        [-crownW * 0.69, -rootLen * 0.35],
        [-0.17, -rootLen - 0.1],
        [0.17, -rootLen - 0.1],
        [crownW * 0.69, -rootLen * 0.35],
        [crownW * 0.76, boneYTop],
        [crownW * 0.71, boneYTop],
        [crownW * 0.64, -rootLen * 0.35],
        [0.13, -rootLen - 0.06],
        [-0.13, -rootLen - 0.06],
        [-crownW * 0.64, -rootLen * 0.35],
        [-crownW * 0.71, boneYTop],
      ];

      return {
        enamelGeo: makeHalfLathe(enamelOuter),
        enamelCutGeo: makeCutFace(enamelFacePts),
        dentinGeo: makeHalfLathe(dentinOuter),
        dentinCutGeo: makeCutFace(dentinFacePts),
        pulpCutGeo: makeCutFace(pulpFacePts),
        boneGeo: makeHalfLathe(boneLathePts),
        boneCutGeo,
        pdlCutGeo: makeCutFace(pdlPts),
        gumGeo: makeHalfLathe(gumLathePts),
        gumCutGeo: makeCutFace(gumFacePts),
      };
    }, [crownW, topH, rootLen, isMolar, isPremolar, worn, multiRoot, rootSpread, issue]);

  // 2. Neurovascular Bundle (Arteries, Veins & Nerves)
  const vessels = useMemo(() => {
    const r = multiRoot ? rootSpread : 0;
    const arteryMain = makeTube(
      [
        [-0.1, -rootLen * 0.9, 0.015],
        [-r - 0.02, -rootLen * 0.85, 0.02],
        [-r * 0.4, -rootLen * 0.35, 0.02],
        [-0.06, 0.05, 0.02],
        [-0.14, topH * 0.42, 0.02],
      ],
      0.026
    );
    const veinMain = makeTube(
      [
        [0.08, -rootLen * 0.9, 0.02],
        [r + 0.02, -rootLen * 0.85, 0.022],
        [r * 0.35, -rootLen * 0.35, 0.022],
        [0.05, 0.05, 0.022],
        [0.14, topH * 0.42, 0.022],
      ],
      0.025
    );
    const nerveMain = makeTube(
      [
        [0.0, -rootLen * 0.92, 0.028],
        [0.0, -rootLen * 0.72, 0.028],
        [0.0, -rootLen * 0.2, 0.028],
        [0.0, topH * 0.24, 0.028],
        [0.0, topH * 0.46, 0.028],
      ],
      0.022
    );
    const branchRight = multiRoot
      ? makeTube(
          [
            [r, -rootLen * 0.88, 0.018],
            [r * 0.55, -rootLen * 0.45, 0.018],
            [0.08, 0.06, 0.018],
          ],
          0.018
        )
      : null;

    return { arteryMain, veinMain, nerveMain, branchRight };
  }, [multiRoot, rootSpread, rootLen, topH]);

  // Dispose geometries on unmount/change
  useEffect(() => {
    return () => {
      enamelGeo.dispose();
      enamelCutGeo.dispose();
      dentinGeo.dispose();
      dentinCutGeo.dispose();
      pulpCutGeo.dispose();
      boneGeo.dispose();
      boneCutGeo.dispose();
      pdlCutGeo.dispose();
      gumGeo.dispose();
      gumCutGeo.dispose();
      vessels.arteryMain.dispose();
      vessels.veinMain.dispose();
      vessels.nerveMain.dispose();
      vessels.branchRight?.dispose();
    };
  }, [
    enamelGeo,
    enamelCutGeo,
    dentinGeo,
    dentinCutGeo,
    pulpCutGeo,
    boneGeo,
    boneCutGeo,
    gumGeo,
    gumCutGeo,
    vessels,
  ]);

  const pins: LayerInfo[] = [
    { id: "enamel", label: "Enamel", anchor: [crownW * 0.9, topH * 0.8, 0.02], pos: [crownW * 1.34, topH * 0.92, 0.08], desc: LAYER_INFO.enamel.desc, color: "#FAF7F0" },
    { id: "dentin", label: "Dentin", anchor: [-crownW * 0.52, topH * 0.46, 0.02], pos: [-crownW * 1.32, topH * 0.66, 0.08], desc: LAYER_INFO.dentin.desc, color: "#DFBF75" },
    { id: "pulp", label: "Pulp", anchor: [0, topH * 0.26, 0.03], pos: [crownW * 1.32, topH * 0.3, 0.1], desc: LAYER_INFO.pulp.desc, color: "#C84B55" },
    { id: "vessels", label: "Nerves & Vessels", anchor: [0, -rootLen * 0.55, 0.03], pos: [-crownW * 1.34, -rootLen * 0.52, 0.1], desc: LAYER_INFO.vessels.desc, color: "#EAB308" },
    { id: "cementum", label: "Cementum", anchor: [crownW * 0.5, -rootLen * 0.36, 0.02], pos: [crownW * 1.32, -rootLen * 0.3, 0.08], desc: LAYER_INFO.cementum.desc, color: "#E5D3AC" },
    ...(showSocket
      ? [
          { id: "gingiva", label: "Gingiva (Gum)", anchor: [-crownW * 1.02, 0.04, 0.02] as [number, number, number], pos: [-crownW * 1.38, 0.2, 0.08] as [number, number, number], desc: LAYER_INFO.gingiva.desc, color: "#C96E78" },
          { id: "bone", label: "Alveolar Bone", anchor: [crownW * 1.32, -rootLen * 0.7, 0.02] as [number, number, number], pos: [crownW * 1.42, -rootLen * 0.74, 0.08] as [number, number, number], desc: LAYER_INFO.bone.desc, color: "#EADCC3" },
          { id: "apex", label: "Apical Foramen", anchor: [0, -rootLen - 0.02, 0.03] as [number, number, number], pos: [-crownW * 1.15, -rootLen - 0.18, 0.1] as [number, number, number], desc: LAYER_INFO.apex.desc, color: "#D62828" },
        ]
      : []),
  ];

  const pulpInflamed = issue === "pulp";
  const gumInflamed = issue === "gum";

  const ghost = issue === "missing";
  // Fill ~68% of frame height. Textbook Inspect orientation for every
  // tooth: crown UP, root DOWN (labels/anchors are built crown-up).
  const totalH = topH + rootLen + 0.55;
  const isoScale = 6.5 / totalH;
  const centreY = (topH - (rootLen + 0.55)) / 2;
  return (
    <group
      scale={isoScale}
      position={[0, -centreY * isoScale, 0]}
      rotation={[
        issue === "impact" ? 0.42 : 0,
        issue === "crowd" ? 0.55 : 0,
        issue === "crowd" ? 0.12 : 0,
      ]}
    >
      {/* 1. Alveolar Bone Socket (Optional) */}
      {showSocket && (
        <group position={[0, -explode * 0.45, -explode * 1.5]}>
          <mesh geometry={boneGeo} receiveShadow>
            <meshStandardMaterial
              color="#EADCC3"
              map={tex?.boneMap ?? null}
              bumpMap={tex?.boneBump ?? null}
              bumpScale={0.04}
              roughness={0.85}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh geometry={boneCutGeo} position={[0, 0, 0.002]}>
            <meshStandardMaterial
              color="#E7D4B5"
              map={tex?.boneMap ?? null}
              bumpMap={tex?.boneBump ?? null}
              bumpScale={0.045}
              roughness={0.88}
            />
          </mesh>
          {/* Periodontal Ligament (PDL) fibrous sling */}
          <mesh geometry={pdlCutGeo} position={[0, 0, 0.003]}>
            <meshStandardMaterial color="#F2D2D8" roughness={0.7} />
          </mesh>
          {/* Gingiva (Gum) collar */}
          <mesh geometry={gumGeo}>
            <meshPhysicalMaterial
              color={gumInflamed ? "#C4555E" : "#F6E3E0"}
              map={tex?.gumMap ?? null}
              bumpMap={tex?.gumBump ?? null}
              bumpScale={0.028}
              roughness={gumInflamed ? 0.5 : 0.7}
              clearcoat={0.1}
              clearcoatRoughness={0.22}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh geometry={gumCutGeo} position={[0, 0, 0.004]}>
            <meshStandardMaterial
              color={gumInflamed ? "#A32429" : "#C98A90"}
              roughness={0.5}
            />
          </mesh>
        </group>
      )}

      {/* 2. Cementum / Root outer wall + Dentin Core */}
      <group position={[0, -explode * 0.12, -explode * 0.45]}>
      <mesh geometry={dentinGeo} castShadow>
        <meshPhysicalMaterial
          color="#F2E4C4"
          map={tex?.dentinMap ?? null}
          bumpMap={tex?.boneBump ?? null}
          bumpScale={0.01}
          roughness={0.48}
          clearcoat={0.3}
          clearcoatRoughness={0.4}
          envMapIntensity={0.8}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={dentinCutGeo} position={[0, 0, 0.006]}>
        <meshStandardMaterial
          color="#FFFFFF"
          map={tex?.dentinCutMap ?? null}
          bumpMap={tex?.boneBump ?? null}
          bumpScale={0.012}
          roughness={0.46}
          transparent={ghost}
          opacity={ghost ? 0.3 : 1}
        />
      </mesh>
      </group>

      {/* Cementum: pale bone-like skin over the root surface (cut edge strips) */}
      {!multiRoot && (
        <group>
          {[-1, 1].map((sideSign) => (
            <mesh key={sideSign} position={[sideSign * crownW * 0.6, -rootLen * 0.42, 0.007]} rotation={[0, 0, sideSign * 0.16]}>
              <boxGeometry args={[0.035, rootLen * 0.82, 0.012]} />
              <meshStandardMaterial color="#EFE0BC" map={tex?.dentinMap ?? null} roughness={0.58} />
            </mesh>
          ))}
        </group>
      )}

      {/* 3. Enamel Outer Crown + Glossy Cut Edge */}
      <group position={[0, explode * 0.42, explode * 1.7]}>
      <mesh geometry={enamelGeo} castShadow>
        <meshPhysicalMaterial
          color={issue === "disc" ? "#FFFFFF" : "#FFFDF8"}
          map={issue === "disc" ? tex?.enamelStainMap ?? null : tex?.enamelMap ?? null}
          bumpMap={tex?.enamelBump ?? null}
          bumpScale={0.006}
          roughnessMap={tex?.enamelRough ?? null}
          roughness={0.3}
          clearcoat={0.4}
          clearcoatRoughness={0.28}
          clearcoatRoughnessMap={tex?.enamelRough ?? null}
          envMapIntensity={0.7}
          specularIntensity={0.65}
          reflectivity={0.5}
          ior={1.62}
          transmission={0}
          thickness={0}
          attenuationColor="#F0DCB2"
          attenuationDistance={0.9}
          sheen={0}
          sheenColor="#FFF6E0"
          transparent={ghost}
          opacity={ghost ? 0.3 : 1}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={enamelCutGeo} position={[0, 0, 0.008]}>
        <meshPhysicalMaterial
          color={issue === "disc" ? "#C5A052" : "#F1E9D6"}
          map={tex?.enamelMap ?? null}
          bumpMap={tex?.enamelBump ?? null}
          bumpScale={0.004}
          roughness={0.24}
          clearcoat={0.4}
          transparent={ghost}
          opacity={ghost ? 0.3 : 1}
        />
      </mesh>
      </group>

      {/* 4. Pulp Cavity (Natural Deep Crimson Interior) */}
      <group position={[0, explode * 0.18, explode * 0.9]}>
      <mesh geometry={pulpCutGeo} position={[0, 0, 0.011]}>
        <meshPhysicalMaterial
          color={pulpInflamed ? "#B91C1C" : "#8E2A36"}
          roughness={0.34}
          clearcoat={0.75}
          clearcoatRoughness={0.22}
          envMapIntensity={0.9}
        />
      </mesh>
      {/* Pulp horns pointing into each cusp */}
      {(isMolar ? [-0.42, 0.42] : isPremolar ? [-0.3, 0.3] : [0]).map((hx, i) => (
        <mesh key={`ph${i}`} position={[hx * crownW, topH * 0.56, 0.012]} scale={[0.05, topH * 0.13, 0.03]}>
          <sphereGeometry args={[1, 14, 10]} />
          <meshPhysicalMaterial color={pulpInflamed ? "#B91C1C" : "#8E2A36"} roughness={0.34} clearcoat={0.75} />
        </mesh>
      ))}

      {/* 5. Arteries (Red), Veins (Blue) & Nerves (Yellow) */}
      <mesh geometry={vessels.arteryMain}>
        <meshPhysicalMaterial color="#B91C1C" roughness={0.3} clearcoat={0.8} clearcoatRoughness={0.2} />
      </mesh>
      <mesh geometry={vessels.veinMain}>
        <meshPhysicalMaterial color="#1D4ED8" roughness={0.3} clearcoat={0.8} clearcoatRoughness={0.2} />
      </mesh>
      <mesh geometry={vessels.nerveMain}>
        <meshPhysicalMaterial color="#CA8A04" roughness={0.36} clearcoat={0.6} clearcoatRoughness={0.3} />
      </mesh>
      {vessels.branchRight && (
        <mesh geometry={vessels.branchRight}>
          <meshPhysicalMaterial color="#B91C1C" roughness={0.3} clearcoat={0.8} clearcoatRoughness={0.2} />
        </mesh>
      )}
      </group>

      {/* 6. Cross-Section Condition Overlays */}
      {issue === "decay" && (
        <group position={[crownW * 0.26, topH * 0.84, 0.02]}>
          {/* Deep brown carious lesion penetrating Enamel into Dentin! */}
          <mesh scale={[0.24, 0.34, 0.06]}>
            <sphereGeometry args={[1, 20, 14]} />
            <meshStandardMaterial color="#2B1609" roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.14, 0.005]} scale={[0.16, 0.22, 0.06]}>
            <sphereGeometry args={[1, 16, 12]} />
            <meshStandardMaterial color="#593114" roughness={0.85} />
          </mesh>
        </group>
      )}

      {issue === "abscess" && (
        <group position={[multiRoot ? rootSpread : 0, -rootLen - 0.06, 0.02]}>
          <mesh scale={[0.26, 0.23, 0.14]}>
            <sphereGeometry args={[1, 20, 16]} />
            <meshStandardMaterial color="#D9B75A" roughness={0.62} />
          </mesh>
          <mesh scale={[0.36, 0.32, 0.1]}>
            <sphereGeometry args={[1, 20, 16]} />
            <meshStandardMaterial color="#A83834" transparent opacity={0.32} />
          </mesh>
        </group>
      )}

      {issue === "cyst" && (
        <mesh position={[multiRoot ? rootSpread : 0, -rootLen - 0.04, 0.02]} scale={[0.42, 0.36, 0.2]}>
          <sphereGeometry args={[1, 22, 16]} />
          <meshPhysicalMaterial
            color="#60A5FA"
            roughness={0.18}
            clearcoat={0.4}
            transparent
            opacity={0.55}
          />
        </mesh>
      )}

      {issue === "abras" && (
        <mesh position={[crownW * 0.72, 0.04, 0.02]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.14, 0.14, 0.06]} />
          <meshStandardMaterial color="#8A5E22" roughness={0.8} />
        </mesh>
      )}

      {issue === "gum" && (
        <mesh position={[-crownW * 0.8, 0.02, 0.02]}>
          <boxGeometry args={[0.12, 0.18, 0.06]} />
          <meshStandardMaterial color="#C8AE62" roughness={0.9} />
        </mesh>
      )}

      {(issue === "crack" || issue === "trauma") && (
        <group position={[0.12, topH * 0.6, 0.02]}>
          <mesh rotation={[0, 0, 0.22]}>
            <boxGeometry args={[0.024, topH * 0.62, 0.02]} />
            <meshStandardMaterial color="#1F1209" roughness={0.9} />
          </mesh>
        </group>
      )}

      {issue === "peri" && (
        <mesh position={[crownW * 0.35, topH * 0.72, 0.05]} scale={[crownW * 0.62, topH * 0.34, 0.16]}>
          <sphereGeometry args={[1, 22, 16]} />
          <meshPhysicalMaterial color="#B53C45" roughness={0.34} clearcoat={0.7} transparent opacity={0.94} />
        </mesh>
      )}

      {issue === "impact" && (
        <mesh position={[0, topH * 0.98, -0.04]} scale={[crownW * 1.05, topH * 0.3, crownW * 0.8]}>
          <sphereGeometry args={[1, 22, 16]} />
          <meshStandardMaterial color="#E7D4B5" map={tex?.boneMap ?? null} roughness={0.85} transparent opacity={0.9} />
        </mesh>
      )}

      {issue === "missing" && (
        <mesh position={[0, topH * 0.2, 0.03]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[crownW * 0.85, 0.025, 10, 48]} />
          <meshStandardMaterial color="#B68D40" roughness={0.5} transparent opacity={0.75} />
        </mesh>
      )}

      {/* 7. Interactive Anatomical Pins */}
      {showLabels &&
        pins.map((p) => {
          const isOpen = activePin === p.id;
          return (
            <group key={p.id}>
              <Line
                points={[p.anchor, [p.pos[0] * 0.82, p.pos[1], p.pos[2]]]}
                color="#8C6924"
                lineWidth={1}
                transparent
                opacity={0.75}
              />
              <mesh position={p.anchor}>
                <sphereGeometry args={[0.032, 12, 10]} />
                <meshStandardMaterial color="#8C6924" emissive="#8C6924" emissiveIntensity={0.4} />
              </mesh>
            <Html position={p.pos} center distanceFactor={13} zIndexRange={[20, 0]}>
              <div className="relative flex flex-col items-center">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActivePin(isOpen ? null : p.id);
                  }}
                  className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold shadow-sm border transition cursor-pointer ${
                    isOpen
                      ? "bg-brass text-white border-brass-dark scale-105"
                      : "bg-white/95 text-ink border-line hover:border-brass"
                  }`}
                >
                  <span
                    className="inline-block size-1.5 rounded-full mr-1 align-middle"
                    style={{ backgroundColor: p.color }}
                  />
                  {p.label}
                </button>
                {isOpen && (
                  <div className="mt-1 w-44 rounded-xl border border-line bg-white/95 p-2 text-[10px] leading-snug text-ink shadow-lg backdrop-blur">
                    <p className="font-semibold text-brass-dark">{LAYER_INFO[p.id]?.title}</p>
                    <p className="mt-0.5 opacity-85">{p.desc}</p>
                  </div>
                )}
              </div>
            </Html>
            </group>
          );
        })}
    </group>
  );
}
