"use client";

import React, { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { NetworkNode, NetworkEdge, Community } from "@/types";
import { SceneShell } from "./SceneShell";
import {
  Search,
  Eye,
  EyeOff,
  RotateCcw,
  ChevronDown,
  Users,
  Layers,
  X,
} from "lucide-react";

interface NetworkGraph3DProps {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  communities: Community[];
  onSelectNode?: (node: NetworkNode | null) => void;
  selectedCommunity?: number | null;
  onSelectCommunity?: (communityId: number | null) => void;
  initialCommunityFilter?: number | null;
}

// Module-level scratch objects: ZERO allocations inside useFrame
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _vecA = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

interface EdgeSegmentMeta {
  edgeIdx: number;
  srcId: string;
  tgtId: string;
  srcComm: number;
  tgtComm: number;
  isBridge: boolean;
  mid: THREE.Vector3;
  quat: THREE.Quaternion;
  len: number;
  baseColor: THREE.Color;
}

interface CommunityConstellation {
  id: number;
  name: string;
  color: string;
  memberCount: number;
  center: THREE.Vector3;
  radius: number;
  topTopics: { topic_id: number; name: string; affinity: number }[];
  tiltX: number;
  tiltZ: number;
}

/**
 * Computes a clean, spatially separated 3D constellation layout so distinct communities
 * form glowing 3D clusters orbiting in space rather than collapsing onto (0, 0, 0).
 */
function buildConstellationLayout(
  nodes: NetworkNode[],
  communities: Community[]
): {
  nodePositions: Map<string, THREE.Vector3>;
  constellations: CommunityConstellation[];
} {
  const commMetaMap = new Map<number, Community>();
  communities.forEach((c) => commMetaMap.set(c.community_label_id, c));

  const byComm = new Map<number, NetworkNode[]>();
  nodes.forEach((n) => {
    const cid = n.community_id ?? 0;
    if (!byComm.has(cid)) byComm.set(cid, []);
    byComm.get(cid)!.push(n);
  });

  // Sort communities largest-first so prominent constellations occupy focal inner/mid shells
  const orderedComms = Array.from(byComm.entries()).sort(
    (a, b) => b[1].length - a[1].length
  );

  const nodePositions = new Map<string, THREE.Vector3>();
  const constellations: CommunityConstellation[] = [];
  const totalComms = Math.max(1, orderedComms.length);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  orderedComms.forEach(([cid, members], rankIdx) => {
    const meta = commMetaMap.get(cid);
    const name = meta?.name || members[0]?.community_name || `Cluster #${cid + 1}`;
    const color = meta?.color || members[0]?.color || "#4FA3E0";

    // Spherical Fibonacci distribution compact enough that all 80+ communities fill viewport edge-to-edge
    let center = new THREE.Vector3(0, 0, 0);
    if (totalComms > 1) {
      const yNorm = 1 - (rankIdx / Math.max(1, totalComms - 1)) * 2;
      const rPlane = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const theta = goldenAngle * rankIdx;
      const shellRadius = 8.2 + Math.min(11.5, rankIdx * 0.24);
      center = new THREE.Vector3(
        Math.cos(theta) * rPlane * shellRadius * 1.25,
        yNorm * shellRadius * 0.78,
        Math.sin(theta) * rPlane * shellRadius * 1.1
      );
    }

    // Center existing local spring offsets around cluster's local centroid, then scatter cleanly if degenerate
    const localCenter = new THREE.Vector3();
    members.forEach((m) => localCenter.add(new THREE.Vector3(m.x, m.y, m.z)));
    localCenter.divideScalar(Math.max(1, members.length));

    let maxLocalDist = 0;
    const rawOffsets = members.map((m) => {
      const v = new THREE.Vector3(
        m.x - localCenter.x,
        m.y - localCenter.y,
        m.z - localCenter.z
      );
      if (v.length() > maxLocalDist) maxLocalDist = v.length();
      return v;
    });

    const clusterRadius = Math.max(2.1, Math.min(5.6, 1.5 + Math.sqrt(members.length) * 0.72));

    members.forEach((m, i) => {
      let offset: THREE.Vector3;
      if (members.length === 1) {
        offset = new THREE.Vector3(0, 0, 0);
      } else if (maxLocalDist > 0.5) {
        offset = rawOffsets[i].clone().multiplyScalar((clusterRadius * 0.78) / maxLocalDist);
      } else {
        // Fallback deterministic spherical distribution inside cluster
        const ny = 1 - (i / Math.max(1, members.length - 1)) * 2;
        const nr = Math.sqrt(Math.max(0, 1 - ny * ny));
        const nt = goldenAngle * (i + 1);
        const dist = clusterRadius * (0.45 + ((i % 5) / 5) * 0.45);
        offset = new THREE.Vector3(Math.cos(nt) * nr * dist, ny * dist, Math.sin(nt) * nr * dist);
      }
      nodePositions.set(m.id, center.clone().add(offset));
    });

    constellations.push({
      id: cid,
      name,
      color,
      memberCount: members.length,
      center,
      radius: clusterRadius,
      topTopics: meta?.top_discussed_topics || [],
      tiltX: 0.45 + (rankIdx % 5) * 0.22,
      tiltZ: 0.25 + (rankIdx % 3) * 0.3,
    });
  });

  return { nodePositions, constellations };
}

function GraphWorld({
  nodes,
  edges,
  nodePositions,
  constellations,
  selectedCommunity,
  onSelectCommunity,
  searchQuery,
  hoveredNodeId,
  setHoveredNodeId,
  selectedNode,
  setSelectedNode,
  resetSignal,
  showPopups,
}: {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  nodePositions: Map<string, THREE.Vector3>;
  constellations: CommunityConstellation[];
  selectedCommunity: number | null;
  onSelectCommunity: (id: number | null) => void;
  searchQuery: string;
  hoveredNodeId: string | null;
  setHoveredNodeId: (id: string | null) => void;
  selectedNode: NetworkNode | null;
  setSelectedNode: (node: NetworkNode | null) => void;
  resetSignal: number;
  showPopups: boolean;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null!);
  const instancedNodesRef = useRef<THREE.InstancedMesh>(null!);
  const instancedEdgesRef = useRef<THREE.InstancedMesh>(null!);
  const instancedPulsesRef = useRef<THREE.InstancedMesh>(null!);
  const clusterRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const commLabelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const nodeLabelRefs = useRef<(HTMLDivElement | null)[]>([]);

  const targetCamPos = useRef<THREE.Vector3 | null>(null);
  const targetControlTarget = useRef<THREE.Vector3 | null>(null);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const adjacency = useMemo(() => {
    const adj = new Map<string, Set<string>>();
    nodes.forEach((n) => adj.set(n.id, new Set()));
    edges.forEach((e) => {
      adj.get(e.source)?.add(e.target);
      adj.get(e.target)?.add(e.source);
    });
    return adj;
  }, [nodes, edges]);

  // Show floating real-name badges across major communities (up to 28 visible in huge graph)
  const popupConstellations = useMemo(() => {
    const major = constellations.slice(0, 28);
    if (
      selectedCommunity !== null &&
      !major.some((c) => c.id === selectedCommunity)
    ) {
      const sel = constellations.find((c) => c.id === selectedCommunity);
      if (sel) major.push(sel);
    }
    return major;
  }, [constellations, selectedCommunity]);

  // Show @username badges for top hubs or active community members
  const visibleNodeLabels = useMemo(() => {
    const pool =
      selectedCommunity !== null
        ? nodes.filter((n) => n.community_id === selectedCommunity)
        : nodes;
    return [...pool]
      .sort((a, b) => (b.pagerank || 0) - (a.pagerank || 0))
      .slice(0, selectedCommunity !== null ? 10 : 8)
      .map((node) => {
        const p = nodePositions.get(node.id) || new THREE.Vector3();
        return {
          node,
          worldPos: new THREE.Vector3(p.x, p.y + 0.9, p.z),
        };
      });
  }, [nodes, nodePositions, selectedCommunity]);

  // Curved 3D volumetric pipeline segments (all real edges + cross-community shared-topic bridge arcs) + animated flow pulses
  const { edgeSegments, pulseCurves } = useMemo(() => {
    const segs: EdgeSegmentMeta[] = [];
    const pulses: {
      curve: THREE.CatmullRomCurve3;
      speed: number;
      offset: number;
      color: THREE.Color;
      srcId: string;
      tgtId: string;
      srcComm: number;
      tgtComm: number;
    }[] = [];

    // Combine real interaction edges + cross-community shared-topic hub pipelines so all constellations interconnect visibly
    const combinedEdges: { source: string; target: string; isTopicBridge?: boolean }[] = edges.map((e) => ({
      source: e.source,
      target: e.target,
    }));

    const topicHubs = new Map<string, NetworkNode[]>();
    const bestNodePerComm = new Map<number, NetworkNode>();
    nodes.forEach((n) => {
      const cur = bestNodePerComm.get(n.community_id);
      if (!cur || (n.pagerank || 0) > (cur.pagerank || 0)) {
        bestNodePerComm.set(n.community_id, n);
      }
    });
    bestNodePerComm.forEach((hub) => {
      const topicKey = hub.primary_topic || "General";
      if (!topicHubs.has(topicKey)) topicHubs.set(topicKey, []);
      topicHubs.get(topicKey)!.push(hub);
    });
    topicHubs.forEach((hubList) => {
      for (let i = 0; i < hubList.length - 1; i++) {
        const a = hubList[i];
        const b = hubList[i + 1];
        combinedEdges.push({ source: a.id, target: b.id, isTopicBridge: true });
        if (i + 2 < hubList.length && i % 2 === 0) {
          combinedEdges.push({ source: a.id, target: hubList[i + 2].id, isTopicBridge: true });
        }
      }
    });

    const stepsPerEdge = combinedEdges.length > 900 ? 3 : 5;

    combinedEdges.forEach((e, idx) => {
      const src = nodeMap.get(e.source);
      const tgt = nodeMap.get(e.target);
      const p1 = nodePositions.get(e.source);
      const p2 = nodePositions.get(e.target);
      if (!src || !tgt || !p1 || !p2) return;

      const isBridge = src.community_id !== tgt.community_id || Boolean(e.isTopicBridge);
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      const dist = p1.distanceTo(p2);
      mid.y += dist * (isBridge ? 0.22 : 0.16);

      const curve = new THREE.CatmullRomCurve3([p1.clone(), mid, p2.clone()]);
      const pts = curve.getPoints(stepsPerEdge);
      const c1 = new THREE.Color(src.color);
      const c2 = new THREE.Color(tgt.color);

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const segMid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = Math.max(0.001, dir.length());
        const quat = new THREE.Quaternion().setFromUnitVectors(_up, dir.normalize());
        const baseColor = isBridge
          ? c1.clone().lerp(new THREE.Color("#4FA3E0"), 0.45).lerp(c2, i / pts.length)
          : c1.clone().lerp(c2, i / pts.length);

        segs.push({
          edgeIdx: idx,
          srcId: src.id,
          tgtId: tgt.id,
          srcComm: src.community_id,
          tgtComm: tgt.community_id,
          isBridge,
          mid: segMid,
          quat,
          len,
          baseColor,
        });
      }

      if (pulses.length < 240) {
        pulses.push({
          curve,
          speed: (isBridge ? 0.26 : 0.2) + (idx % 6) * 0.035,
          offset: (idx % 19) / 19,
          color: isBridge ? new THREE.Color("#E8EEF6") : c1.clone().lerp(new THREE.Color("#FFFFFF"), 0.4),
          srcId: src.id,
          tgtId: tgt.id,
          srcComm: src.community_id,
          tgtComm: tgt.community_id,
        });
      }
    });

    return { edgeSegments: segs, pulseCurves: pulses };
  }, [edges, nodes, nodeMap, nodePositions]);

  // Smooth camera fly-to when community filter changes or resetSignal increments
  useEffect(() => {
    if (selectedCommunity === null) return;
    const c = constellations.find((x) => x.id === selectedCommunity);
    if (c) {
      targetControlTarget.current = c.center.clone();
      const offsetDist = Math.max(12, c.radius * 3.1);
      targetCamPos.current = c.center
        .clone()
        .add(new THREE.Vector3(offsetDist * 0.45, offsetDist * 0.35, offsetDist));
    }
  }, [selectedCommunity, constellations]);

  useEffect(() => {
    if (resetSignal > 0) {
      targetCamPos.current = new THREE.Vector3(0, 7, 29);
      targetControlTarget.current = new THREE.Vector3(0, 0, 0);
    }
  }, [resetSignal]);

  // Update instanced nodes, luminous curved pipelines, and pulses
  useEffect(() => {
    const hoveredNeighbors = hoveredNodeId ? adjacency.get(hoveredNodeId) : null;

    if (instancedNodesRef.current) {
      const mesh = instancedNodesRef.current;
      nodes.forEach((node, i) => {
        const pos = nodePositions.get(node.id) || new THREE.Vector3();
        _dummy.position.copy(pos);
        _dummy.rotation.set(0, 0, 0);
        const pr = node.pagerank || 0.01;
        const baseScale = 0.34 + Math.min(pr * 18, 1.35);
        _dummy.scale.setScalar(baseScale);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);

        _color.set(node.color);
        const isFilteredOut = selectedCommunity !== null && node.community_id !== selectedCommunity;
        const isSearchMatch =
          !searchQuery ||
          node.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
          node.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
          node.community_name.toLowerCase().includes(searchQuery.toLowerCase());

        if (isFilteredOut || !isSearchMatch) {
          _color.multiplyScalar(0.08);
        } else if (hoveredNodeId) {
          const isSelf = node.id === hoveredNodeId;
          const isNeighbor = hoveredNeighbors?.has(node.id);
          if (!isSelf && !isNeighbor) {
            _color.multiplyScalar(0.14);
          } else if (isSelf) {
            _color.lerp(new THREE.Color("#FFFFFF"), 0.35);
          }
        }
        mesh.setColorAt(i, _color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    if (instancedEdgesRef.current) {
      const edgeMesh = instancedEdgesRef.current;
      edgeSegments.forEach((seg, i) => {
        const touchesSelected =
          selectedCommunity === null ||
          seg.srcComm === selectedCommunity ||
          seg.tgtComm === selectedCommunity;
        const insideSelected =
          selectedCommunity === null ||
          (seg.srcComm === selectedCommunity && seg.tgtComm === selectedCommunity);
        const isIncident = hoveredNodeId
          ? seg.srcId === hoveredNodeId || seg.tgtId === hoveredNodeId
          : false;

        const baseThickness = seg.isBridge ? 0.068 : 0.048;
        const thickness = isIncident
          ? 0.095
          : insideSelected
          ? baseThickness
          : touchesSelected
          ? 0.042
          : 0.014;

        _dummy.position.copy(seg.mid);
        _dummy.quaternion.copy(seg.quat);
        _dummy.scale.set(thickness, seg.len, thickness);
        _dummy.updateMatrix();
        edgeMesh.setMatrixAt(i, _dummy.matrix);

        _color.copy(seg.baseColor);
        if (!touchesSelected) {
          _color.multiplyScalar(0.05);
        } else if (hoveredNodeId) {
          if (isIncident) {
            _color.lerp(new THREE.Color("#FFFFFF"), 0.5);
          } else {
            _color.multiplyScalar(0.12);
          }
        } else if (seg.isBridge) {
          _color.multiplyScalar(0.92);
        } else {
          _color.multiplyScalar(insideSelected ? 0.78 : 0.38);
        }
        edgeMesh.setColorAt(i, _color);
      });
      edgeMesh.instanceMatrix.needsUpdate = true;
      if (edgeMesh.instanceColor) edgeMesh.instanceColor.needsUpdate = true;
    }

    if (instancedPulsesRef.current) {
      const pulseMesh = instancedPulsesRef.current;
      pulseCurves.forEach((p, i) => {
        _color.copy(p.color);
        const commMatch =
          selectedCommunity === null ||
          p.srcComm === selectedCommunity ||
          p.tgtComm === selectedCommunity;
        if (!commMatch) {
          _color.multiplyScalar(0.06);
        } else if (hoveredNodeId && p.srcId !== hoveredNodeId && p.tgtId !== hoveredNodeId) {
          _color.multiplyScalar(0.12);
        }
        pulseMesh.setColorAt(i, _color);
      });
      if (pulseMesh.instanceColor) pulseMesh.instanceColor.needsUpdate = true;
    }
  }, [nodes, nodePositions, edgeSegments, pulseCurves, selectedCommunity, searchQuery, hoveredNodeId, adjacency]);

  const handleNodeClick = (e: any) => {
    e.stopPropagation();
    const instanceId = e.instanceId;
    if (instanceId !== undefined && instanceId < nodes.length) {
      const node = nodes[instanceId];
      setSelectedNode(node);
      const pos = nodePositions.get(node.id) || new THREE.Vector3();
      targetControlTarget.current = pos.clone();
      targetCamPos.current = pos.clone().add(new THREE.Vector3(0, 2.8, 10.5));
    }
  };

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();

    if (targetCamPos.current && targetControlTarget.current && controlsRef.current) {
      const alpha = Math.min(1, delta * 4.5);
      camera.position.lerp(targetCamPos.current, alpha);
      controlsRef.current.target.lerp(targetControlTarget.current, alpha);

      if (camera.position.distanceTo(targetCamPos.current) < 0.08) {
        targetCamPos.current = null;
        targetControlTarget.current = null;
      }
    }

    // Subtle rotation of 3D community orbital rings
    for (let i = 0; i < clusterRingRefs.current.length; i++) {
      const ring = clusterRingRefs.current[i];
      if (ring) {
        ring.rotation.z = t * 0.14 * (i % 2 === 0 ? 1 : -1);
      }
    }

    // Smooth distance-based opacity scaling on 3D community name popups
    for (let i = 0; i < popupConstellations.length; i++) {
      const el = commLabelRefs.current[i];
      if (!el) continue;
      const c = popupConstellations[i];
      const dist = camera.position.distanceTo(c.center);
      const isActive = selectedCommunity === c.id;
      const opacity = isActive ? 1.0 : Math.max(0.45, Math.min(1.0, 1.15 - (dist - 16) / 60));
      el.style.opacity = opacity.toFixed(2);
    }

    // Smooth fade on @username hub labels
    for (let i = 0; i < visibleNodeLabels.length; i++) {
      const el = nodeLabelRefs.current[i];
      if (!el) continue;
      const dist = camera.position.distanceTo(visibleNodeLabels[i].worldPos);
      const opacity = Math.max(0.25, Math.min(1.0, 1.0 - (dist - 14) / 42));
      el.style.opacity = opacity.toFixed(2);
    }

    // Animate data-flow pulses smoothly along curved pipelines
    if (instancedPulsesRef.current && pulseCurves.length > 0) {
      for (let i = 0; i < pulseCurves.length; i++) {
        const pulse = pulseCurves[i];
        const progress = (pulse.offset + t * pulse.speed) % 1.0;
        pulse.curve.getPoint(progress, _vecA);
        _dummy.position.copy(_vecA);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(0.15);
        _dummy.updateMatrix();
        instancedPulsesRef.current.setMatrixAt(i, _dummy.matrix);
      }
      instancedPulsesRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        enableDamping
        dampingFactor={0.06}
        autoRotate={selectedCommunity === null && !selectedNode && !hoveredNodeId}
        autoRotateSpeed={0.28}
        maxDistance={115}
        minDistance={3}
      />

      {/* Extra local key & fill lights for 3D specular highlights on nodes and pipelines */}
      <pointLight position={[0, 18, 12]} intensity={1.2} color="#4FA3E0" distance={90} />
      <pointLight position={[-18, -10, -14]} intensity={0.8} color="#4DB6A0" distance={85} />

      {/* 3D Translucent Community Spheres & Tilted Orbital Rings */}
      {constellations.map((c, idx) => {
        if (c.memberCount < 2) return null;
        const isDimmed = selectedCommunity !== null && c.id !== selectedCommunity;
        const isSelected = selectedCommunity === c.id;
        return (
          <group key={c.id} position={c.center}>
            <mesh>
              <sphereGeometry args={[c.radius, 24, 24]} />
              <meshPhysicalMaterial
                color={c.color}
                transparent
                opacity={isDimmed ? 0.015 : isSelected ? 0.11 : 0.055}
                roughness={0.5}
                metalness={0.15}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            {c.memberCount >= 4 && (
              <mesh
                ref={(el) => {
                  clusterRingRefs.current[idx] = el;
                }}
                rotation={[c.tiltX, 0, c.tiltZ]}
              >
                <torusGeometry args={[c.radius * 1.06, isSelected ? 0.065 : 0.035, 10, 56]} />
                <meshStandardMaterial
                  color={c.color}
                  emissive={c.color}
                  emissiveIntensity={isDimmed ? 0.05 : isSelected ? 1.1 : 0.45}
                  transparent
                  opacity={isDimmed ? 0.1 : isSelected ? 0.85 : 0.42}
                  roughness={0.3}
                />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Instanced 3D Sphere Nodes */}
      <instancedMesh
        ref={instancedNodesRef}
        args={[undefined, undefined, nodes.length]}
        onClick={handleNodeClick}
        onPointerMove={(e) => {
          e.stopPropagation();
          const id = e.instanceId;
          if (id !== undefined && id < nodes.length) {
            setHoveredNodeId(nodes[id].id);
          }
        }}
        onPointerOut={() => setHoveredNodeId(null)}
      >
        <sphereGeometry args={[1, 20, 20]} />
        <meshPhysicalMaterial
          roughness={0.22}
          metalness={0.22}
          clearcoat={0.85}
          clearcoatRoughness={0.18}
        />
      </instancedMesh>

      {/* Volumetric 3D Edge Pipelines */}
      {edgeSegments.length > 0 && (
        <instancedMesh ref={instancedEdgesRef} args={[undefined, undefined, edgeSegments.length]}>
          <cylinderGeometry args={[1, 1, 1, 6]} />
          <meshStandardMaterial
            transparent
            opacity={0.78}
            roughness={0.28}
            metalness={0.35}
          />
        </instancedMesh>
      )}

      {/* Luminous Streaming Flow Pulses */}
      {pulseCurves.length > 0 && (
        <instancedMesh ref={instancedPulsesRef} args={[undefined, undefined, pulseCurves.length]}>
          <sphereGeometry args={[1, 10, 10]} />
          <meshBasicMaterial />
        </instancedMesh>
      )}

      {/* Floating 3D Real Community Name Popups */}
      {showPopups &&
        popupConstellations.map((c, idx) => {
          const isSelected = selectedCommunity === c.id;
          const isDimmed = selectedCommunity !== null && !isSelected;
          return (
            <Html
              key={`comm-label-${c.id}`}
              position={[c.center.x, c.center.y + c.radius + 1.15, c.center.z]}
              center
              distanceFactor={26}
              zIndexRange={[20, 0]}
            >
              <button
                type="button"
                ref={(el) => {
                  commLabelRefs.current[idx] = el as unknown as HTMLDivElement;
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCommunity(isSelected ? null : c.id);
                }}
                className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-md border backdrop-blur-md whitespace-nowrap shadow-glass transition-all cursor-pointer ${
                  isSelected
                    ? "bg-ion/25 border-ion text-content scale-105"
                    : isDimmed
                    ? "bg-surface/40 border-hairline/40 text-content-muted/50"
                    : "bg-surface/90 border-hairline hover:border-ion text-content"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: c.color }}
                />
                <span className="font-mono text-[10px] font-semibold tracking-wide">
                  {c.name}
                </span>
                <span className="font-mono text-[9px] px-1 py-0.2 rounded bg-raised/80 text-ion">
                  {c.memberCount}
                </span>
              </button>
            </Html>
          );
        })}

      {/* Floating @username Hub Labels */}
      {visibleNodeLabels.map((item, idx) => (
        <Html
          key={`node-${item.node.id}`}
          position={item.worldPos}
          center
          distanceFactor={18}
          zIndexRange={[10, 0]}
        >
          <div
            ref={(el) => {
              nodeLabelRefs.current[idx] = el;
            }}
            className="pointer-events-none select-none px-1.5 py-0.5 bg-base/80 border border-hairline/80 rounded backdrop-blur-sm whitespace-nowrap transition-opacity duration-150"
          >
            <span className="font-mono text-[9px] text-content-muted font-medium">
              @{item.node.username}
            </span>
          </div>
        </Html>
      ))}
    </>
  );
}

export function NetworkGraph3D({
  nodes,
  edges,
  communities,
  onSelectNode,
  selectedCommunity: controlledCommunity,
  onSelectCommunity: onExternalSelectCommunity,
  initialCommunityFilter = null,
}: NetworkGraph3DProps) {
  const [internalCommunity, setInternalCommunity] = useState<number | null>(
    initialCommunityFilter
  );
  const selectedCommunity =
    controlledCommunity !== undefined ? controlledCommunity : internalCommunity;

  const setSelectedCommunity = useCallback(
    (cid: number | null) => {
      if (controlledCommunity === undefined) {
        setInternalCommunity(cid);
      }
      if (onExternalSelectCommunity) {
        onExternalSelectCommunity(cid);
      }
    },
    [controlledCommunity, onExternalSelectCommunity]
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [commMenuOpen, setCommMenuOpen] = useState(false);
  const [commSearch, setCommSearch] = useState("");
  const [showPopups, setShowPopups] = useState(true);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<NetworkNode | null>(null);
  const [view2D, setView2D] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  const { nodePositions, constellations } = useMemo(
    () => buildConstellationLayout(nodes, communities),
    [nodes, communities]
  );

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const handleSelect = useCallback(
    (n: NetworkNode | null) => {
      setSelectedNode(n);
      if (onSelectNode) onSelectNode(n);
    },
    [onSelectNode]
  );

  // Esc clears active filters/focus cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleSelect(null);
        setSelectedCommunity(null);
        setCommMenuOpen(false);
        setResetSignal((c) => c + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSelect, setSelectedCommunity]);

  const activeNode =
    selectedNode || (hoveredNodeId ? nodes.find((n) => n.id === hoveredNodeId) : null);

  const activeConstellation = useMemo(
    () =>
      selectedCommunity !== null
        ? constellations.find((c) => c.id === selectedCommunity) || null
        : null,
    [constellations, selectedCommunity]
  );

  const filteredDirectory = useMemo(() => {
    const q = commSearch.trim().toLowerCase();
    if (!q) return constellations;
    return constellations.filter((c) => c.name.toLowerCase().includes(q));
  }, [constellations, commSearch]);

  return (
    <div className="w-full h-full relative overflow-hidden bg-base font-sans rounded-xl border border-hairline">
      {/* Compact Top Floating Controls Bar (No overflowing clipped pills!) */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2.5 pointer-events-none">
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search actor or community"
              placeholder="SEARCH ACTOR..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-surface/90 border border-hairline rounded-lg pl-8 pr-3 py-1.5 font-mono text-[10px] tracking-[0.14em] text-content placeholder-content-muted/60 focus:outline-none focus:border-ion w-36 sm:w-44 backdrop-blur-md"
            />
          </div>

          <button
            type="button"
            onClick={() => setView2D(!view2D)}
            className="px-2.5 py-1.5 bg-surface/90 border border-hairline hover:border-ion rounded-lg font-mono text-[10px] tracking-[0.14em] uppercase text-content-muted hover:text-content flex items-center gap-1.5 backdrop-blur-md transition-colors cursor-pointer"
          >
            {view2D ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{view2D ? "3D VIEW" : "2D FLAT"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPopups((p) => !p)}
            className={`px-2.5 py-1.5 border rounded-lg font-mono text-[10px] tracking-[0.14em] uppercase flex items-center gap-1.5 backdrop-blur-md transition-colors cursor-pointer ${
              showPopups
                ? "bg-ion/15 border-ion/60 text-ion"
                : "bg-surface/90 border-hairline text-content-muted hover:text-content"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{showPopups ? "LABELS ON" : "LABELS OFF"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelect(null);
              setSelectedCommunity(null);
              setResetSignal((c) => c + 1);
            }}
            aria-label="Reset camera view"
            title="Reset camera & filter (Esc)"
            className="px-2.5 py-1.5 bg-surface/90 border border-hairline hover:border-ion rounded-lg font-mono text-[10px] uppercase text-content-muted hover:text-content flex items-center gap-1 backdrop-blur-md transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Quick Top Real-Name Pills + Searchable All Communities Popover */}
        <div className="flex items-center gap-1.5 pointer-events-auto relative">
          <div className="hidden xl:flex items-center gap-1 bg-surface/90 border border-hairline p-1 rounded-lg backdrop-blur-md">
            <button
              type="button"
              onClick={() => setSelectedCommunity(null)}
              className={`px-2.5 py-1 font-mono text-[9px] tracking-[0.15em] uppercase rounded transition-colors cursor-pointer ${
                selectedCommunity === null
                  ? "bg-ion/20 border border-ion text-ion font-semibold"
                  : "text-content-muted hover:text-content border border-transparent"
              }`}
            >
              ALL
            </button>
            {constellations.slice(0, 3).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() =>
                  setSelectedCommunity(selectedCommunity === c.id ? null : c.id)
                }
                className={`px-2 py-1 font-mono text-[9px] tracking-[0.1em] rounded transition-colors flex items-center gap-1.5 border max-w-[175px] cursor-pointer ${
                  selectedCommunity === c.id
                    ? "bg-raised border-ion text-content font-semibold"
                    : "border-transparent text-content-muted hover:text-content"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                <span className="truncate">{c.name}</span>
                <span className="text-[8px] text-ion shrink-0">({c.memberCount})</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setCommMenuOpen((o) => !o)}
            className={`px-3 py-1.5 border rounded-lg font-mono text-[10px] tracking-[0.14em] uppercase flex items-center gap-2 backdrop-blur-md transition-colors cursor-pointer ${
              commMenuOpen || selectedCommunity !== null
                ? "bg-surface/95 border-ion text-content"
                : "bg-surface/90 border-hairline hover:border-ion text-content-muted hover:text-content"
            }`}
          >
            <Users className="w-3.5 h-3.5 text-ion" />
            <span className="max-w-[160px] truncate">
              {activeConstellation
                ? activeConstellation.name
                : `COMMUNITIES (${constellations.length})`}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-ion" />
          </button>

          {commMenuOpen && (
            <div className="absolute right-0 top-11 w-80 sm:w-96 max-h-[65vh] flex flex-col bg-surface/95 border border-ion/40 rounded-xl shadow-soft-depth backdrop-blur-xl overflow-hidden z-30">
              <div className="p-3 border-b border-hairline flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-content-muted" />
                <input
                  type="text"
                  placeholder="Filter real communities..."
                  value={commSearch}
                  onChange={(e) => setCommSearch(e.target.value)}
                  className="flex-1 bg-transparent font-mono text-xs text-content placeholder-content-muted/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setCommMenuOpen(false)}
                  aria-label="Close community picker"
                  className="p-1 text-content-muted hover:text-content"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-y-auto p-2 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCommunity(null);
                    setCommMenuOpen(false);
                    setResetSignal((r) => r + 1);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg font-mono text-[10px] uppercase flex items-center justify-between transition-colors ${
                    selectedCommunity === null
                      ? "bg-ion/20 text-ion border border-ion/40"
                      : "text-content-muted hover:bg-raised hover:text-content"
                  }`}
                >
                  <span>ALL COMMUNITIES</span>
                  <span>{nodes.length} nodes</span>
                </button>
                {filteredDirectory.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedCommunity(c.id);
                      setCommMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg font-mono text-[11px] flex items-center justify-between gap-2 transition-colors ${
                      selectedCommunity === c.id
                        ? "bg-raised border border-ion/60 text-content font-semibold"
                        : "text-content-muted hover:bg-raised/60 hover:text-content"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: c.color }}
                      />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="text-[10px] text-ion shrink-0">{c.memberCount}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main 3D / 2D Canvas */}
      {!view2D ? (
        <SceneShell
          className="w-full h-full cursor-grab active:cursor-grabbing"
          camera={{ position: [0, 7, 29], fov: 56 }}
          background="#07090D"
          shadowY={-20}
        >
          <GraphWorld
            nodes={nodes}
            edges={edges}
            nodePositions={nodePositions}
            constellations={constellations}
            selectedCommunity={selectedCommunity}
            onSelectCommunity={setSelectedCommunity}
            searchQuery={searchQuery}
            hoveredNodeId={hoveredNodeId}
            setHoveredNodeId={setHoveredNodeId}
            selectedNode={selectedNode}
            setSelectedNode={handleSelect}
            resetSignal={resetSignal}
            showPopups={showPopups}
          />
        </SceneShell>
      ) : (
        <div className="w-full h-full flex items-center justify-center p-8 bg-surface">
          <svg
            className="w-full h-full max-w-4xl max-h-[75vh]"
            viewBox="-35 -35 70 70"
            role="img"
            aria-label="2D social network graph projection"
          >
            {edges.map((e, idx) => {
              const p1 = nodePositions.get(e.source);
              const p2 = nodePositions.get(e.target);
              const src = nodeMap.get(e.source);
              const tgt = nodeMap.get(e.target);
              if (!p1 || !p2 || !src || !tgt) return null;
              const match =
                selectedCommunity === null ||
                src.community_id === selectedCommunity ||
                tgt.community_id === selectedCommunity;
              return (
                <line
                  key={idx}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={src.color}
                  strokeOpacity={match ? 0.45 : 0.06}
                  strokeWidth={0.18}
                />
              );
            })}
            {nodes.map((n) => {
              const p = nodePositions.get(n.id);
              if (!p) return null;
              const match = selectedCommunity === null || n.community_id === selectedCommunity;
              return (
                <circle
                  key={n.id}
                  cx={p.x}
                  cy={p.y}
                  r={0.45 + (n.pagerank || 0) * 6}
                  fill={n.color}
                  fillOpacity={match ? 0.95 : 0.15}
                  className="cursor-pointer hover:stroke-content hover:stroke-1"
                  onClick={() => handleSelect(n)}
                />
              );
            })}
          </svg>
        </div>
      )}

      {/* Floating Community Popup Card (when a community constellation is selected & no single node locked) */}
      {activeConstellation && !activeNode && (
        <div className="absolute bottom-4 left-4 z-20 w-80 p-4 bg-surface/95 border border-ion/40 rounded-xl backdrop-blur-md shadow-glass space-y-2.5">
          <div className="flex items-start justify-between gap-2 pb-2 border-b border-hairline">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: activeConstellation.color }}
              />
              <span className="font-mono font-semibold text-content text-xs truncate">
                {activeConstellation.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCommunity(null)}
              aria-label="Clear community focus"
              className="text-content-muted hover:text-content"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] text-content-muted">
            <span>MEMBERS: <strong className="text-content">{activeConstellation.memberCount}</strong></span>
            <span className="text-teal">CLICK NODE TO INSPECT</span>
          </div>
          {activeConstellation.topTopics.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-hairline">
              <div className="font-mono text-[9px] uppercase tracking-wider text-content-muted">
                TOP DISCUSSED TOPICS
              </div>
              {activeConstellation.topTopics.slice(0, 3).map((t, ti) => (
                <div key={ti} className="flex justify-between font-mono text-[10px]">
                  <span className="text-ion truncate pr-2">{t.name}</span>
                  <span className="text-content-muted shrink-0">
                    {Math.round(t.affinity * 100)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Floating HUD: Active Node Telemetry Panel */}
      {activeNode && (
        <div className="absolute bottom-4 left-4 z-20 w-72 p-4 bg-surface/95 border border-hairline rounded-xl backdrop-blur-md shadow-glass">
          <div className="flex items-center justify-between pb-2.5 border-b border-hairline gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: activeNode.color }} />
              <span className="font-mono font-semibold text-content text-xs tracking-wider truncate">
                @{activeNode.username}
              </span>
            </div>
            <span className="text-[9px] font-mono px-2 py-0.5 border border-hairline rounded text-ion truncate max-w-[135px]">
              {activeNode.community_name}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 my-3 text-center">
            <div className="bg-raised border border-hairline rounded p-2">
              <div className="text-[8px] font-mono tracking-wider text-content-muted uppercase">
                PageRank
              </div>
              <div className="text-xs font-mono font-semibold text-ion mt-0.5 tabular-nums">
                {activeNode.pagerank.toFixed(4)}
              </div>
            </div>
            <div className="bg-raised border border-hairline rounded p-2">
              <div className="text-[8px] font-mono tracking-wider text-content-muted uppercase">
                Degree
              </div>
              <div className="text-xs font-mono font-semibold text-rose mt-0.5 tabular-nums">
                {activeNode.degree.toFixed(3)}
              </div>
            </div>
            <div className="bg-raised border border-hairline rounded p-2">
              <div className="text-[8px] font-mono tracking-wider text-content-muted uppercase">
                Between
              </div>
              <div className="text-xs font-mono font-semibold text-content mt-0.5 tabular-nums">
                {activeNode.betweenness.toFixed(3)}
              </div>
            </div>
          </div>

          <div className="text-[10px] font-mono tracking-wider text-content-muted flex justify-between items-center pt-1 border-t border-hairline gap-2">
            <span className="truncate">
              TOPIC: <strong className="text-content font-medium">{activeNode.primary_topic || "General"}</strong>
            </span>
            <span className="shrink-0">
              PTS: <strong className="text-content">{activeNode.followers.toLocaleString()}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Controls Hint Overlay */}
      <div className="hidden sm:block absolute bottom-4 right-4 z-10 text-[9px] font-mono tracking-[0.2em] uppercase text-content-muted bg-surface/90 px-3 py-1.5 border border-hairline rounded pointer-events-none backdrop-blur-md">
        CLICK LABEL OR NODE TO FLY-TO // SCROLL FOR DETAILS ↓ // ESC TO RESET
      </div>
    </div>
  );
}
