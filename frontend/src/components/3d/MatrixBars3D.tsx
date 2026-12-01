"use client";

import React, { useRef, useState, useMemo, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { OrbitControls, Html, Text } from "@react-three/drei";
import * as THREE from "three";
import { SceneShell } from "./SceneShell";

interface MatrixBars3DProps {
  topics: { id: number; name: string; color: string }[];
  communities: { id: number; name: string; color: string; member_count?: number }[];
  matrix: number[][];
  onHoverCell?: (cell: { commName: string; topicName: string; affinity: number } | null) => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function BarField({
  topics,
  communities,
  matrix,
  hoveredIndex,
  setHoveredIndex,
  onHoverCell,
}: {
  topics: { id: number; name: string; color: string }[];
  communities: { id: number; name: string; color: string; member_count?: number }[];
  matrix: number[][];
  hoveredIndex: number | null;
  setHoveredIndex: (idx: number | null) => void;
  onHoverCell?: (cell: { commName: string; topicName: string; affinity: number } | null) => void;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const numComms = communities.length;
  const numTopics = topics.length;
  const totalBars = numComms * numTopics;

  const spacing = 3.2;
  const offsetX = ((numComms - 1) * spacing) / 2;
  const offsetZ = ((numTopics - 1) * spacing) / 2;

  // Flattened mapping for quick instanceId lookup
  const barData = useMemo(() => {
    const list: {
      cIdx: number;
      tIdx: number;
      comm: (typeof communities)[0];
      topic: (typeof topics)[0];
      val: number;
      x: number;
      z: number;
      height: number;
    }[] = [];

    for (let cIdx = 0; cIdx < numComms; cIdx++) {
      for (let tIdx = 0; tIdx < numTopics; tIdx++) {
        const val = matrix[cIdx]?.[tIdx] ?? 0;
        const x = cIdx * spacing - offsetX;
        const z = tIdx * spacing - offsetZ;
        const height = Math.max(0.15, val * 12);

        list.push({
          cIdx,
          tIdx,
          comm: communities[cIdx],
          topic: topics[tIdx],
          val,
          x,
          z,
          height,
        });
      }
    }
    return list;
  }, [numComms, numTopics, matrix, communities, topics, spacing, offsetX, offsetZ]);

  // Set instance matrices and colors
  useEffect(() => {
    if (!meshRef.current || totalBars === 0) return;
    const mesh = meshRef.current;

    barData.forEach((b, i) => {
      _dummy.position.set(b.x, b.height / 2, b.z);
      const isHovered = hoveredIndex === i;
      const s = isHovered ? 1.08 : 1.0;
      _dummy.scale.set(2.0 * s, b.height, 2.0 * s);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);

      // Gradient from Community Color up to Rose when high affinity
      _color.set(b.comm.color);
      if (b.val >= 0.35) {
        _color.lerp(new THREE.Color("#D96C75"), 0.45);
      }
      if (hoveredIndex !== null && !isHovered) {
        _color.multiplyScalar(0.4);
      } else if (isHovered) {
        _color.addScalar(0.2);
      }
      mesh.setColorAt(i, _color);
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [barData, hoveredIndex, totalBars]);

  return (
    <>
      <OrbitControls
        enableDamping
        dampingFactor={0.06}
        maxPolarAngle={Math.PI / 2.05}
        minDistance={10}
        maxDistance={90}
      />

      {/* Grid Floor */}
      <gridHelper
        args={[Math.max(numComms, numTopics) * spacing * 1.6, 20, "#151B24", "#0E1218"]}
        position={[0, -0.01, 0]}
      />

      {/* Instanced Boxes */}
      <instancedMesh
        ref={meshRef}
        args={[undefined, undefined, totalBars]}
        onPointerMove={(e) => {
          e.stopPropagation();
          const id = e.instanceId;
          if (id !== undefined && id < barData.length) {
            setHoveredIndex(id);
            const b = barData[id];
            if (onHoverCell) {
              onHoverCell({
                commName: b.comm.name,
                topicName: b.topic.name,
                affinity: b.val,
              });
            }
          }
        }}
        onPointerOut={() => {
          setHoveredIndex(null);
          if (onHoverCell) onHoverCell(null);
        }}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshPhysicalMaterial
          roughness={0.2}
          metalness={0.1}
          clearcoat={0.7}
          clearcoatRoughness={0.25}
        />
      </instancedMesh>

      {/* Community Axis Labels (X Axis) */}
      {communities.map((c, i) => (
        <Html
          key={`comm-${c.id}`}
          position={[i * spacing - offsetX, 0, offsetZ + 2.5]}
          center
          distanceFactor={22}
        >
          <div className="pointer-events-none select-none px-2 py-0.5 bg-surface/90 border border-hairline rounded font-mono text-[8px] text-content whitespace-nowrap shadow-glass">
            {c.name.split(" ")[0]}
          </div>
        </Html>
      ))}

      {/* Topic Axis Labels (Z Axis) */}
      {topics.map((t, i) => (
        <Html
          key={`topic-${t.id}`}
          position={[-offsetX - 2.5, 0, i * spacing - offsetZ]}
          center
          distanceFactor={22}
        >
          <div className="pointer-events-none select-none px-2 py-0.5 bg-surface/90 border border-hairline rounded font-mono text-[8px] text-content-muted whitespace-nowrap shadow-glass">
            {t.name.split(":")[0]}
          </div>
        </Html>
      ))}
    </>
  );
}

export function MatrixBars3D({
  topics,
  communities,
  matrix,
  onHoverCell,
}: MatrixBars3DProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  return (
    <div className="w-full h-[520px] relative rounded-xl overflow-hidden border border-hairline bg-base">
      <SceneShell
        className="w-full h-full cursor-grab active:cursor-grabbing"
        camera={{ position: [18, 16, 24], fov: 42 }}
        background="#07090D"
        shadowY={-0.02}
      >
        <BarField
          topics={topics}
          communities={communities}
          matrix={matrix}
          hoveredIndex={hoveredIndex}
          setHoveredIndex={setHoveredIndex}
          onHoverCell={onHoverCell}
        />
      </SceneShell>

      <div className="absolute bottom-3 right-3 text-[9px] font-mono tracking-wider text-content-muted bg-surface/85 px-2.5 py-1 rounded border border-hairline pointer-events-none backdrop-blur-md">
        BAR HEIGHT = TOPIC AFFINITY // ROTATE & ZOOM TO EXPLORE
      </div>
    </div>
  );
}
