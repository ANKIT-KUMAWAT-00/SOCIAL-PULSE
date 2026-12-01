"use client";

import React, { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { NetworkNode, NetworkEdge, Community } from "@/types";
import { SceneShell } from "./SceneShell";
import { Search, Eye, EyeOff, RotateCcw } from "lucide-react";

interface NetworkGraph3DProps {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  communities: Community[];
  onSelectNode?: (node: NetworkNode | null) => void;
  initialCommunityFilter?: number | null;
}

// Module-level scratch objects: ZERO allocations inside useFrame
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

interface EdgeSegmentMeta {
  edgeIdx: number;
  srcId: string;
  tgtId: string;
  srcComm: number;
  tgtComm: number;
  mid: THREE.Vector3;
  quat: THREE.Quaternion;
  len: number;
  baseColor: THREE.Color;
}

function GraphWorld({
  nodes,
  edges,
  selectedCommunity,
  searchQuery,
  hoveredNodeId,
  setHoveredNodeId,
  selectedNode,
  setSelectedNode,
  resetSignal,
}: {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  selectedCommunity: number | null;
  searchQuery: string;
  hoveredNodeId: string | null;
  setHoveredNodeId: (id: string | null) => void;
  selectedNode: NetworkNode | null;
  setSelectedNode: (node: NetworkNode | null) => void;
  resetSignal: number;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null!);
  const instancedNodesRef = useRef<THREE.InstancedMesh>(null!);
  const instancedEdgesRef = useRef<THREE.InstancedMesh>(null!);
  const instancedPulsesRef = useRef<THREE.InstancedMesh>(null!);
  const labelDivRefs = useRef<(HTMLDivElement | null)[]>([]);

  const targetCamPos = useRef<THREE.Vector3 | null>(null);
  const targetControlTarget = useRef<THREE.Vector3 | null>(null);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  // Adjacency graph for neighbor hover highlighting
  const adjacency = useMemo(() => {
    const adj = new Map<string, Set<string>>();
    nodes.forEach((n) => adj.set(n.id, new Set()));
    edges.forEach((e) => {
      adj.get(e.source)?.add(e.target);
      adj.get(e.target)?.add(e.source);
    });
    return adj;
  }, [nodes, edges]);

  // Top N nodes by PageRank for clean distance-faded labels
  const topPageRankNodes = useMemo(() => {
    return [...nodes]
      .sort((a, b) => (b.pagerank || 0) - (a.pagerank || 0))
      .slice(0, 10)
      .map((node) => ({
        node,
        worldPos: new THREE.Vector3(node.x * 0.45, node.y * 0.45 + 0.7, node.z * 0.45),
      }));
  }, [nodes]);

  // Curved instanced edge segments & animated flow pulses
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

    // Cap subdivisions adaptively for high edge counts while preserving curves
    const stepsPerEdge = edges.length > 600 ? 3 : 5;

    edges.forEach((e, idx) => {
      const src = nodeMap.get(e.source);
      const tgt = nodeMap.get(e.target);
      if (!src || !tgt) return;

      const p1 = new THREE.Vector3(src.x * 0.45, src.y * 0.45, src.z * 0.45);
      const p2 = new THREE.Vector3(tgt.x * 0.45, tgt.y * 0.45, tgt.z * 0.45);
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      const dist = p1.distanceTo(p2);
      // Curve arc perpendicular-upward lift
      mid.y += dist * 0.14;

      const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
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
        const baseColor = c1.clone().lerp(c2, i / pts.length);

        segs.push({
          edgeIdx: idx,
          srcId: src.id,
          tgtId: tgt.id,
          srcComm: src.community_id,
          tgtComm: tgt.community_id,
          mid: segMid,
          quat,
          len,
          baseColor,
        });
      }

      if (pulses.length < 70 && idx % 2 === 0) {
        pulses.push({
          curve,
          speed: 0.22 + (idx % 6) * 0.04,
          offset: (idx % 13) / 13,
          color: src.community_id === tgt.community_id ? c1 : new THREE.Color("#E8EEF6"),
          srcId: src.id,
          tgtId: tgt.id,
          srcComm: src.community_id,
          tgtComm: tgt.community_id,
        });
      }
    });

    return { edgeSegments: segs, pulseCurves: pulses };
  }, [edges, nodeMap]);

  // Translucent community hull volumes
  const communityHulls = useMemo(() => {
    const groups = new Map<number, { count: number; center: THREE.Vector3; color: string }>();
    nodes.forEach((n) => {
      if (!groups.has(n.community_id)) {
        groups.set(n.community_id, { count: 0, center: new THREE.Vector3(), color: n.color });
      }
      const g = groups.get(n.community_id)!;
      g.count++;
      g.center.add(new THREE.Vector3(n.x * 0.45, n.y * 0.45, n.z * 0.45));
    });

    const result: { id: number; center: THREE.Vector3; radius: number; color: string }[] = [];
    groups.forEach((g, cid) => {
      if (g.count >= 3) {
        g.center.divideScalar(g.count);
        let maxD = 2.0;
        nodes
          .filter((n) => n.community_id === cid)
          .forEach((n) => {
            const d = g.center.distanceTo(new THREE.Vector3(n.x * 0.45, n.y * 0.45, n.z * 0.45));
            if (d > maxD) maxD = d;
          });
        result.push({
          id: cid,
          center: g.center,
          radius: Math.max(3.0, maxD * 1.12),
          color: g.color,
        });
      }
    });
    return result;
  }, [nodes]);

  // Reset camera when resetSignal increments
  useEffect(() => {
    if (resetSignal > 0) {
      targetCamPos.current = new THREE.Vector3(0, 8, 38);
      targetControlTarget.current = new THREE.Vector3(0, 0, 0);
    }
  }, [resetSignal]);

  // Update instanced nodes + curved instanced edges on filter / hover / search changes
  useEffect(() => {
    const hoveredNeighbors = hoveredNodeId ? adjacency.get(hoveredNodeId) : null;

    if (instancedNodesRef.current) {
      const mesh = instancedNodesRef.current;
      nodes.forEach((node, i) => {
        _dummy.position.set(node.x * 0.45, node.y * 0.45, node.z * 0.45);
        _dummy.rotation.set(0, 0, 0);
        const pr = node.pagerank || 0.01;
        const baseScale = 0.28 + Math.min(pr * 16, 1.4);
        _dummy.scale.set(baseScale, baseScale, baseScale);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);

        _color.set(node.color);
        const isFilteredOut = selectedCommunity !== null && node.community_id !== selectedCommunity;
        const isSearchMatch =
          !searchQuery ||
          node.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
          node.id.toLowerCase().includes(searchQuery.toLowerCase());

        if (isFilteredOut || !isSearchMatch) {
          _color.multiplyScalar(0.08);
        } else if (hoveredNodeId) {
          const isSelf = node.id === hoveredNodeId;
          const isNeighbor = hoveredNeighbors?.has(node.id);
          if (!isSelf && !isNeighbor) {
            _color.multiplyScalar(0.15);
          } else if (isSelf) {
            _color.addScalar(0.22);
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
        const commMatch =
          selectedCommunity === null ||
          (seg.srcComm === selectedCommunity && seg.tgtComm === selectedCommunity);
        const isIncident = hoveredNodeId
          ? seg.srcId === hoveredNodeId || seg.tgtId === hoveredNodeId
          : false;

        const thickness = isIncident ? 0.065 : commMatch ? 0.032 : 0.015;
        _dummy.position.copy(seg.mid);
        _dummy.quaternion.copy(seg.quat);
        _dummy.scale.set(thickness, seg.len, thickness);
        _dummy.updateMatrix();
        edgeMesh.setMatrixAt(i, _dummy.matrix);

        _color.copy(seg.baseColor);
        if (!commMatch) {
          _color.multiplyScalar(0.06);
        } else if (hoveredNodeId) {
          if (isIncident) {
            _color.lerp(new THREE.Color("#E8EEF6"), 0.4);
          } else {
            _color.multiplyScalar(0.1);
          }
        } else {
          _color.multiplyScalar(0.42);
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
          (p.srcComm === selectedCommunity && p.tgtComm === selectedCommunity);
        if (!commMatch) {
          _color.multiplyScalar(0.08);
        } else if (hoveredNodeId && p.srcId !== hoveredNodeId && p.tgtId !== hoveredNodeId) {
          _color.multiplyScalar(0.12);
        }
        pulseMesh.setColorAt(i, _color);
      });
      if (pulseMesh.instanceColor) pulseMesh.instanceColor.needsUpdate = true;
    }
  }, [nodes, edgeSegments, pulseCurves, selectedCommunity, searchQuery, hoveredNodeId, adjacency]);

  // Click flies camera smoothly to node with damping
  const handleNodeClick = (e: any) => {
    e.stopPropagation();
    const instanceId = e.instanceId;
    if (instanceId !== undefined && instanceId < nodes.length) {
      const node = nodes[instanceId];
      setSelectedNode(node);

      const nodePos = new THREE.Vector3(node.x * 0.45, node.y * 0.45, node.z * 0.45);
      targetControlTarget.current = nodePos;
      targetCamPos.current = nodePos.clone().add(new THREE.Vector3(0, 2.2, 8.5));
    }
  };

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();

    // Damped camera fly-to
    if (targetCamPos.current && targetControlTarget.current && controlsRef.current) {
      const alpha = Math.min(1, delta * 4.5);
      camera.position.lerp(targetCamPos.current, alpha);
      controlsRef.current.target.lerp(targetControlTarget.current, alpha);

      if (camera.position.distanceTo(targetCamPos.current) < 0.08) {
        targetCamPos.current = null;
        targetControlTarget.current = null;
      }
    }

    // Distance-based opacity fade on Top-N PageRank HTML labels (zero React state updates)
    for (let i = 0; i < topPageRankNodes.length; i++) {
      const el = labelDivRefs.current[i];
      if (!el) continue;
      const dist = camera.position.distanceTo(topPageRankNodes[i].worldPos);
      // Fade from opacity 1 at d<=18 down to 0.15 at d>=65
      const opacity = Math.max(0.15, Math.min(1.0, 1.0 - (dist - 18) / 47));
      el.style.opacity = opacity.toFixed(2);
    }

    // Animate flow pulses along curved edge trajectories without allocations
    if (instancedPulsesRef.current && pulseCurves.length > 0) {
      for (let i = 0; i < pulseCurves.length; i++) {
        const pulse = pulseCurves[i];
        const progress = (pulse.offset + t * pulse.speed) % 1.0;
        pulse.curve.getPoint(progress, _vecA);
        _dummy.position.copy(_vecA);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(0.11);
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
        maxDistance={120}
        minDistance={3}
      />

      {/* Translucent Community Volumes */}
      {communityHulls.map((hull) => {
        const isDimmed = selectedCommunity !== null && hull.id !== selectedCommunity;
        return (
          <mesh key={hull.id} position={hull.center}>
            <sphereGeometry args={[hull.radius, 24, 24]} />
            <meshPhysicalMaterial
              color={hull.color}
              transparent
              opacity={isDimmed ? 0.01 : 0.055}
              roughness={0.7}
              metalness={0.1}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}

      {/* Instanced Mesh Nodes sized by PageRank with Physical Clearcoat */}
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
          roughness={0.28}
          metalness={0.16}
          clearcoat={0.75}
          clearcoatRoughness={0.22}
        />
      </instancedMesh>

      {/* Curved Instanced Edges */}
      {edgeSegments.length > 0 && (
        <instancedMesh ref={instancedEdgesRef} args={[undefined, undefined, edgeSegments.length]}>
          <cylinderGeometry args={[1, 1, 1, 5]} />
          <meshBasicMaterial transparent opacity={0.55} />
        </instancedMesh>
      )}

      {/* Animated Edge Flow Pulses */}
      {pulseCurves.length > 0 && (
        <instancedMesh ref={instancedPulsesRef} args={[undefined, undefined, pulseCurves.length]}>
          <sphereGeometry args={[1, 8, 8]} />
          <meshBasicMaterial />
        </instancedMesh>
      )}

      {/* Top PageRank Labels only — faded smoothly by distance */}
      {topPageRankNodes.map((item, idx) => (
        <Html
          key={item.node.id}
          position={item.worldPos}
          center
          distanceFactor={18}
        >
          <div
            ref={(el) => {
              labelDivRefs.current[idx] = el;
            }}
            className="pointer-events-none select-none px-2 py-0.5 bg-surface/85 border border-hairline rounded backdrop-blur-sm whitespace-nowrap shadow-glass transition-opacity duration-150"
          >
            <span className="font-mono text-[9px] text-content font-medium">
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
  initialCommunityFilter = null,
}: NetworkGraph3DProps) {
  const [selectedCommunity, setSelectedCommunity] = useState<number | null>(initialCommunityFilter);
  const [searchQuery, setSearchQuery] = useState("");
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<NetworkNode | null>(null);
  const [view2D, setView2D] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const handleSelect = useCallback(
    (n: NetworkNode | null) => {
      setSelectedNode(n);
      if (onSelectNode) onSelectNode(n);
    },
    [onSelectNode]
  );

  // Esc clears node focus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleSelect(null);
        setResetSignal((c) => c + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSelect]);

  const activeNode =
    selectedNode || (hoveredNodeId ? nodes.find((n) => n.id === hoveredNodeId) : null);

  return (
    <div className="w-full h-full relative overflow-hidden bg-base font-sans rounded-xl border border-hairline">
      {/* Top Floating Controls Bar */}
      <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-content-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search actor username"
              placeholder="SEARCH ACTOR..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-surface/90 border border-hairline rounded pl-8 pr-3 py-1.5 font-mono text-[10px] tracking-[0.15em] text-content placeholder-content-muted/60 focus:outline-none focus:border-ion w-40 sm:w-48 backdrop-blur-md"
            />
          </div>

          <button
            onClick={() => setView2D(!view2D)}
            className="px-3 py-1.5 bg-surface/90 border border-hairline hover:border-ion rounded font-mono text-[10px] tracking-[0.16em] uppercase text-content-muted hover:text-content flex items-center gap-1.5 backdrop-blur-md transition-colors"
          >
            {view2D ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{view2D ? "3D VIEW" : "2D FLAT"}</span>
          </button>

          <button
            onClick={() => {
              handleSelect(null);
              setResetSignal((c) => c + 1);
            }}
            aria-label="Reset camera view"
            title="Reset camera view"
            className="px-2.5 py-1.5 bg-surface/90 border border-hairline hover:border-ion rounded font-mono text-[10px] uppercase text-content-muted hover:text-content flex items-center gap-1 backdrop-blur-md transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Community Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pointer-events-auto bg-surface/90 border border-hairline p-1 rounded backdrop-blur-md">
          <button
            onClick={() => setSelectedCommunity(null)}
            className={`px-2.5 py-1 font-mono text-[9px] tracking-[0.16em] uppercase rounded transition-colors ${
              selectedCommunity === null
                ? "bg-ion/20 border border-ion text-ion"
                : "text-content-muted hover:text-content border border-transparent"
            }`}
          >
            ALL
          </button>
          {communities.map((c) => (
            <button
              key={c.community_label_id}
              onClick={() =>
                setSelectedCommunity(
                  selectedCommunity === c.community_label_id ? null : c.community_label_id
                )
              }
              className={`px-2 py-1 font-mono text-[9px] tracking-[0.16em] uppercase rounded transition-colors flex items-center gap-1.5 border ${
                selectedCommunity === c.community_label_id
                  ? "bg-raised border-ion text-content"
                  : "border-transparent text-content-muted hover:text-content"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: c.color }} />
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main 3D Canvas */}
      {!view2D ? (
        <SceneShell
          className="w-full h-full cursor-grab active:cursor-grabbing"
          camera={{ position: [0, 8, 38], fov: 45 }}
          background="#07090D"
          shadowY={-14}
        >
          <GraphWorld
            nodes={nodes}
            edges={edges}
            selectedCommunity={selectedCommunity}
            searchQuery={searchQuery}
            hoveredNodeId={hoveredNodeId}
            setHoveredNodeId={setHoveredNodeId}
            selectedNode={selectedNode}
            setSelectedNode={handleSelect}
            resetSignal={resetSignal}
          />
        </SceneShell>
      ) : (
        <div className="w-full h-full flex items-center justify-center p-8 bg-surface">
          <svg
            className="w-full h-full max-w-3xl max-h-[600px]"
            viewBox="-50 -50 100 100"
            role="img"
            aria-label="2D social network graph projection"
          >
            {edges.map((e, idx) => {
              const src = nodeMap.get(e.source);
              const tgt = nodeMap.get(e.target);
              if (!src || !tgt) return null;
              const match =
                selectedCommunity === null ||
                (src.community_id === selectedCommunity && tgt.community_id === selectedCommunity);
              return (
                <line
                  key={idx}
                  x1={src.x * 0.4}
                  y1={src.y * 0.4}
                  x2={tgt.x * 0.4}
                  y2={tgt.y * 0.4}
                  stroke={src.color}
                  strokeOpacity={match ? 0.35 : 0.05}
                  strokeWidth={0.5}
                />
              );
            })}
            {nodes.map((n) => {
              const match = selectedCommunity === null || n.community_id === selectedCommunity;
              return (
                <circle
                  key={n.id}
                  cx={n.x * 0.4}
                  cy={n.y * 0.4}
                  r={2 + (n.pagerank || 0) * 25}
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

      {/* Floating HUD: Active Node Telemetry Panel */}
      {activeNode && (
        <div className="absolute bottom-4 left-4 z-10 w-72 p-4 bg-surface/95 border border-hairline rounded-xl backdrop-blur-md shadow-glass">
          <div className="flex items-center justify-between pb-2.5 border-b border-hairline">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: activeNode.color }} />
              <span className="font-mono font-semibold text-content text-xs tracking-wider">
                @{activeNode.username}
              </span>
            </div>
            <span className="text-[9px] uppercase font-mono tracking-[0.16em] px-2 py-0.5 border border-hairline rounded text-content-muted">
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

          <div className="text-[10px] font-mono tracking-wider text-content-muted flex justify-between items-center pt-1 border-t border-hairline">
            <span>
              TOPIC: <strong className="text-content font-medium">{activeNode.primary_topic || "General"}</strong>
            </span>
            <span>
              FOLLOWERS: <strong className="text-content">{activeNode.followers.toLocaleString()}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Controls Hint Overlay */}
      <div className="absolute bottom-4 right-4 z-10 text-[9px] font-mono tracking-[0.2em] uppercase text-content-muted bg-surface/90 px-3 py-1.5 border border-hairline rounded pointer-events-none backdrop-blur-md">
        CLICK NODE TO FLY-TO // HOVER NEIGHBOURS // ESC TO RESET
      </div>
    </div>
  );
}
