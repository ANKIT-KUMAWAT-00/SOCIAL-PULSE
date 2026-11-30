"use client";

import React, { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { TopicScatterPoint, TopicCluster } from "@/types";
import { SceneShell } from "./SceneShell";
import { ThumbsUp, Eye, EyeOff, BoxSelect, X, ListFilter } from "lucide-react";

interface EmbeddingScatter3DProps {
  points: TopicScatterPoint[];
  clusters: TopicCluster[];
  selectedClusterId?: number | null;
  onSelectClusterId?: (id: number | null) => void;
}

// Scratch math objects to prevent garbage collection allocations in useFrame
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _vec = new THREE.Vector3();

function ScatterInstancedMesh({
  points,
  clusters,
  selectedClusterId,
  hoveredPoint,
  setHoveredPoint,
  selectedIds,
  onSelectPoint,
}: {
  points: TopicScatterPoint[];
  clusters: TopicCluster[];
  selectedClusterId: number | null;
  hoveredPoint: TopicScatterPoint | null;
  setHoveredPoint: (pt: TopicScatterPoint | null) => void;
  selectedIds: Set<number>;
  onSelectPoint: (pt: TopicScatterPoint) => void;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const currentPositions = useRef<Float32Array>(new Float32Array(0));
  const targetPositions = useRef<Float32Array>(new Float32Array(0));
  const isTransitioning = useRef(false);

  // Initialize and update target positions
  useEffect(() => {
    const len = points.length * 3;
    if (currentPositions.current.length !== len) {
      currentPositions.current = new Float32Array(len);
      targetPositions.current = new Float32Array(len);
      // First load: place immediately at targets
      points.forEach((pt, i) => {
        const x = pt.x * 2.8;
        const y = pt.y * 2.8;
        const z = (pt.z || 0) * 2.8;
        currentPositions.current[i * 3] = x;
        currentPositions.current[i * 3 + 1] = y;
        currentPositions.current[i * 3 + 2] = z;
        targetPositions.current[i * 3] = x;
        targetPositions.current[i * 3 + 1] = y;
        targetPositions.current[i * 3 + 2] = z;
      });
      isTransitioning.current = false;
    } else {
      // Re-clustering: set new targets and trigger smooth tween
      points.forEach((pt, i) => {
        targetPositions.current[i * 3] = pt.x * 2.8;
        targetPositions.current[i * 3 + 1] = pt.y * 2.8;
        targetPositions.current[i * 3 + 2] = (pt.z || 0) * 2.8;
      });
      isTransitioning.current = true;
    }
  }, [points]);

  // Compute cluster centroids for floating labels
  const centroids = useMemo(() => {
    const centers = new Map<number, { sum: THREE.Vector3; count: number; name: string; color: string }>();
    clusters.forEach((c) => {
      centers.set(c.cluster_label_id, {
        sum: new THREE.Vector3(),
        count: 0,
        name: c.name,
        color: c.color,
      });
    });

    points.forEach((p) => {
      if (!p.is_outlier && centers.has(p.topic_cluster_id)) {
        const c = centers.get(p.topic_cluster_id)!;
        c.sum.add(new THREE.Vector3(p.x * 2.8, p.y * 2.8, (p.z || 0) * 2.8));
        c.count++;
      }
    });

    const result: { id: number; pos: THREE.Vector3; name: string; color: string }[] = [];
    centers.forEach((data, id) => {
      if (data.count > 0) {
        result.push({
          id,
          pos: data.sum.divideScalar(data.count),
          name: data.name,
          color: data.color,
        });
      }
    });
    return result;
  }, [points, clusters]);

  // Smooth position tweening inside useFrame without any object allocations
  useFrame((_, delta) => {
    if (!meshRef.current || points.length === 0) return;

    const cur = currentPositions.current;
    const tgt = targetPositions.current;
    let maxDistSq = 0;

    const lerpFactor = Math.min(1.0, delta * 5.0);

    for (let i = 0; i < points.length; i++) {
      const idx = i * 3;
      const dx = tgt[idx] - cur[idx];
      const dy = tgt[idx + 1] - cur[idx + 1];
      const dz = tgt[idx + 2] - cur[idx + 2];
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > maxDistSq) maxDistSq = dSq;

      cur[idx] += dx * lerpFactor;
      cur[idx + 1] += dy * lerpFactor;
      cur[idx + 2] += dz * lerpFactor;

      _dummy.position.set(cur[idx], cur[idx + 1], cur[idx + 2]);

      const pt = points[i];
      const isSelected = selectedIds.has(pt.id);
      const isHovered = hoveredPoint?.id === pt.id;
      const baseScale = pt.is_outlier ? 0.28 : 0.42;
      const s = isHovered ? baseScale * 2.2 : isSelected ? baseScale * 1.8 : baseScale;
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();

      meshRef.current.setMatrixAt(i, _dummy.matrix);

      // Colors: noise muted, selected/cluster filtered
      const matchesCluster =
        selectedClusterId === null || pt.topic_cluster_id === selectedClusterId;

      if (pt.is_outlier) {
        _color.set("#5B6678"); // Muted desaturated grey
        if (!matchesCluster) _color.multiplyScalar(0.2);
      } else {
        _color.set(pt.color);
        if (!matchesCluster) {
          _color.multiplyScalar(0.12);
        } else if (isSelected) {
          _color.addScalar(0.3);
        }
      }

      meshRef.current.setColorAt(i, _color);
    }

    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh
        ref={meshRef}
        args={[undefined, undefined, points.length]}
        onPointerMove={(e) => {
          e.stopPropagation();
          const id = e.instanceId;
          if (id !== undefined && id < points.length) {
            setHoveredPoint(points[id]);
          }
        }}
        onPointerOut={() => setHoveredPoint(null)}
        onClick={(e) => {
          e.stopPropagation();
          const id = e.instanceId;
          if (id !== undefined && id < points.length) {
            onSelectPoint(points[id]);
          }
        }}
      >
        <sphereGeometry args={[1, 16, 16]} />
        <meshPhysicalMaterial
          roughness={0.25}
          metalness={0.15}
          clearcoat={0.7}
          clearcoatRoughness={0.2}
        />
      </instancedMesh>

      {/* Floating Centroid Labels */}
      {centroids.map((c) => {
        const isDimmed = selectedClusterId !== null && selectedClusterId !== c.id;
        return (
          <Html
            key={c.id}
            position={[c.pos.x, c.pos.y + 1.2, c.pos.z]}
            center
            distanceFactor={18}
          >
            <div
              className={`pointer-events-none select-none px-2 py-0.5 rounded border border-hairline backdrop-blur-md whitespace-nowrap shadow-glass transition-opacity ${
                isDimmed ? "opacity-20" : "opacity-90 bg-surface/90"
              }`}
            >
              <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-wider text-content">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                <span>{c.name}</span>
              </div>
            </div>
          </Html>
        );
      })}
    </>
  );
}

export function EmbeddingScatter3D({
  points,
  clusters,
  selectedClusterId = null,
  onSelectClusterId,
}: EmbeddingScatter3DProps) {
  const [activeCluster, setActiveCluster] = useState<number | null>(selectedClusterId);
  const [hoveredPoint, setHoveredPoint] = useState<TopicScatterPoint | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [lassoMode, setLassoMode] = useState(false);
  const [view2D, setView2D] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  // Sync external cluster filter
  useEffect(() => {
    if (selectedClusterId !== undefined) {
      setActiveCluster(selectedClusterId);
    }
  }, [selectedClusterId]);

  const handleClusterFilter = (id: number | null) => {
    setActiveCluster(id);
    if (onSelectClusterId) onSelectClusterId(id);
  };

  const handlePointClick = (pt: TopicScatterPoint) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(pt.id)) {
        next.delete(pt.id);
      } else {
        next.add(pt.id);
      }
      return next;
    });
  };

  // Lasso / box selection on canvas overlay
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!lassoMode || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setDragStart({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    setDragCurrent({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!lassoMode || !dragStart || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setDragCurrent({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  const handleMouseUp = () => {
    if (!lassoMode || !dragStart || !dragCurrent) {
      setDragStart(null);
      setDragCurrent(null);
      return;
    }

    // Select points within screen bounding box
    const minX = Math.min(dragStart.x, dragCurrent.x);
    const maxX = Math.max(dragStart.x, dragCurrent.x);
    const minY = Math.min(dragStart.y, dragCurrent.y);
    const maxY = Math.max(dragStart.y, dragCurrent.y);

    if (maxX - minX > 10 && maxY - minY > 10 && containerRef.current) {
      const width = containerRef.current.clientWidth;
      const height = containerRef.current.clientHeight;

      const newlySelected = new Set(selectedIds);
      points.forEach((p) => {
        // Approximate 2D projection
        const screenX = (p.x * 0.12 + 0.5) * width;
        const screenY = (-p.y * 0.12 + 0.5) * height;
        if (screenX >= minX && screenX <= maxX && screenY >= minY && screenY <= maxY) {
          newlySelected.add(p.id);
        }
      });
      setSelectedIds(newlySelected);
    }

    setDragStart(null);
    setDragCurrent(null);
  };

  const selectedPostsList = useMemo(() => {
    return points.filter((p) => selectedIds.has(p.id));
  }, [points, selectedIds]);

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      className="w-full h-full relative overflow-hidden bg-base font-sans rounded-xl border border-hairline select-none"
    >
      {/* Lasso Selection Rectangle Overlay */}
      {lassoMode && dragStart && dragCurrent && (
        <div
          className="absolute z-30 border border-ion bg-ion/15 pointer-events-none rounded"
          style={{
            left: Math.min(dragStart.x, dragCurrent.x),
            top: Math.min(dragStart.y, dragCurrent.y),
            width: Math.abs(dragCurrent.x - dragStart.x),
            height: Math.abs(dragCurrent.y - dragStart.y),
          }}
        />
      )}

      {/* Floating Top Controls */}
      <div className="absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Lasso Box Select Toggle */}
          <button
            onClick={() => setLassoMode(!lassoMode)}
            className={`px-3 py-1.5 border rounded font-mono text-[10px] tracking-[0.16em] uppercase flex items-center gap-1.5 backdrop-blur-md transition-colors ${
              lassoMode
                ? "bg-ion border-ion text-base font-semibold shadow-sm"
                : "bg-surface/90 border-hairline text-content-muted hover:text-content hover:border-ion"
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5" />
            <span>{lassoMode ? "LASSO ACTIVE" : "LASSO SELECT"}</span>
          </button>

          {/* 2D/3D Toggle */}
          <button
            onClick={() => setView2D(!view2D)}
            className="px-3 py-1.5 bg-surface/90 border border-hairline hover:border-ion rounded font-mono text-[10px] tracking-[0.16em] uppercase text-content-muted hover:text-content flex items-center gap-1.5 backdrop-blur-md transition-colors"
          >
            {view2D ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{view2D ? "3D SPACE" : "2D FLAT"}</span>
          </button>
        </div>

        {/* Cluster Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pointer-events-auto bg-surface/90 border border-hairline p-1 rounded backdrop-blur-md">
          <button
            onClick={() => handleClusterFilter(null)}
            className={`px-2.5 py-1 font-mono text-[9px] tracking-[0.16em] uppercase rounded transition-colors ${
              activeCluster === null
                ? "bg-ion/20 border border-ion text-ion"
                : "text-content-muted hover:text-content border border-transparent"
            }`}
          >
            ALL
          </button>
          {clusters.map((c) => (
            <button
              key={c.cluster_label_id}
              onClick={() =>
                handleClusterFilter(
                  activeCluster === c.cluster_label_id ? null : c.cluster_label_id
                )
              }
              className={`px-2 py-1 font-mono text-[9px] tracking-[0.16em] uppercase rounded transition-colors flex items-center gap-1.5 border ${
                activeCluster === c.cluster_label_id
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
          className={`w-full h-full ${lassoMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
          camera={{ position: [0, 0, 42], fov: 45 }}
          background="#07090D"
        >
          <OrbitControls enabled={!lassoMode} enableDamping dampingFactor={0.06} />
          <ScatterInstancedMesh
            points={points}
            clusters={clusters}
            selectedClusterId={activeCluster}
            hoveredPoint={hoveredPoint}
            setHoveredPoint={setHoveredPoint}
            selectedIds={selectedIds}
            onSelectPoint={handlePointClick}
          />
        </SceneShell>
      ) : (
        /* 2D Flat View Fallback */
        <div className="w-full h-full flex items-center justify-center p-8 bg-surface">
          <svg className="w-full h-full max-w-3xl max-h-[600px]" viewBox="-50 -50 100 100">
            {points.map((pt) => {
              const isMatch = activeCluster === null || pt.topic_cluster_id === activeCluster;
              const isSel = selectedIds.has(pt.id);
              return (
                <circle
                  key={pt.id}
                  cx={pt.x * 2.2}
                  cy={pt.y * 2.2}
                  r={isSel ? 3.5 : pt.is_outlier ? 1.2 : 2.0}
                  fill={pt.is_outlier ? "#5B6678" : pt.color}
                  fillOpacity={isMatch ? (isSel ? 1.0 : 0.85) : 0.08}
                  className="cursor-pointer hover:stroke-white hover:stroke-1"
                  onClick={() => handlePointClick(pt)}
                />
              );
            })}
          </svg>
        </div>
      )}

      {/* Floating Selected Posts Drawer (when Lasso or manual selection active) */}
      {selectedPostsList.length > 0 && (
        <div className="absolute top-16 right-4 z-20 w-80 max-h-[420px] flex flex-col bg-surface/95 border border-hairline rounded-xl backdrop-blur-md shadow-glass">
          <div className="flex items-center justify-between p-3 border-b border-hairline">
            <div className="flex items-center gap-2">
              <ListFilter className="w-3.5 h-3.5 text-ion" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-content">
                SELECTED POSTS ({selectedPostsList.length})
              </span>
            </div>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="text-content-muted hover:text-content p-1"
              title="Clear selection"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {selectedPostsList.map((p) => (
              <div
                key={p.id}
                className="p-2.5 bg-raised/70 border border-hairline rounded text-xs space-y-1"
              >
                <div className="flex items-center justify-between text-[10px] font-mono text-content-muted">
                  <span className="text-ion font-medium">@{p.user_id}</span>
                  <span>{p.likes} LIKES</span>
                </div>
                <p className="text-content/90 line-clamp-2 leading-relaxed">"{p.text}"</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hovered Point Tooltip */}
      {hoveredPoint && (
        <div className="absolute bottom-4 left-4 z-10 w-80 p-4 bg-surface/95 border border-hairline rounded-xl backdrop-blur-md shadow-glass">
          <div className="flex items-center justify-between pb-2 border-b border-hairline">
            <span className="font-mono text-xs font-semibold text-ion">
              @{hoveredPoint.user_id}
            </span>
            <span
              className="px-2 py-0.5 text-[9px] font-mono tracking-wider uppercase border border-hairline rounded text-content-muted"
            >
              {hoveredPoint.is_outlier ? "NOISE" : hoveredPoint.topic_name}
            </span>
          </div>
          <p className="text-xs text-content/90 my-2 leading-relaxed line-clamp-3">
            "{hoveredPoint.text}"
          </p>
          <div className="flex items-center justify-between text-[10px] font-mono text-content-muted pt-1 border-t border-hairline">
            <span className="flex items-center gap-1">
              <ThumbsUp className="w-3 h-3 text-ion" />
              {hoveredPoint.likes}
            </span>
            <span>CLUSTER #{hoveredPoint.topic_cluster_id}</span>
          </div>
        </div>
      )}

      {/* Bottom Hint */}
      <div className="absolute bottom-4 right-4 z-10 text-[9px] font-mono tracking-[0.2em] uppercase text-content-muted bg-surface/90 px-3 py-1.5 border border-hairline rounded pointer-events-none backdrop-blur-md">
        {lassoMode ? "DRAG TO LASSO MULTIPLE POSTS" : "CLICK POINT TO SELECT // ORBIT & ZOOM"}
      </div>
    </div>
  );
}
