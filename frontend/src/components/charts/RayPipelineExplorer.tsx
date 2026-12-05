"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  TrendingUp,
  TrendingDown,
  Users,
  Layers,
  Activity,
  ArrowUpRight,
  Heart,
  MessageSquare,
  Sparkles,
  Crosshair,
} from "lucide-react";
import { CommunityRayItem } from "@/types";
import { buildSmoothPath } from "@/lib/trendingUtils";

interface RayPipelineExplorerProps {
  rays: CommunityRayItem[];
  totalPosts?: number;
  totalUsers?: number;
  totalCommunities?: number;
  risingCount?: number;
  coolingCount?: number;
  datasetId?: number | null;
  onSelectPost?: (postId: string) => void;
  title?: string;
}

function formatCompact(val: number): string {
  if (val >= 1000) return `${(val / 1000).toFixed(1)}K`;
  return String(val);
}

export function RayPipelineExplorer({
  rays,
  totalPosts = 0,
  totalUsers = 0,
  totalCommunities = 0,
  risingCount = 0,
  coolingCount = 0,
  datasetId,
  onSelectPost,
  title = "COMMUNITY & TOPIC RAY PIPELINE",
}: RayPipelineExplorerProps) {
  const orderedRays = useMemo(
    () => [...rays].sort((a, b) => b.growth_rate - a.growth_rate || b.engagement_score - a.engagement_score),
    [rays]
  );

  const [selectedCommId, setSelectedCommId] = useState<number | null>(
    () => orderedRays[0]?.community_id ?? null
  );
  const [hoveredCommId, setHoveredCommId] = useState<number | null>(null);
  const [showAllTiles, setShowAllTiles] = useState(false);

  const activeCommId = useMemo(() => {
    if (hoveredCommId !== null && orderedRays.some((r) => r.community_id === hoveredCommId)) {
      return hoveredCommId;
    }
    if (selectedCommId !== null && orderedRays.some((r) => r.community_id === selectedCommId)) {
      return selectedCommId;
    }
    return orderedRays[0]?.community_id ?? null;
  }, [hoveredCommId, selectedCommId, orderedRays]);

  const activeRay = useMemo(
    () => orderedRays.find((r) => r.community_id === activeCommId) || orderedRays[0] || null,
    [orderedRays, activeCommId]
  );

  const positiveRays = useMemo(
    () => orderedRays.filter((r) => r.growth_rate >= 0),
    [orderedRays]
  );
  const negativeRays = useMemo(
    () => orderedRays.filter((r) => r.growth_rate < 0),
    [orderedRays]
  );

  // Featured right-column cards (12 high-impact communities across 2 staggered columns matching reference layout)
  const rightColumnRays = useMemo(() => {
    const posSlice = [...positiveRays]
      .sort((a, b) => b.member_count - a.member_count || b.growth_rate - a.growth_rate)
      .slice(0, 8);
    const negSlice = [...negativeRays]
      .sort((a, b) => b.member_count - a.member_count || a.growth_rate - b.growth_rate)
      .slice(0, 4);
    const combined = [...posSlice, ...negSlice];
    if (combined.length < 12) {
      for (const r of orderedRays) {
        if (combined.length >= 12) break;
        if (!combined.some((x) => x.community_id === r.community_id)) {
          combined.push(r);
        }
      }
    }
    return combined;
  }, [positiveRays, negativeRays, orderedRays]);

  const svgW = 920;
  const svgH = 600;
  const leftLabelX = 165;
  const originX = 188;
  const spineX = 710;
  const ladderEndX = 762;
  const rightEdgeX = 920;

  const posCount = positiveRays.length;
  const negCount = negativeRays.length;

  const baselineY = useMemo(() => {
    const total = Math.max(1, orderedRays.length);
    if (posCount === 0) return 56;
    if (negCount === 0) return svgH - 56;
    const ratio = posCount / total;
    return Math.round(64 + ratio * (svgH - 128));
  }, [orderedRays.length, posCount, negCount]);

  // Compute exact SVG trajectory for EVERY single community ray (60–80+ real rays!)
  const rayGeometries = useMemo(() => {
    const maxVolGlobal = Math.max(
      1,
      ...orderedRays.flatMap((r) => r.temporal_volume.map((v) => v.count))
    );

    const rightIdSet = new Map<number, number>();
    rightColumnRays.forEach((rc, idx) => rightIdSet.set(rc.community_id, idx));

    return orderedRays.map((r, idx) => {
      const isPositive = r.growth_rate >= 0;
      const numSteps = Math.max(2, r.temporal_volume.length);

      let spineY: number;
      if (isPositive) {
        const posIdx = positiveRays.findIndex((p) => p.community_id === r.community_id);
        const span = Math.max(36, baselineY - 26);
        spineY = 18 + ((posIdx + 0.5) / Math.max(1, posCount)) * span;
      } else {
        const negIdx = negativeRays.findIndex((n) => n.community_id === r.community_id);
        const span = Math.max(36, svgH - baselineY - 30);
        spineY = baselineY + 12 + ((negIdx + 0.5) / Math.max(1, negCount)) * span;
      }

      const maxDelta = spineY - baselineY;
      const pts: { x: number; y: number }[] = [];
      const volSlice = r.temporal_volume;

      for (let k = 0; k < numSteps; k++) {
        const frac = k / (numSteps - 1);
        const x = originX + frac * (spineX - originX);
        const rawCnt = volSlice[k]?.count ?? 0;
        const waveRatio = rawCnt / maxVolGlobal;
        // Distinct phase offset by community_id so rays weave visibly in layered depth
        const weave = Math.sin(frac * Math.PI * 2 + (r.community_id % 7) * 0.65) * 4.5;
        const smoothCurve = Math.pow(frac, 0.78);
        const burstLift = waveRatio * (isPositive ? -28 : 28);
        const y = baselineY + maxDelta * smoothCurve + (burstLift + weave) * Math.sin(frac * Math.PI);
        pts.push({ x, y: Math.max(10, Math.min(svgH - 12, y)) });
      }
      if (pts.length > 0) {
        pts[pts.length - 1] = { x: spineX, y: spineY };
      }

      const rayPath = buildSmoothPath(pts);
      const areaPath =
        pts.length > 1
          ? `${rayPath} L ${spineX} ${baselineY} L ${originX} ${baselineY} Z`
          : "";

      const rightIdx = rightIdSet.get(r.community_id);
      let connectorPath: string | null = null;
      if (rightIdx !== undefined) {
        // Connect to one of the 6 vertical row anchors on the right 2-column grid
        const colRow = Math.floor(rightIdx / 2);
        const targetCardY = ((colRow + 0.5) / 6) * svgH;
        const c1x = ladderEndX + 68;
        const c2x = rightEdgeX - 58;
        connectorPath = `M ${ladderEndX} ${spineY.toFixed(1)} C ${c1x.toFixed(
          1
        )} ${spineY.toFixed(1)}, ${c2x.toFixed(1)} ${targetCardY.toFixed(
          1
        )}, ${rightEdgeX} ${targetCardY.toFixed(1)}`;
      }

      const strokeColor =
        r.momentum_status === "SURGING"
          ? "#4DB6A0"
          : r.momentum_status === "COOLING"
          ? "#D96C75"
          : isPositive
          ? "#4FA3E0"
          : "#E8A33D";

      return {
        ray: r,
        idx,
        isPositive,
        color: strokeColor,
        rayPath,
        areaPath,
        spineY,
        connectorPath,
      };
    });
  }, [orderedRays, positiveRays, negativeRays, posCount, negCount, baselineY, rightColumnRays]);

  // Sample 22 evenly spaced community labels for the left axis rail so none overlap
  const leftAxisLabels = useMemo(() => {
    const maxLabels = 22;
    if (rayGeometries.length <= maxLabels) return rayGeometries;
    const step = (rayGeometries.length - 1) / (maxLabels - 1);
    const sampled = [];
    for (let i = 0; i < maxLabels; i++) {
      sampled.push(rayGeometries[Math.round(i * step)]);
    }
    return sampled;
  }, [rayGeometries]);

  const timelineDates = useMemo(
    () => orderedRays[0]?.temporal_volume.map((v) => v.date) || [],
    [orderedRays]
  );

  // Bottom dense tiles split into Rising/Surging on top and Cooling below (like screenshot)
  const risingTiles = useMemo(
    () => (showAllTiles ? positiveRays : positiveRays.slice(0, 12)),
    [positiveRays, showAllTiles]
  );
  const coolingTiles = useMemo(
    () => (showAllTiles ? negativeRays : negativeRays.slice(0, 12)),
    [negativeRays, showAllTiles]
  );

  if (orderedRays.length === 0) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* Main Full-Width Multi-Ray Telemetry Console */}
      <div className="glass-panel rounded-2xl border border-hairline overflow-hidden bg-surface/95 shadow-soft-depth">
        {/* Console Header Bar */}
        <div className="px-5 py-3.5 border-b border-hairline bg-raised/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 font-mono text-[10px]">
            <span className="inline-flex items-center gap-2 tracking-[0.2em] uppercase text-ion font-semibold">
              <Activity className="w-3.5 h-3.5 text-teal" />
              {title}
            </span>
            <span className="px-2 py-0.5 rounded bg-base border border-hairline text-content-muted">
              {totalCommunities || orderedRays.length} COMMUNITIES · {totalUsers} ACTORS ·{" "}
              {totalPosts} POSTS
            </span>
            {orderedRays[0] && (
              <span className="hidden xl:inline-flex items-center gap-1.5 text-teal">
                ▲ TOP MOVER: <strong className="text-content">{orderedRays[0].name}</strong>{" "}
                (+{orderedRays[0].growth_rate}%)
              </span>
            )}
          </div>

          <div className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-wider">
            <span className="flex items-center gap-1.5 text-teal font-bold">
              <TrendingUp className="w-3.5 h-3.5" />
              RISING {risingCount || posCount}
            </span>
            <span className="flex items-center gap-1.5 text-rose font-bold">
              <TrendingDown className="w-3.5 h-3.5" />
              COOLING {coolingCount || negCount}
            </span>
          </div>
        </div>

        {/* Interactive Multi-Ray Pipeline + Staggered 2-Column Right Cards */}
        <div className="p-3 sm:p-4 bg-[#06080C]">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
            {/* Dense Ray SVG Visualization */}
            <div className="xl:col-span-8 relative min-h-[460px] sm:min-h-[600px] bg-[#07090D] rounded-xl border border-hairline/70 overflow-hidden">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                preserveAspectRatio="none"
                className="w-full h-[460px] sm:h-[600px] select-none"
                role="img"
                aria-label="Dense multi-community ray pipeline visualization"
              >
                <defs>
                  <linearGradient id="densePosGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#4FA3E0" stopOpacity="0.03" />
                    <stop offset="65%" stopColor="#4DB6A0" stopOpacity="0.11" />
                    <stop offset="100%" stopColor="#4DB6A0" stopOpacity="0.22" />
                  </linearGradient>
                  <linearGradient id="denseNegGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#E8A33D" stopOpacity="0.03" />
                    <stop offset="65%" stopColor="#D96C75" stopOpacity="0.12" />
                    <stop offset="100%" stopColor="#D96C75" stopOpacity="0.24" />
                  </linearGradient>
                </defs>

                {/* Faint Grid Lines */}
                {[0.15, 0.3, 0.45, 0.7, 0.85].map((f, gi) => (
                  <line
                    key={gi}
                    x1={originX}
                    y1={svgH * f}
                    x2={spineX}
                    y2={svgH * f}
                    stroke="rgba(190, 215, 255, 0.05)"
                    strokeDasharray="2 4"
                  />
                ))}

                {/* 0% Horizon Axis */}
                <line
                  x1={10}
                  y1={baselineY}
                  x2={ladderEndX}
                  y2={baselineY}
                  stroke="rgba(232, 238, 246, 0.35)"
                  strokeWidth={1.3}
                />
                <text
                  x={12}
                  y={baselineY - 5}
                  fill="#8C9BB0"
                  fontSize="9.5"
                  fontFamily="monospace"
                >
                  0%
                </text>

                {/* Left Axis Vertical Accent Bars (Teal Top / Rose Bottom) */}
                <line x1={6} y1={14} x2={6} y2={baselineY - 4} stroke="#4DB6A0" strokeWidth={2.5} />
                <line x1={6} y1={baselineY + 4} x2={6} y2={svgH - 14} stroke="#D96C75" strokeWidth={2.5} />

                {/* Vertical Spine Column & Ladder Borders */}
                <rect
                  x={spineX}
                  y={14}
                  width={ladderEndX - spineX}
                  height={svgH - 28}
                  fill="rgba(14, 18, 25, 0.72)"
                  stroke="rgba(190, 215, 255, 0.25)"
                  strokeWidth={1}
                />

                {/* Sampled Left Rail Community Labels + Faint Leader Lines */}
                {leftAxisLabels.map((item) => {
                  const isActive = item.ray.community_id === activeCommId;
                  const shortName =
                    item.ray.name.length > 16 ? `${item.ray.name.slice(0, 15)}…` : item.ray.name;
                  return (
                    <g
                      key={`left-${item.ray.community_id}`}
                      className="cursor-pointer"
                      onClick={() => setSelectedCommId(item.ray.community_id)}
                      onMouseEnter={() => setHoveredCommId(item.ray.community_id)}
                      onMouseLeave={() => setHoveredCommId(null)}
                    >
                      <line
                        x1={leftLabelX + 4}
                        y1={item.spineY}
                        x2={originX + 18}
                        y2={item.spineY}
                        stroke={item.color}
                        strokeOpacity={isActive ? 0.7 : 0.14}
                        strokeWidth={0.8}
                      />
                      <text
                        x={14}
                        y={item.spineY + 3}
                        fill={isActive ? "#E8EEF6" : "#8C9BB0"}
                        fontSize="8.5"
                        fontWeight={isActive ? "bold" : "normal"}
                        fontFamily="monospace"
                      >
                        {shortName}
                      </text>
                      <text
                        x={leftLabelX}
                        y={item.spineY + 3}
                        textAnchor="end"
                        fill={item.isPositive ? "#4DB6A0" : "#D96C75"}
                        fontSize="8.5"
                        fontWeight="bold"
                        fontFamily="monospace"
                      >
                        {item.ray.growth_rate >= 0
                          ? `+${Math.round(item.ray.growth_rate)}%`
                          : `${Math.round(item.ray.growth_rate)}%`}
                      </text>
                    </g>
                  );
                })}

                {/* ALL Community Rays (80+ dense real rays!) + Ladder Ticks + Connector Bezier */}
                {[...rayGeometries]
                  .sort((a, b) =>
                    a.ray.community_id === activeCommId
                      ? 1
                      : b.ray.community_id === activeCommId
                      ? -1
                      : 0
                  )
                  .map((g) => {
                    const isActive = g.ray.community_id === activeCommId;
                    const baseOp = activeCommId !== null && !isActive ? 0.42 : 1.0;

                    return (
                      <g
                        key={g.ray.community_id}
                        style={{ opacity: baseOp }}
                        className="cursor-pointer"
                        onClick={() => setSelectedCommId(g.ray.community_id)}
                        onMouseEnter={() => setHoveredCommId(g.ray.community_id)}
                        onMouseLeave={() => setHoveredCommId(null)}
                      >
                        {/* Layered Ribbon Glow Fill */}
                        {g.areaPath && (
                          <path
                            d={g.areaPath}
                            fill={g.isPositive ? "url(#densePosGrad)" : "url(#denseNegGrad)"}
                            fillOpacity={isActive ? 0.85 : 0.18}
                          />
                        )}

                        {/* Hitbox for effortless clicking */}
                        <path
                          d={g.rayPath}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={10}
                        />

                        {/* Real Community Momentum Ray */}
                        <path
                          d={g.rayPath}
                          fill="none"
                          stroke={isActive ? "#E8EEF6" : g.color}
                          strokeWidth={isActive ? 2.5 : 0.95}
                          strokeOpacity={isActive ? 1 : 0.72}
                        />

                        {/* Horizontal Spine Ladder Rung */}
                        <line
                          x1={spineX + 2}
                          y1={g.spineY}
                          x2={ladderEndX - 2}
                          y2={g.spineY}
                          stroke={isActive ? "#E8EEF6" : g.color}
                          strokeWidth={isActive ? 2 : 0.85}
                          strokeOpacity={isActive ? 1 : 0.55}
                        />

                        {/* Bezier Connector Pipe to Right Community Cards */}
                        {g.connectorPath && (
                          <path
                            d={g.connectorPath}
                            fill="none"
                            stroke={isActive ? "#E8EEF6" : g.color}
                            strokeWidth={isActive ? 2.2 : 0.9}
                            strokeOpacity={isActive ? 1 : 0.48}
                          />
                        )}

                        {isActive && (
                          <circle
                            cx={spineX}
                            cy={g.spineY}
                            r={4.5}
                            fill={g.color}
                            stroke="#E8EEF6"
                            strokeWidth={1.5}
                          />
                        )}
                      </g>
                    );
                  })}

                {/* Timeline Footer Dates */}
                {timelineDates.map((d, di) => {
                  const x = originX + (di / Math.max(1, timelineDates.length - 1)) * (spineX - originX);
                  if (
                    di !== 0 &&
                    di !== Math.floor(timelineDates.length / 2) &&
                    di !== timelineDates.length - 1
                  ) {
                    return null;
                  }
                  return (
                    <text
                      key={d}
                      x={x}
                      y={svgH - 4}
                      textAnchor="middle"
                      fill="#68768C"
                      fontSize="8.5"
                      fontFamily="monospace"
                    >
                      {d}
                    </text>
                  );
                })}
              </svg>
            </div>

            {/* Right 2-Column Staggered Grid of Mini-Chart Community Cards (Matching Reference Image) */}
            <div className="xl:col-span-4 grid grid-cols-2 gap-2 min-h-[460px] sm:min-h-[600px]">
              {rightColumnRays.map((rc) => {
                const isActive = rc.community_id === activeCommId;
                const isPos = rc.growth_rate >= 0;
                const accent = isPos ? "#4DB6A0" : "#D96C75";
                const vals = rc.temporal_volume.map((v) => v.count);
                const maxV = Math.max(1, ...vals);
                const pts = vals.map((v, i) => ({
                  x: (i / Math.max(1, vals.length - 1)) * 120,
                  y: 34 - (v / maxV) * 28,
                }));
                const sp = buildSmoothPath(pts);
                const sa = pts.length > 1 ? `${sp} L 120 38 L 0 38 Z` : "";

                return (
                  <button
                    key={rc.community_id}
                    type="button"
                    onClick={() => setSelectedCommId(rc.community_id)}
                    onMouseEnter={() => setHoveredCommId(rc.community_id)}
                    onMouseLeave={() => setHoveredCommId(null)}
                    className={`p-2.5 rounded-lg border text-left flex flex-col justify-between transition-all cursor-pointer ${
                      isActive
                        ? isPos
                          ? "bg-teal/15 border-teal shadow-glass"
                          : "bg-rose/15 border-rose shadow-glass"
                        : isPos
                        ? "bg-[#0B1218] border-teal/30 hover:border-teal/70"
                        : "bg-[#140B0E] border-rose/30 hover:border-rose/70"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-content truncate">
                        {rc.name}
                      </span>
                      <span
                        className={`font-mono text-[9px] px-1 rounded shrink-0 ${
                          isPos ? "bg-teal/20 text-teal" : "bg-rose/20 text-rose"
                        }`}
                      >
                        {rc.member_count}
                      </span>
                    </div>

                    <div className="flex items-end justify-between gap-1 pt-1">
                      <span
                        className={`font-mono text-[11px] font-bold tabular-nums ${
                          isPos ? "text-teal" : "text-rose"
                        }`}
                      >
                        {isPos ? `+${rc.growth_rate}%` : `${rc.growth_rate}%`}
                      </span>
                      {vals.length > 1 && (
                        <svg viewBox="0 0 120 38" className="w-16 h-7 shrink-0">
                          {sa && <path d={sa} fill={accent} fillOpacity={0.22} />}
                          <path d={sp} fill="none" stroke={accent} strokeWidth={1.6} />
                        </svg>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Selected Ray -> Top Community & News Briefing Drawer */}
        {activeRay && (
          <div className="p-5 sm:p-6 border-t border-hairline bg-surface space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-hairline">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] tracking-[0.2em] uppercase">
                  <span className="px-2 py-0.5 rounded border border-teal/40 bg-teal/10 text-teal flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    SELECTED COMMUNITY RAY
                  </span>
                  <span className="text-content-muted">
                    {activeRay.member_count} MEMBERS · {activeRay.post_count} POSTS · DENSITY{" "}
                    {activeRay.internal_density}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeRay.color }}
                  />
                  <h3 className="font-display text-lg sm:text-2xl text-content tracking-wide">
                    {activeRay.name}
                  </h3>
                  <span
                    className={`font-mono text-xs font-bold px-2.5 py-0.5 rounded border ${
                      activeRay.growth_rate >= 0
                        ? "border-teal/40 bg-teal/10 text-teal"
                        : "border-rose/40 bg-rose/10 text-rose"
                    }`}
                  >
                    {activeRay.growth_rate >= 0
                      ? `+${activeRay.growth_rate}%`
                      : `${activeRay.growth_rate}%`}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0 font-mono text-[10px]">
                <Link
                  href={`/dashboard/network?community=${activeRay.community_id}`}
                  className="px-3.5 py-2 rounded-lg border border-ion/50 text-ion hover:bg-ion hover:text-base uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>FOCUS COMMUNITY IN 3D</span>
                </Link>
                {activeRay.top_topic_id !== null && (
                  <Link
                    href={`/dashboard/trending/${activeRay.top_topic_id}${
                      datasetId ? `?dataset_id=${datasetId}` : ""
                    }`}
                    className="px-3.5 py-2 rounded-lg bg-surface border border-hairline hover:border-ion text-content uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                  >
                    <span>TOPIC: {activeRay.top_topic_name.split(":")[0]}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-teal" />
                  </Link>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4 p-4 bg-raised/60 border border-hairline rounded-xl space-y-3 font-mono">
                <div className="text-[10px] tracking-[0.18em] uppercase text-content-muted flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-ion" />
                  COMMUNITY TELEMETRY
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 bg-base rounded-lg border border-hairline">
                    <div className="text-[9px] text-content-muted uppercase">PRIMARY TOPIC</div>
                    <div className="text-ion font-semibold truncate mt-0.5">
                      {activeRay.top_topic_name}
                    </div>
                  </div>
                  <div className="p-2.5 bg-base rounded-lg border border-hairline">
                    <div className="text-[9px] text-content-muted uppercase">ENGAGEMENT</div>
                    <div className="text-amber font-bold mt-0.5">
                      {activeRay.engagement_score.toLocaleString()} pts
                    </div>
                  </div>
                </div>
                {activeRay.top_actor && (
                  <div className="p-2.5 bg-base rounded-lg border border-hairline flex items-center justify-between text-xs">
                    <span className="text-content-muted">
                      TOP HUB:{" "}
                      <strong className="text-teal">@{activeRay.top_actor.username}</strong>
                    </span>
                    <span className="text-[10px] text-ion">
                      PR {activeRay.top_actor.pagerank}
                    </span>
                  </div>
                )}
              </div>

              <div className="lg:col-span-8 space-y-2.5">
                <div className="font-mono text-[10px] tracking-[0.18em] uppercase text-content-muted flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-teal" />
                  REAL DISCUSSIONS FROM THIS COMMUNITY (CLICK TO READ ARTICLE)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeRay.top_posts.map((post) => (
                    <button
                      key={post.post_id}
                      type="button"
                      onClick={() => onSelectPost?.(post.post_id)}
                      className="text-left p-3.5 bg-raised/70 border border-hairline hover:border-ion/60 rounded-xl space-y-1.5 transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] text-content-muted">
                        <span className="text-ion font-semibold">@{post.author}</span>
                        <span className="text-[9px] text-teal">READ →</span>
                      </div>
                      <p className="text-xs text-content line-clamp-2 leading-relaxed">
                        &ldquo;{post.text}&rdquo;
                      </p>
                      <div className="flex items-center gap-3 font-mono text-[10px] text-content-muted tabular-nums">
                        <span className="flex items-center gap-1">
                          <Heart className="w-3 h-3 text-rose" /> {post.likes}
                        </span>
                        <span className="flex items-center gap-1">
                          <MessageSquare className="w-3 h-3 text-ion" /> {post.comments}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Massive Multi-Row Sparkline Tiles Grid (Teal Surging Rows -> Rose Cooling Rows) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted">
            ALL COMMUNITY SPARKLINE STREAMS ({orderedRays.length} REAL COMMUNITIES)
          </div>
          {orderedRays.length > 24 && (
            <button
              type="button"
              onClick={() => setShowAllTiles((s) => !s)}
              className="px-3 py-1 rounded border border-ion/40 font-mono text-[10px] uppercase tracking-wider text-ion hover:bg-ion hover:text-base transition-colors cursor-pointer"
            >
              {showAllTiles ? "SHOW TOP 24" : `SHOW ALL ${orderedRays.length} COMMUNITIES`}
            </button>
          )}
        </div>

        {/* Teal / Ion Rising Rows */}
        {risingTiles.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
            {risingTiles.map((r) => {
              const isSelected = r.community_id === activeCommId;
              const vals = r.temporal_volume.map((v) => v.count);
              const maxV = Math.max(1, ...vals);
              const pts = vals.map((v, i) => ({
                x: (i / Math.max(1, vals.length - 1)) * 130,
                y: 40 - (v / maxV) * 32,
              }));
              const sp = buildSmoothPath(pts);
              const sa = pts.length > 1 ? `${sp} L 130 44 L 0 44 Z` : "";

              return (
                <button
                  key={r.community_id}
                  type="button"
                  onClick={() => setSelectedCommId(r.community_id)}
                  className={`text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between space-y-2 cursor-pointer ${
                    isSelected
                      ? "bg-teal/20 border-teal ring-1 ring-teal/50"
                      : "bg-teal/10 border-teal/30 hover:border-teal/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-mono text-[10.5px] font-bold text-content truncate">
                      {r.name}
                    </span>
                    <span className="font-mono text-[8px] px-1.5 py-0.5 rounded bg-teal/20 text-teal uppercase shrink-0">
                      {r.momentum_status}
                    </span>
                  </div>

                  <div className="flex items-end justify-between gap-2">
                    <span className="font-mono text-lg font-bold text-teal tabular-nums leading-none">
                      +{r.growth_rate}%
                    </span>
                    {vals.length > 1 && (
                      <svg viewBox="0 0 130 44" className="w-20 h-9 shrink-0">
                        {sa && <path d={sa} fill="#4DB6A0" fillOpacity={0.22} />}
                        <path d={sp} fill="none" stroke="#4DB6A0" strokeWidth={1.7} />
                      </svg>
                    )}
                  </div>

                  <div className="pt-1.5 border-t border-teal/20 flex items-center justify-between font-mono text-[9px] text-content-muted tabular-nums">
                    <span>{r.member_count} nodes</span>
                    <span>{formatCompact(r.engagement_score)} eng</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Rose / Amber Cooling Rows */}
        {coolingTiles.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
            {coolingTiles.map((r) => {
              const isSelected = r.community_id === activeCommId;
              const vals = r.temporal_volume.map((v) => v.count);
              const maxV = Math.max(1, ...vals);
              const pts = vals.map((v, i) => ({
                x: (i / Math.max(1, vals.length - 1)) * 130,
                y: 40 - (v / maxV) * 32,
              }));
              const sp = buildSmoothPath(pts);
              const sa = pts.length > 1 ? `${sp} L 130 44 L 0 44 Z` : "";

              return (
                <button
                  key={r.community_id}
                  type="button"
                  onClick={() => setSelectedCommId(r.community_id)}
                  className={`text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between space-y-2 cursor-pointer ${
                    isSelected
                      ? "bg-rose/20 border-rose ring-1 ring-rose/50"
                      : "bg-rose/10 border-rose/30 hover:border-rose/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-mono text-[10.5px] font-bold text-content truncate">
                      {r.name}
                    </span>
                    <span className="font-mono text-[8px] px-1.5 py-0.5 rounded bg-rose/20 text-rose uppercase shrink-0">
                      COOLING
                    </span>
                  </div>

                  <div className="flex items-end justify-between gap-2">
                    <span className="font-mono text-lg font-bold text-rose tabular-nums leading-none">
                      {r.growth_rate}%
                    </span>
                    {vals.length > 1 && (
                      <svg viewBox="0 0 130 44" className="w-20 h-9 shrink-0">
                        {sa && <path d={sa} fill="#D96C75" fillOpacity={0.22} />}
                        <path d={sp} fill="none" stroke="#D96C75" strokeWidth={1.7} />
                      </svg>
                    )}
                  </div>

                  <div className="pt-1.5 border-t border-rose/20 flex items-center justify-between font-mono text-[9px] text-content-muted tabular-nums">
                    <span>{r.member_count} nodes</span>
                    <span>{formatCompact(r.engagement_score)} eng</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
