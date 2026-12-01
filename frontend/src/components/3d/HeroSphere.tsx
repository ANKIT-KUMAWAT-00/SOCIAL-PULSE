"use client";

import React, { useRef, useMemo, useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Float, Html } from "@react-three/drei";
import { useReducedMotion } from "framer-motion";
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

// Module-level scratch objects: ZERO allocations in useFrame
const _tempVec = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _upVec = new THREE.Vector3(0, 1, 0);
const _dirVec = new THREE.Vector3();
const _midVec = new THREE.Vector3();

const FRESNEL_VERT = `
  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDirW = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRESNEL_FRAG = `
  uniform vec3 uRimColor;
  uniform float uPower;
  uniform float uIntensity;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  void main() {
    float ndotv = clamp(dot(normalize(vNormalW), normalize(vViewDirW)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, uPower) * uIntensity;
    gl_FragColor = vec4(uRimColor, clamp(fresnel, 0.0, 0.65));
  }
`;

function ScrollCameraRig({ scrollProgressRef }: { scrollProgressRef: React.MutableRefObject<number> }) {
  const { camera } = useThree();

  // Smooth scroll-driven 3D camera path through the hero community scene
  const { posCurve, lookCurve } = useMemo(() => {
    return {
      posCurve: new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.4, 8.8),
        new THREE.Vector3(2.4, 1.1, 6.2),
        new THREE.Vector3(0.4, 0.2, 4.1),
        new THREE.Vector3(-2.6, -0.6, 6.4),
      ]),
      lookCurve: new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.3, 0.1, 0),
        new THREE.Vector3(0, 0, -0.4),
        new THREE.Vector3(-0.3, -0.1, 0),
      ]),
    };
  }, []);

  useFrame((_, delta) => {
    const t = Math.max(0, Math.min(1, scrollProgressRef.current));
    posCurve.getPoint(t, _camTarget);
    lookCurve.getPoint(t, _lookTarget);
    const alpha = Math.min(1, delta * 5.5);
    camera.position.lerp(_camTarget, alpha);
    camera.lookAt(_lookTarget);
  });

  return null;
}

function CommunityGlobe({ reduceMotion }: { reduceMotion: boolean }) {
  const groupRef = useRef<THREE.Group>(null!);
  const nodesInstancedRef = useRef<THREE.InstancedMesh>(null!);
  const edgesInstancedRef = useRef<THREE.InstancedMesh>(null!);
  const pulsesInstancedRef = useRef<THREE.InstancedMesh>(null!);
  const pointerPos = useRef({ x: 0, y: 0 });

  const {
    nodes,
    edgeSegments,
    pulses,
    anchors,
    fresnelUniforms,
  } = useMemo(() => {
    const count = 180;
    const lobeCenters = [
      new THREE.Vector3(0.85, 0.55, 0.35).normalize(),
      new THREE.Vector3(-0.75, 0.4, 0.55).normalize(),
      new THREE.Vector3(0.2, -0.85, 0.45).normalize(),
      new THREE.Vector3(-0.45, -0.5, -0.75).normalize(),
      new THREE.Vector3(0.45, 0.2, -0.85).normalize(),
    ];

    const radius = 3.15;
    const nodeList: { pos: THREE.Vector3; comm: number; color: THREE.Color; scale: number }[] = [];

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
      const r = radius + Math.sin(i * 0.5) * 0.14;
      const finalVec = blended.multiplyScalar(r);
      nodeList.push({
        pos: finalVec,
        comm,
        color: new THREE.Color(REALISM_COMMUNITIES[comm].color),
        scale: 0.045 + ((i * 7) % 5) * 0.012,
      });
    }

    // Build curved arc segments for InstancedMesh
    const segs: { a: THREE.Vector3; b: THREE.Vector3; color: THREE.Color }[] = [];
    const pulseList: ArcPulse[] = [];

    for (let i = 0; i < count; i += 3) {
      for (let j = i + 1; j < count; j += 5) {
        const dist = nodeList[i].pos.distanceTo(nodeList[j].pos);
        const sameComm = nodeList[i].comm === nodeList[j].comm;
        if (dist > 1.25 && dist < 3.1 && (sameComm || (i + j) % 9 === 0)) {
          const mid = new THREE.Vector3()
            .addVectors(nodeList[i].pos, nodeList[j].pos)
            .multiplyScalar(0.5);
          const lift = mid.clone().normalize().multiplyScalar(radius * 1.15);
          const curve = new THREE.CatmullRomCurve3([nodeList[i].pos, lift, nodeList[j].pos]);
          const sampled = curve.getPoints(6);
          const c1 = nodeList[i].color;
          const c2 = nodeList[j].color;

          for (let s = 0; s < sampled.length - 1; s++) {
            const blend = c1.clone().lerp(c2, s / sampled.length);
            segs.push({ a: sampled[s], b: sampled[s + 1], color: blend });
          }

          if (pulseList.length < 48) {
            pulseList.push({
              curve,
              speed: 0.16 + ((i * 3 + j) % 7) * 0.03,
              offset: ((i + j) % 19) / 19,
              color: sameComm ? c1 : new THREE.Color("#E8EEF6"),
            });
          }
        }
      }
    }

    const anchorList = lobeCenters.map((dir, idx) => ({
      pos: dir.clone().multiplyScalar(radius + 0.72),
      label: REALISM_COMMUNITIES[idx].label,
      color: REALISM_COMMUNITIES[idx].color,
    }));

    return {
      nodes: nodeList,
      edgeSegments: segs,
      pulses: pulseList,
      anchors: anchorList,
      fresnelUniforms: {
        uRimColor: { value: new THREE.Color("#4FA3E0") },
        uPower: { value: 2.8 },
        uIntensity: { value: 1.05 },
      },
    };
  }, []);

  // Populate static node and curved edge instances once
  useEffect(() => {
    if (nodesInstancedRef.current) {
      nodes.forEach((n, i) => {
        _dummy.position.copy(n.pos);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(n.scale);
        _dummy.updateMatrix();
        nodesInstancedRef.current.setMatrixAt(i, _dummy.matrix);
        nodesInstancedRef.current.setColorAt(i, n.color);
      });
      nodesInstancedRef.current.instanceMatrix.needsUpdate = true;
      if (nodesInstancedRef.current.instanceColor) {
        nodesInstancedRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (edgesInstancedRef.current) {
      edgeSegments.forEach((seg, i) => {
        _midVec.addVectors(seg.a, seg.b).multiplyScalar(0.5);
        _dirVec.subVectors(seg.b, seg.a);
        const len = _dirVec.length();
        _dummy.position.copy(_midVec);
        _dummy.quaternion.setFromUnitVectors(_upVec, _dirVec.normalize());
        _dummy.scale.set(0.011, len, 0.011);
        _dummy.updateMatrix();
        edgesInstancedRef.current.setMatrixAt(i, _dummy.matrix);
        edgesInstancedRef.current.setColorAt(i, seg.color);
      });
      edgesInstancedRef.current.instanceMatrix.needsUpdate = true;
      if (edgesInstancedRef.current.instanceColor) {
        edgesInstancedRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (pulsesInstancedRef.current) {
      pulses.forEach((p, i) => {
        pulsesInstancedRef.current.setColorAt(i, p.color);
      });
      if (pulsesInstancedRef.current.instanceColor) {
        pulsesInstancedRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [nodes, edgeSegments, pulses]);

  // Smooth mouse parallax listener
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      pointerPos.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerPos.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMouseMove);
  }, []);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();

    if (groupRef.current) {
      const idleY = reduceMotion ? 0.3 : t * 0.08;
      const idleX = reduceMotion ? 0.05 : Math.sin(t * 0.06) * 0.06;
      const px = reduceMotion ? 0 : pointerPos.current.x * 0.22;
      const py = reduceMotion ? 0 : pointerPos.current.y * 0.18;
      groupRef.current.rotation.y = idleY + px;
      groupRef.current.rotation.x = idleX - py;
    }

    if (pulsesInstancedRef.current && pulses.length > 0) {
      const timeVal = reduceMotion ? 0.2 : t;
      for (let i = 0; i < pulses.length; i++) {
        const pulse = pulses[i];
        const progress = (pulse.offset + timeVal * pulse.speed) % 1.0;
        pulse.curve.getPoint(progress, _tempVec);
        _dummy.position.copy(_tempVec);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(0.048);
        _dummy.updateMatrix();
        pulsesInstancedRef.current.setMatrixAt(i, _dummy.matrix);
      }
      pulsesInstancedRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef}>
      {/* Core Globe with Physical Clearcoat */}
      <mesh>
        <sphereGeometry args={[3.04, 48, 48]} />
        <meshPhysicalMaterial
          color="#090D14"
          roughness={0.28}
          metalness={0.18}
          clearcoat={0.85}
          clearcoatRoughness={0.18}
          ior={1.45}
          transparent
          opacity={0.88}
        />
      </mesh>

      {/* Fresnel Rim Shader Halo */}
      <mesh>
        <sphereGeometry args={[3.14, 48, 48]} />
        <shaderMaterial
          vertexShader={FRESNEL_VERT}
          fragmentShader={FRESNEL_FRAG}
          uniforms={fresnelUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Instanced Surface Community Nodes */}
      <instancedMesh ref={nodesInstancedRef} args={[undefined, undefined, nodes.length]}>
        <sphereGeometry args={[1, 12, 12]} />
        <meshPhysicalMaterial roughness={0.25} metalness={0.15} clearcoat={0.8} />
      </instancedMesh>

      {/* Instanced Curved Edge Arcs */}
      <instancedMesh ref={edgesInstancedRef} args={[undefined, undefined, edgeSegments.length]}>
        <cylinderGeometry args={[1, 1, 1, 5]} />
        <meshBasicMaterial transparent opacity={0.32} />
      </instancedMesh>

      {/* Instanced Data Pulses */}
      <instancedMesh ref={pulsesInstancedRef} args={[undefined, undefined, pulses.length]}>
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial />
      </instancedMesh>

      {/* Minimalistic Topic Labels */}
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
            <span className="font-mono text-[9px] tracking-[0.18em] text-content uppercase">
              {anchor.label}
            </span>
          </div>
        </Html>
      ))}
    </group>
  );
}

export function HeroSphere({
  className = "w-full h-full",
  scrollProgress = 0,
}: {
  className?: string;
  scrollProgress?: number;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const scrollProgressRef = useRef(scrollProgress);

  useEffect(() => {
    scrollProgressRef.current = scrollProgress;
  }, [scrollProgress]);

  return (
    <div className={`relative cursor-grab active:cursor-grabbing ${className}`}>
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            "radial-gradient(circle at 42% 42%, rgba(79, 163, 224, 0.11) 0%, transparent 58%), radial-gradient(circle at 65% 65%, rgba(217, 108, 117, 0.08) 0%, transparent 58%)",
        }}
      />
      <SceneShell
        className="relative z-10 w-full h-full rounded-xl"
        camera={{ position: [0, 0.4, 8.8], fov: 42 }}
        background="#07090D"
        enableFog={true}
        fogRange={[10, 32]}
        shadowY={-3.9}
      >
        <ScrollCameraRig scrollProgressRef={scrollProgressRef} />
        <Float
          speed={reduceMotion ? 0 : 1.0}
          rotationIntensity={reduceMotion ? 0 : 0.1}
          floatIntensity={reduceMotion ? 0 : 0.22}
        >
          <CommunityGlobe reduceMotion={reduceMotion} />
        </Float>
      </SceneShell>
    </div>
  );
}
