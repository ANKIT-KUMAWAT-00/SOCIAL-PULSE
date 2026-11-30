"use client";

import React, { useState, useRef, useMemo, useEffect } from "react";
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

// Module-level scratch objects to ensure ZERO allocations in useFrame
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecCam = new THREE.Vector3();

function GraphWorld({
  nodes,
  edges,
  selectedCommunity,
  searchQuery,
  hoveredNodeId,
  setHoveredNodeId,
  selectedNode,
  setSelectedNode,
}: {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  selectedCommunity: number | null;
  searchQuery: string;
  hoveredNodeId: string | null;
  setHoveredNodeId: (id: string | null) => void;
  selectedNode: NetworkNode | null;
  setSelectedNode: (node: NetworkNode | null) => void;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null!);
  const instancedNodesRef = useRef<THREE.InstancedMesh>(null!);
  const pulsesPointsRef = useRef<THREE.Points>(null!);

  const targetCamPos = useRef<THREE.Vector3 | null>(null);
  const targetControlTarget = useRef<THREE.Vector3 | null>(null);

  // Quick lookup maps
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const nodeIndexMap = useMemo(() => new Map(nodes.map((n, i) => [n.id, i])), [nodes]);

  // Adjacency graph for hover neighbour highlighting
  const adjacency = useMemo(() => {
    const adj = new Map<string, Set<string>>();
    nodes.forEach((n) => adj.set(n.id, new Set()));
    edges.forEach((e) => {
      adj.get(e.source)?.add(e.target);
      adj.get(e.target)?.add(e.source);
    });
    return adj;
  }, [nodes, edges]);

  // Top N nodes by PageRank for clean, non-cluttered distance-faded labels
  const topPageRankNodes = useMemo(() => {
    return [...nodes]
      .sort((a, b) => (b.pagerank || 0) - (a.pagerank || 0))
      .slice(0, 10);
  }, [nodes]);

  // Curved edges & pulse geometries
  const { edgePositions, edgeColors, pulseCurves, pulsePositions, pulseColors } = useMemo(() => {
    const coords: number[] = [];
    const cols: number[] = [];
    const pulses: { curve: THREE.CatmullRomCurve3; speed: number; offset: number; color: THREE.Color }[] = [];

    edges.forEach((e, idx) => {
      const src = nodeMap.get(e.source);
      const tgt = nodeMap.get(e.target);
      if (!src || !tgt) return;

      const p1 = new THREE.Vector3(src.x * 0.45, src.y * 0.45, src.z * 0.45);
      const p2 = new THREE.Vector3(tgt.x * 0.45, tgt.y * 0.45, tgt.z * 0.45);

      // Arc midpoint
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      const dist = p1.distanceTo(p2);
      mid.addScalar(dist * 0.08); // Slight organic curve

      const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
      const pts = curve.getPoints(8);

      const c1 = new THREE.Color(src.color);
      const c2 = new THREE.Color(tgt.color);

      for (let i = 0; i < pts.length - 1; i++) {
        coords.push(pts[i].x, pts[i].y, pts[i].z);
        coords.push(pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);

        const t = i / pts.length;
        const rc = c1.r * (1 - t) + c2.r * t;
        const gc = c1.g * (1 - t) + c2.g * t;
        const bc = c1.b * (1 - t) + c2.b * t;
        cols.push(rc, gc, bc);
        cols.push(rc, gc, bc);
      }

      if (pulses.length < 50 && (idx % 2 === 0)) {
        pulses.push({
          curve,
          speed: 0.2 + (idx % 5) * 0.05,
          offset: (idx % 11) / 11,
          color: src.community_id === tgt.community_id ? c1 : new THREE.Color("#E8EEF6"),
        });
      }
    });

    const pPos = new Float32Array(pulses.length * 3);
    const pCol = new Float32Array(pulses.length * 3);
    pulses.forEach((pulse, i) => {
      const p = pulse.curve.getPoint(pulse.offset);
      pPos[i * 3] = p.x;
      pPos[i * 3 + 1] = p.y;
      pPos[i * 3 + 2] = p.z;
      pCol[i * 3] = pulse.color.r;
      pCol[i * 3 + 1] = pulse.color.g;
      pCol[i * 3 + 2] = pulse.color.b;
    });

    return {
      edgePositions: new Float32Array(coords),
      edgeColors: new Float32Array(cols),
      pulseCurves: pulses,
      pulsePositions: pPos,
      pulseColors: pCol,
    };
  }, [nodes, edges, nodeMap]);

  // Translucent community volumes
  const communityHulls = useMemo(() => {
    const groups = new Map<number, { count: number; center: THREE.Vector3; color: string; maxDist: number }>();
    nodes.forEach((n) => {
      if (!groups.has(n.community_id)) {
        groups.set(n.community_id, {
          count: 0,
          center: new THREE.Vector3(),
          color: n.color,
          maxDist: 0,
        });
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
          radius: Math.max(3.0, maxD * 1.15),
          color: g.color,
        });
      }
    });
    return result;
  }, [nodes]);

  // Initialize and update instanced nodes matrices and colors
  useEffect(() => {
    if (!instancedNodesRef.current) return;
    const mesh = instancedNodesRef.current;

    const hoveredNeighbors = hoveredNodeId ? adjacency.get(hoveredNodeId) : null;

    nodes.forEach((node, i) => {
      // Position
      _dummy.position.set(node.x * 0.45, node.y * 0.45, node.z * 0.45);

      // Scale sized by PageRank
      const pr = node.pagerank || 0.01;
      const baseScale = 0.28 + Math.min(pr * 16, 1.4);
      _dummy.scale.set(baseScale, baseScale, baseScale);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);

      // Color with hover neighbour logic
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
          _color.multiplyScalar(0.18);
        } else if (isSelf) {
          _color.addScalar(0.2);
        }
      }

      mesh.setColorAt(i, _color);
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [nodes, selectedCommunity, searchQuery, hoveredNodeId, adjacency]);

  // Click flies camera to node with damping
  const handleNodeClick = (e: any) => {
    e.stopPropagation();
    const instanceId = e.instanceId;
    if (instanceId !== undefined && instanceId < nodes.length) {
      const node = nodes[instanceId];
      setSelectedNode(node);

      const nodePos = new THREE.Vector3(node.x * 0.45, node.y * 0.45, node.z * 0.45);
      targetControlTarget.current = nodePos;
      targetCamPos.current = nodePos.clone().add(new THREE.Vector3(0, 2, 8));
    }
  };

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();

    // Damped camera fly-to
    if (targetCamPos.current && targetControlTarget.current && controlsRef.current) {
      camera.position.lerp(targetCamPos.current, 0.06);
      controlsRef.current.target.lerp(targetControlTarget.current, 0.06);

      if (camera.position.distanceTo(targetCamPos.current) < 0.1) {
        targetCamPos.current = null;
        targetControlTarget.current = null;
      }
    }

    // Animate edge data pulses without allocations
    if (pulsesPointsRef.current) {
      const attr = pulsesPointsRef.current.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;

      for (let i = 0; i < pulseCurves.length; i++) {
        const pulse = pulseCurves[i];
        const progress = (pulse.offset + t * pulse.speed) % 1.0;
        pulse.curve.getPoint(progress, _vecA);
        arr[i * 3] = _vecA.x;
        arr[i * 3 + 1] = _vecA.y;
        arr[i * 3 + 2] = _vecA.z;
      }
      attr.needsUpdate = true;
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
              opacity={isDimmed ? 0.01 : 0.05}
              roughness={0.7}
              metalness={0.1}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}

      {/* Instanced Mesh Nodes */}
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
          roughness={0.3}
          metalness={0.15}
          clearcoat={0.7}
          clearcoatRoughness={0.25}
        />
      </instancedMesh>

      {/* Curved Instanced Edges */}
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={edgePositions.length / 3}
            array={edgePositions}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-color"
            count={edgeColors.length / 3}
            array={edgeColors}
            itemSize={3}
          />
        </bufferGeometry>
        <lineBasicMaterial vertexColors transparent opacity={0.25} />
      </lineSegments>

      {/* Edge Data Pulse Points */}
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
        <pointsMaterial size={0.22} vertexColors transparent opacity={0.92} />
      </points>

      {/* Top PageRank Labels only — faded by distance */}
      {topPageRankNodes.map((node) => (
        <Html
          key={node.id}
          position={[node.x * 0.45, node.y * 0.45 + 0.6, node.z * 0.45]}
          center
          distanceFactor={18}
        >
          <div className="pointer-events-none select-none px-2 py-0.5 bg-surface/85 border border-hairline rounded backdrop-blur-sm whitespace-nowrap shadow-glass">
            <span className="font-mono text-[9px] text-content font-medium">
              @{node.username}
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

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const handleSelect = (n: NetworkNode | null) => {
    setSelectedNode(n);
    if (onSelectNode) onSelectNode(n);
  };

  const activeNode = selectedNode || (hoveredNodeId ? nodes.find((n) => n.id === hoveredNodeId) : null);

  return (
    <div className="w-full h-full relative overflow-hidden bg-base font-sans rounded-xl border border-hairline">
      {/* Top Floating Controls Bar */}
      <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-content-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="SEARCH ACTOR..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-surface/90 border border-hairline rounded pl-8 pr-3 py-1.5 font-mono text-[10px] tracking-[0.15em] text-content placeholder-content-muted/60 focus:outline-none focus:border-ion w-40 sm:w-48 backdrop-blur-md"
            />
          </div>

          {/* 2D/3D Toggle */}
          <button
            onClick={() => setView2D(!view2D)}
            className="px-3 py-1.5 bg-surface/90 border border-hairline hover:border-ion rounded font-mono text-[10px] tracking-[0.16em] uppercase text-content-muted hover:text-content flex items-center gap-1.5 backdrop-blur-md transition-colors"
          >
            {view2D ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{view2D ? "3D VIEW" : "2D FLAT"}</span>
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
                  ? "bg-surface-raised border-ion text-content"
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
          />
        </SceneShell>
      ) : (
        /* 2D Flat View Fallback */
        <div className="w-full h-full flex items-center justify-center p-8 bg-surface">
          <svg className="w-full h-full max-w-3xl max-h-[600px]" viewBox="-50 -50 100 100">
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
                  className="cursor-pointer hover:stroke-white hover:stroke-1"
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
        CLICK NODE TO FLY-TO // ORBIT & ZOOM // ESC TO CLEAR
      </div>
    </div>
  );
}
