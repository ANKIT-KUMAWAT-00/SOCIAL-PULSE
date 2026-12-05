"use client";

import React, { useState, useRef, useMemo, useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import * as THREE from "three";
import { TopicScatterPoint, TopicCluster } from "@/types";
import { SceneShell } from "./SceneShell";
import { ThumbsUp, Eye, EyeOff, BoxSelect, X, ListFilter } from "lucide-react";
import { PostDetailModal } from "@/components/ui/PostDetailModal";

interface EmbeddingScatter3DProps {
  points: TopicScatterPoint[];
  clusters: TopicCluster[];
  selectedClusterId?: number | null;
  onSelectClusterId?: (id: number | null) => void;
}

// Scratch math objects to prevent GC allocations in useFrame
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _projVec = new THREE.Vector3();

function pointInPolygon(x: number, y: number, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function CameraBridge({
  cameraRef,
  sizeRef,
}: {
  cameraRef: React.MutableRefObject<THREE.Camera | null>;
  sizeRef: React.MutableRefObject<{ width: number; height: number }>;
}) {
  const { camera, size } = useThree();
  useEffect(() => {
    cameraRef.current = camera;
    sizeRef.current = { width: size.width, height: size.height };
  }, [camera, size, cameraRef, sizeRef]);
  return null;
}

function ScatterInstancedMesh({
  points,
  clusters,
  selectedClusterId,
  hoveredPoint,
  setHoveredPoint,
  selectedIds,
  onSelectPoint,
  currentPositionsRef,
}: {
  points: TopicScatterPoint[];
  clusters: TopicCluster[];
  selectedClusterId: number | null;
  hoveredPoint: TopicScatterPoint | null;
  setHoveredPoint: (pt: TopicScatterPoint | null) => void;
  selectedIds: Set<number>;
  onSelectPoint: (pt: TopicScatterPoint) => void;
  currentPositionsRef: React.MutableRefObject<Float32Array>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const targetPositions = useRef<Float32Array>(new Float32Array(0));

  useEffect(() => {
    const len = points.length * 3;
    if (currentPositionsRef.current.length !== len) {
      currentPositionsRef.current = new Float32Array(len);
      targetPositions.current = new Float32Array(len);
      points.forEach((pt, i) => {
        const x = pt.x * 2.8;
        const y = pt.y * 2.8;
        const z = (pt.z || 0) * 2.8;
        currentPositionsRef.current[i * 3] = x;
        currentPositionsRef.current[i * 3 + 1] = y;
        currentPositionsRef.current[i * 3 + 2] = z;
        targetPositions.current[i * 3] = x;
        targetPositions.current[i * 3 + 1] = y;
        targetPositions.current[i * 3 + 2] = z;
      });
    } else {
      // Smooth position tween when clustering re-runs
      points.forEach((pt, i) => {
        targetPositions.current[i * 3] = pt.x * 2.8;
        targetPositions.current[i * 3 + 1] = pt.y * 2.8;
        targetPositions.current[i * 3 + 2] = (pt.z || 0) * 2.8;
      });
    }
  }, [points, currentPositionsRef]);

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

  useFrame((_, delta) => {
    if (!meshRef.current || points.length === 0) return;

    const cur = currentPositionsRef.current;
    const tgt = targetPositions.current;
    const lerpFactor = Math.min(1.0, delta * 5.0);

    for (let i = 0; i < points.length; i++) {
      const idx = i * 3;
      cur[idx] += (tgt[idx] - cur[idx]) * lerpFactor;
      cur[idx + 1] += (tgt[idx + 1] - cur[idx + 1]) * lerpFactor;
      cur[idx + 2] += (tgt[idx + 2] - cur[idx + 2]) * lerpFactor;

      _dummy.position.set(cur[idx], cur[idx + 1], cur[idx + 2]);

      const pt = points[i];
      const isSelected = selectedIds.has(pt.id);
      const isHovered = hoveredPoint?.id === pt.id;
      const baseScale = pt.is_outlier ? 0.26 : 0.4;
      const s = isHovered ? baseScale * 2.1 : isSelected ? baseScale * 1.75 : baseScale;
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, _dummy.matrix);

      const matchesCluster =
        selectedClusterId === null || pt.topic_cluster_id === selectedClusterId;

      if (pt.is_outlier) {
        _color.set("#5B6678");
        if (!matchesCluster) _color.multiplyScalar(0.2);
      } else {
        _color.set(pt.color);
        if (!matchesCluster) {
          _color.multiplyScalar(0.12);
        } else if (isSelected) {
          _color.lerp(new THREE.Color("#E8EEF6"), 0.45);
        }
      }
      meshRef.current.setColorAt(i, _color);
    }

    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  });

  // Lower sphere segments when scaling to 5,000 points to preserve 60fps
  const sphereSegments = points.length > 1500 ? 8 : 14;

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
        <sphereGeometry args={[1, sphereSegments, sphereSegments]} />
        <meshPhysicalMaterial
          roughness={0.25}
          metalness={0.15}
          clearcoat={0.7}
          clearcoatRoughness={0.22}
        />
      </instancedMesh>

      {/* Centroid Labels */}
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
  const [lassoPath, setLassoPath] = useState<{ x: number; y: number }[]>([]);
  const [activePostId, setActivePostId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<THREE.Camera | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 800, height: 500 });
  const currentPositionsRef = useRef<Float32Array>(new Float32Array(0));
  const isDrawingLasso = useRef(false);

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
      if (next.has(pt.id)) next.delete(pt.id);
      else next.add(pt.id);
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!lassoMode || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    isDrawingLasso.current = true;
    setLassoPath([{ x: e.clientX - rect.left, y: e.clientY - rect.top }]);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!lassoMode || !isDrawingLasso.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setLassoPath((prev) => {
      const last = prev[prev.length - 1];
      if (!last || Math.hypot(x - last.x, y - last.y) > 4) {
        return [...prev, { x, y }];
      }
      return prev;
    });
  };

  const handlePointerUp = () => {
    if (!lassoMode || !isDrawingLasso.current) return;
    isDrawingLasso.current = false;

    if (lassoPath.length >= 3 && containerRef.current) {
      const width = containerRef.current.clientWidth;
      const height = containerRef.current.clientHeight;
      const cur = currentPositionsRef.current;
      const cam = cameraRef.current;
      const newlySelected = new Set(selectedIds);

      points.forEach((p, idx) => {
        let sx: number;
        let sy: number;

        if (!view2D && cam && cur.length >= (idx + 1) * 3) {
          // Exact 3D camera projection
          _projVec.set(cur[idx * 3], cur[idx * 3 + 1], cur[idx * 3 + 2]).project(cam);
          sx = ((_projVec.x + 1) / 2) * width;
          sy = ((-_projVec.y + 1) / 2) * height;
        } else {
          sx = ((p.x * 2.2 + 50) / 100) * width;
          sy = ((p.y * 2.2 + 50) / 100) * height;
        }

        if (pointInPolygon(sx, sy, lassoPath)) {
          newlySelected.add(p.id);
        }
      });

      setSelectedIds(newlySelected);
    }

    setLassoPath([]);
  };

  const selectedPostsList = useMemo(() => {
    return points.filter((p) => selectedIds.has(p.id));
  }, [points, selectedIds]);

  const lassoSvgPoints = useMemo(() => {
    if (lassoPath.length < 2) return "";
    return lassoPath.map((p) => `${p.x},${p.y}`).join(" ");
  }, [lassoPath]);

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="w-full h-full relative overflow-hidden bg-base font-sans rounded-xl border border-hairline select-none"
    >
      {/* Freehand SVG Lasso Polygon Overlay */}
      {lassoMode && lassoPath.length > 1 && (
        <svg className="pointer-events-none absolute inset-0 z-30 w-full h-full">
          <polygon
            points={lassoSvgPoints}
            fill="rgba(79, 163, 224, 0.14)"
            stroke="#4FA3E0"
            strokeWidth={1.75}
            strokeDasharray="4 3"
          />
        </svg>
      )}

      {/* Floating Top Controls */}
      <div className="absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            onClick={() => setLassoMode(!lassoMode)}
            aria-pressed={lassoMode}
            className={`px-3 py-1.5 border rounded font-mono text-[10px] tracking-[0.16em] uppercase flex items-center gap-1.5 backdrop-blur-md transition-colors ${
              lassoMode
                ? "bg-ion border-ion text-base font-semibold shadow-sm"
                : "bg-surface/90 border-hairline text-content-muted hover:text-content hover:border-ion"
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5" />
            <span>{lassoMode ? "LASSO ACTIVE" : "LASSO SELECT"}</span>
          </button>

          <button
            onClick={() => setView2D(!view2D)}
            className="px-3 py-1.5 bg-surface/90 border border-hairline hover:border-ion rounded font-mono text-[10px] tracking-[0.16em] uppercase text-content-muted hover:text-content flex items-center gap-1.5 backdrop-blur-md transition-colors"
          >
            {view2D ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{view2D ? "3D SPACE" : "2D FLAT"}</span>
          </button>
        </div>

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
          className={`w-full h-full ${lassoMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
          camera={{ position: [0, 0, 42], fov: 45 }}
          background="#07090D"
          shadowY={-16}
        >
          <CameraBridge cameraRef={cameraRef} sizeRef={sizeRef} />
          <OrbitControls enabled={!lassoMode} enableDamping dampingFactor={0.06} />
          <ScatterInstancedMesh
            points={points}
            clusters={clusters}
            selectedClusterId={activeCluster}
            hoveredPoint={hoveredPoint}
            setHoveredPoint={setHoveredPoint}
            selectedIds={selectedIds}
            onSelectPoint={handlePointClick}
            currentPositionsRef={currentPositionsRef}
          />
        </SceneShell>
      ) : (
        <div className="w-full h-full flex items-center justify-center p-8 bg-surface">
          <svg
            className="w-full h-full max-w-3xl max-h-[600px]"
            viewBox="-50 -50 100 100"
            role="img"
            aria-label="2D UMAP embedding scatter projection"
          >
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
                  className="cursor-pointer hover:stroke-content hover:stroke-1"
                  onClick={() => handlePointClick(pt)}
                />
              );
            })}
          </svg>
        </div>
      )}

      {/* Selected Posts Drawer */}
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
              className="text-content-muted hover:text-content p-1 rounded"
              title="Clear selection"
              aria-label="Clear selected posts"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {selectedPostsList.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePostId(p.post_id)}
                className="w-full text-left p-2.5 bg-raised/70 border border-hairline hover:border-ion/60 rounded text-xs space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between text-[10px] font-mono text-content-muted">
                  <span className="text-ion font-medium">@{p.user_id}</span>
                  <span>{p.likes} LIKES · READ →</span>
                </div>
                <p className="text-content/90 line-clamp-2 leading-relaxed">"{p.text}"</p>
              </button>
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
            <span className="px-2 py-0.5 text-[9px] font-mono tracking-wider uppercase border border-hairline rounded text-content-muted">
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
        {lassoMode ? "DRAW LASSO LOOP TO SELECT POSTS" : "CLICK POINT TO SELECT // ORBIT & ZOOM"}
      </div>

      <PostDetailModal
        postId={activePostId}
        onClose={() => setActivePostId(null)}
        onSelectPost={(pid) => setActivePostId(pid)}
      />
    </div>
  );
}
