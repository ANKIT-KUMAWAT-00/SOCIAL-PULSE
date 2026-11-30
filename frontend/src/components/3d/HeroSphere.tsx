"use client";

import React, { useRef, useMemo, useState, useEffect } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, Html } from "@react-three/drei";
import * as THREE from "three";
import { SceneShell } from "./SceneShell";

const REALISM_COMMUNITIES = [
  { color: "#4FA3E0", label: "AI & NEURAL ARCHITECTURES" },
  { color: "#E8A33D", label: "CLOUD & DISTRIBUTED SYSTEMS" },
  { color: "#4DB6A0", label: "ZK CRYPTOGRAPHY & CONSENSUS" },
  { color: "#D96C75", label: "BIOHACKING & LONGEVITY" },
  { color: "#9B8AE0", label: "REAL-TIME 3D SIMULATION" },
];

interface ArcPulse {
  curve: THREE.CatmullRomCurve3;
  speed: number;
  offset: number;
  color: THREE.Color;
}

// Reusable math objects to eliminate useFrame allocations
const _tempVec = new THREE.Vector3();
const _mouseTarget = new THREE.Vector2(0, 0);

function CommunityGlobe() {
  const groupRef = useRef<THREE.Group>(null!);
  const pulsesPointsRef = useRef<THREE.Points>(null!);
  const pointerPos = useRef({ x: 0, y: 0 });

  // Generate clustered nodes and curved arcs
  const {
    nodePositions,
    nodeColors,
    arcLinePositions,
    arcLineColors,
    pulses,
    pulsePositions,
    pulseColors,
    anchors,
  } = useMemo(() => {
    const count = 240;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);

    const lobeCenters = [
      new THREE.Vector3(0.85, 0.55, 0.35).normalize(),
      new THREE.Vector3(-0.75, 0.4, 0.55).normalize(),
      new THREE.Vector3(0.2, -0.85, 0.45).normalize(),
      new THREE.Vector3(-0.45, -0.5, -0.75).normalize(),
      new THREE.Vector3(0.45, 0.2, -0.85).normalize(),
    ];

    const radius = 3.2;
    const nodes: { pos: THREE.Vector3; comm: number }[] = [];

    for (let i = 0; i < count; i++) {
      const comm = i % REALISM_COMMUNITIES.length;
      const center = lobeCenters[comm];

      const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
      const theta = Math.PI * (1 + 5 ** 0.5) * i;
      const raw = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta),
        Math.sin(phi) * Math.sin(theta),
        Math.cos(phi)
      );

      const blended = raw.lerp(center, 0.38).normalize();
      const r = radius + Math.sin(i * 0.5) * 0.15;
      const finalVec = blended.multiplyScalar(r);

      pos[i * 3] = finalVec.x;
      pos[i * 3 + 1] = finalVec.y;
      pos[i * 3 + 2] = finalVec.z;

      const c = new THREE.Color(REALISM_COMMUNITIES[comm].color);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;

      nodes.push({ pos: finalVec, comm });
    }

    // Curved edge arcs
    const arcPoints: number[] = [];
    const arcCols: number[] = [];
    const pulseList: ArcPulse[] = [];

    for (let i = 0; i < count; i += 3) {
      for (let j = i + 1; j < count; j += 4) {
        const dist = nodes[i].pos.distanceTo(nodes[j].pos);
        const sameComm = nodes[i].comm === nodes[j].comm;
        if (dist > 1.2 && dist < 3.2 && (sameComm || (i + j) % 11 === 0)) {
          // Compute mid-arc control point lifted outward from sphere center
          const mid = new THREE.Vector3()
            .addVectors(nodes[i].pos, nodes[j].pos)
            .multiplyScalar(0.5);
          const lift = mid.clone().normalize().multiplyScalar(radius * 1.12);
          const curve = new THREE.CatmullRomCurve3([nodes[i].pos, lift, nodes[j].pos]);

          const sampled = curve.getPoints(12);
          const c1 = new THREE.Color(REALISM_COMMUNITIES[nodes[i].comm].color);
          const c2 = new THREE.Color(REALISM_COMMUNITIES[nodes[j].comm].color);

          for (let s = 0; s < sampled.length - 1; s++) {
            arcPoints.push(sampled[s].x, sampled[s].y, sampled[s].z);
            arcPoints.push(sampled[s + 1].x, sampled[s + 1].y, sampled[s + 1].z);

            const t = s / sampled.length;
            const rc = c1.r * (1 - t) + c2.r * t;
            const gc = c1.g * (1 - t) + c2.g * t;
            const bc = c1.b * (1 - t) + c2.b * t;
            arcCols.push(rc * 0.4, gc * 0.4, bc * 0.4);
            arcCols.push(rc * 0.4, gc * 0.4, bc * 0.4);
          }

          if (pulseList.length < 45) {
            pulseList.push({
              curve,
              speed: 0.18 + ((i * 3 + j) % 7) * 0.03,
              offset: ((i + j) % 19) / 19,
              color: sameComm ? c1 : new THREE.Color("#E8EEF6"),
            });
          }
        }
      }
    }

    const pPos = new Float32Array(pulseList.length * 3);
    const pCol = new Float32Array(pulseList.length * 3);
    pulseList.forEach((pulse, idx) => {
      const p = pulse.curve.getPoint(pulse.offset);
      pPos[idx * 3] = p.x;
      pPos[idx * 3 + 1] = p.y;
      pPos[idx * 3 + 2] = p.z;
      pCol[idx * 3] = pulse.color.r;
      pCol[idx * 3 + 1] = pulse.color.g;
      pCol[idx * 3 + 2] = pulse.color.b;
    });

    const anchorList = lobeCenters.map((dir, idx) => ({
      pos: dir.clone().multiplyScalar(radius + 0.7),
      label: REALISM_COMMUNITIES[idx].label,
      color: REALISM_COMMUNITIES[idx].color,
    }));

    return {
      nodePositions: pos,
      nodeColors: col,
      arcLinePositions: new Float32Array(arcPoints),
      arcLineColors: new Float32Array(arcCols),
      pulses: pulseList,
      pulsePositions: pPos,
      pulseColors: pCol,
      anchors: anchorList,
    };
  }, []);

  // Track window mouse for smooth parallax
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      pointerPos.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerPos.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("mousemove", onMouseMove);
    return () => window.removeEventListener("mousemove", onMouseMove);
  }, []);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();

    // Slow idle rotation + damped mouse parallax
    if (groupRef.current) {
      groupRef.current.rotation.y = t * 0.08 + pointerPos.current.x * 0.25;
      groupRef.current.rotation.x = Math.sin(t * 0.05) * 0.06 - pointerPos.current.y * 0.2;
    }

    // Animate data pulses along curved arcs without creating new objects
    if (pulsesPointsRef.current) {
      const attr = pulsesPointsRef.current.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;

      for (let i = 0; i < pulses.length; i++) {
        const pulse = pulses[i];
        const progress = (pulse.offset + t * pulse.speed) % 1.0;
        pulse.curve.getPoint(progress, _tempVec);
        arr[i * 3] = _tempVec.x;
        arr[i * 3 + 1] = _tempVec.y;
        arr[i * 3 + 2] = _tempVec.z;
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef}>
      {/* Fresnel Rim Globe with Clearcoat Physical Material */}
      <mesh>
        <sphereGeometry args={[3.08, 48, 48]} />
        <meshPhysicalMaterial
          color="#07090D"
          roughness={0.25}
          metalness={0.15}
          clearcoat={0.8}
          clearcoatRoughness={0.2}
          transmission={0.45}
          ior={1.35}
          transparent
          opacity={0.7}
        />
      </mesh>

      {/* Outer subtle Fresnel glass halo */}
      <mesh>
        <sphereGeometry args={[3.25, 32, 32]} />
        <meshPhysicalMaterial
          color="#4FA3E0"
          roughness={0.4}
          metalness={0.1}
          clearcoat={1.0}
          transparent
          opacity={0.06}
          side={THREE.BackSide}
        />
      </mesh>

      {/* Nodes on surface */}
      <points>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={nodePositions.length / 3}
            array={nodePositions}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-color"
            count={nodeColors.length / 3}
            array={nodeColors}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.09}
          vertexColors
          transparent
          opacity={0.92}
        />
      </points>

      {/* Curved Edge Arcs */}
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={arcLinePositions.length / 3}
            array={arcLinePositions}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-color"
            count={arcLineColors.length / 3}
            array={arcLineColors}
            itemSize={3}
          />
        </bufferGeometry>
        <lineBasicMaterial
          vertexColors
          transparent
          opacity={0.3}
        />
      </lineSegments>

      {/* Data Signal Pulses traveling along arcs */}
      <points ref={pulsesPointsRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={pulsePositions.length / 3}
            array={pulsePositions}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-color"
            count={pulseColors.length / 3}
            array={pulseColors}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.15}
          vertexColors
          transparent
          opacity={0.95}
        />
      </points>

      {/* Minimalistic floating topic indicators */}
      {anchors.map((anchor, idx) => (
        <Html
          key={idx}
          position={[anchor.pos.x, anchor.pos.y, anchor.pos.z]}
          center
          distanceFactor={10}
        >
          <div className="pointer-events-none select-none flex items-center gap-1.5 px-2.5 py-1 bg-surface/90 border border-hairline backdrop-blur-md rounded shadow-glass whitespace-nowrap">
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: anchor.color }}
            />
            <span className="font-mono text-[9px] tracking-[0.2em] text-content uppercase">
              {anchor.label}
            </span>
          </div>
        </Html>
      ))}
    </group>
  );
}

export function HeroSphere({ className = "w-full h-full" }: { className?: string }) {
  return (
    <div className={`relative cursor-grab active:cursor-grabbing ${className}`}>
      {/* Calibrated specular backlights */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            "radial-gradient(circle at 40% 40%, rgba(79, 163, 224, 0.12) 0%, transparent 60%), radial-gradient(circle at 65% 65%, rgba(217, 108, 117, 0.1) 0%, transparent 60%)",
        }}
      />
      <SceneShell
        className="relative z-10 w-full h-full"
        camera={{ position: [0, 0, 8.5], fov: 42 }}
        background="#07090D"
        enableFog={true}
      >
        <Float speed={1.0} rotationIntensity={0.12} floatIntensity={0.25}>
          <CommunityGlobe />
        </Float>
      </SceneShell>
    </div>
  );
}
