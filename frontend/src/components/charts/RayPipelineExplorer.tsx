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
} from "lucide-react";
import { TrendingTopicItem } from "@/types";
import { buildSmoothPath } from "@/lib/trendingUtils";

interface RayPipelineExplorerProps {
  topics: TrendingTopicItem[];
  totalPosts?: number;
  totalUsers?: number;
  totalCommunities?: number;
  datasetId?: number | null;
  onSelectPost?: (postId: string) => void;
  title?: string;
  subtitle?: string;
}

function formatCompact(val: number): string {
  if (val >= 1000) return `${(val / 1000).toFixed(1)}K`;
  return String(val);
}

export function RayPipelineExplorer({
  topics,
  totalPosts = 0,
  totalUsers = 0,
  totalCommunities = 0,
  datasetId,
  onSelectPost,
  title = "LIVE TELEMETRY RAY PIPELINE",
  subtitle = "CLICK ANY TOPIC STREAM RAY TO INSPECT ITS TOP DRIVING COMMUNITY, VELOCITY & NEWS ARTICLES",
}: RayPipelineExplorerProps) {
  // Order rays from highest surging velocity (+) down to steepest cooling (-)
  const orderedTopics = useMemo(() => {
    return [...topics].sort((a, b) => b.growth_rate - a.growth_rate).slice(0, 12);
  }, [topics]);

  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(
    () => orderedTopics[0]?.topic_id ?? null
  );
  const [hoveredTopicId, setHoveredTopicId] = useState<number | null>(null);
  const [hoverDateIdx, setHoverDateIdx] = useState<number | null>(null);

  const activeTopicId = useMemo(() => {
    if (hoveredTopicId !== null && orderedTopics.some((t) => t.topic_id === hoveredTopicId)) {
      return hoveredTopicId;
    }
    if (selectedTopicId !== null && orderedTopics.some((t) => t.topic_id === selectedTopicId)) {
      return selectedTopicId;
    }
    return orderedTopics[0]?.topic_id ?? null;
  }, [hoveredTopicId, selectedTopicId, orderedTopics]);

  const activeTopic = useMemo(
    () => orderedTopics.find((t) => t.topic_id === activeTopicId) || orderedTopics[0] || null,
    [orderedTopics, activeTopicId]
  );

  const positiveTopics = useMemo(
    () => orderedTopics.filter((t) => t.growth_rate >= 0),
    [orderedTopics]
  );
  const negativeTopics = useMemo(
    () => orderedTopics.filter((t) => t.growth_rate < 0),
    [orderedTopics]
  );

  // SVG geometry dimensions
  const svgW = 840;
  const svgH = 480;
  const originX = 48;
  const spineX = 640;
  const rightEdgeX = 840;

  const posCount = positiveTopics.length;
  const negCount = negativeTopics.length;

  // Compute baseline divider Y proportionally between positive rays (above) and negative rays (below)
  const baselineY = useMemo(() => {
    const total = Math.max(1, orderedTopics.length);
    if (posCount === 0) return 68;
    if (negCount === 0) return svgH - 64;
    const ratio = posCount / total;
    return Math.round(70 + ratio * (svgH - 130));
  }, [orderedTopics.length, posCount, negCount]);

  // Compute coordinates for every ray cleanly from its real daily temporal_volume
  const rayGeometries = useMemo(() => {
    const maxVolGlobal = Math.max(
      1,
      ...orderedTopics.flatMap((t) => t.temporal_volume.map((v) => v.count))
    );

    return orderedTopics.map((t, idx) => {
      const isPositive = t.growth_rate >= 0;
      const numSteps = Math.max(2, t.temporal_volume.length);
      const cardY = ((idx + 0.5) / Math.max(1, orderedTopics.length)) * svgH;

      let spineY: number;
      if (isPositive) {
        const posIdx = positiveTopics.findIndex((p) => p.topic_id === t.topic_id);
        const span = Math.max(40, baselineY - 34);
        spineY = 26 + ((posIdx + 0.5) / Math.max(1, posCount)) * span;
      } else {
        const negIdx = negativeTopics.findIndex((n) => n.topic_id === t.topic_id);
        const span = Math.max(40, svgH - baselineY - 34);
        spineY = baselineY + 14 + ((negIdx + 0.5) / Math.max(1, negCount)) * span;
      }

      const maxDelta = spineY - baselineY;
      const pts: { x: number; y: number }[] = [];
      const volSlice = t.temporal_volume;

      for (let k = 0; k < numSteps; k++) {
        const frac = k / (numSteps - 1);
        const x = originX + frac * (spineX - originX);
        const rawCnt = volSlice[k]?.count ?? 0;
        const waveRatio = rawCnt / maxVolGlobal;
        // Blend smooth directional growth progression + real daily burst modulation
        const smoothCurve = Math.pow(frac, 0.72);
        const burstLift = waveRatio * (isPositive ? -16 : 16);
        const y = baselineY + maxDelta * smoothCurve + burstLift * Math.sin(frac * Math.PI);
        pts.push({ x, y: Math.max(14, Math.min(svgH - 14, y)) });
      }

      // Ensure final point anchors right onto the vertical spine node
      if (pts.length > 0) {
        pts[pts.length - 1] = { x: spineX, y: spineY };
      }

      const rayPath = buildSmoothPath(pts);
      const areaPath =
        pts.length > 1
          ? `${rayPath} L ${spineX} ${baselineY} L ${originX} ${baselineY} Z`
          : "";

      const midX = (spineX + rightEdgeX) / 2;
      const connectorPath = `M ${spineX} ${spineY.toFixed(1)} C ${midX.toFixed(1)} ${spineY.toFixed(
        1
      )}, ${midX.toFixed(1)} ${cardY.toFixed(1)}, ${rightEdgeX} ${cardY.toFixed(1)}`;

      const color =
        t.momentum_status === "SURGING"
          ? "#4DB6A0"
          : t.momentum_status === "COOLING"
          ? "#D96C75"
          : t.growth_rate >= 0
          ? "#4FA3E0"
          : "#E8A33D";

      return {
        topic: t,
        idx,
        isPositive,
        color,
        pts,
        rayPath,
        areaPath,
        connectorPath,
        spineY,
        cardY,
        topComm: t.top_communities?.[0] || null,
      };
    });
  }, [orderedTopics, positiveTopics, negativeTopics, posCount, negCount, baselineY]);

  const timelineDates = useMemo(
    () => orderedTopics[0]?.temporal_volume.map((v) => v.date) || [],
    [orderedTopics]
  );

  if (orderedTopics.length === 0) {
    return null;
  }

  const activeTopCommunity = activeTopic?.top_communities?.[0] || null;

  return (
    <div className="space-y-6">
      {/* Main Pipeline Card */}
      <div className="glass-panel rounded-2xl border border-hairline overflow-hidden bg-surface/95 shadow-soft-depth">
        {/* Top Pipeline Telemetry Header */}
        <div className="px-5 py-3.5 border-b border-hairline bg-raised/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 font-mono text-[10px] tracking-[0.22em] uppercase text-ion">
              <Activity className="w-3.5 h-3.5 text-teal" />
              {title}
            </span>
            <span className="hidden md:inline font-mono text-[10px] text-content-muted">
              {totalPosts > 0 ? `${totalPosts} POSTS · ` : ""}
              {totalCommunities > 0 ? `${totalCommunities} COMMUNITIES · ` : ""}
              {totalUsers > 0 ? `${totalUsers} ACTORS` : `${orderedTopics.length} ACTIVE RAYS`}
            </span>
          </div>

          <div className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-wider">
            <span className="flex items-center gap-1.5 text-teal font-semibold">
              <TrendingUp className="w-3.5 h-3.5" />
              SURGING/UP: {positiveTopics.length}
            </span>
            <span className="flex items-center gap-1.5 text-rose font-semibold">
              <TrendingDown className="w-3.5 h-3.5" />
              COOLING/DOWN: {negativeTopics.length}
            </span>
          </div>
        </div>

        <div className="px-5 py-2 border-b border-hairline/60 bg-base/40 font-mono text-[9px] tracking-[0.2em] uppercase text-content-muted">
          {subtitle}
        </div>

        {/* Synchronized Pipeline Stage: SVG Rays + Spine + Bezier Connectors -> Real Community Cards */}
        <div className="p-4 sm:p-5 bg-base/80">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            {/* Center-Left Ray SVG Canvas */}
            <div className="lg:col-span-8 relative min-h-[380px] sm:min-h-[480px] bg-base rounded-xl border border-hairline/70 overflow-hidden">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                preserveAspectRatio="none"
                className="w-full h-[380px] sm:h-[480px] select-none"
                role="img"
                aria-label="Interactive ray pipeline telemetry chart"
              >
                <defs>
                  <linearGradient id="rayGradPos" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#4FA3E0" stopOpacity="0.06" />
                    <stop offset="65%" stopColor="#4DB6A0" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#4DB6A0" stopOpacity="0.32" />
                  </linearGradient>
                  <linearGradient id="rayGradNeg" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#E8A33D" stopOpacity="0.06" />
                    <stop offset="65%" stopColor="#D96C75" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#D96C75" stopOpacity="0.32" />
                  </linearGradient>
                </defs>

                {/* Subtle Horizontal Grid Lines */}
                {[0.18, 0.36, 0.64, 0.82].map((frac, gi) => (
                  <line
                    key={gi}
                    x1={originX}
                    y1={svgH * frac}
                    x2={spineX}
                    y2={svgH * frac}
                    stroke="rgba(190, 215, 255, 0.06)"
                    strokeDasharray="3 4"
                  />
                ))}

                {/* Baseline 0% Axis */}
                <line
                  x1={12}
                  y1={baselineY}
                  x2={spineX}
                  y2={baselineY}
                  stroke="rgba(232, 238, 246, 0.28)"
                  strokeWidth={1.2}
                />
                <text
                  x={14}
                  y={baselineY - 6}
                  fill="#8C9BB0"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  0%
                </text>

                {/* Vertical Termination Spine */}
                <line
                  x1={spineX}
                  y1={16}
                  x2={spineX}
                  y2={svgH - 16}
                  stroke="rgba(190, 215, 255, 0.32)"
                  strokeWidth={1.5}
                />

                {/* Render Non-Active Rays first, Active Ray on top */}
                {[...rayGeometries]
                  .sort((a, b) =>
                    a.topic.topic_id === activeTopicId
                      ? 1
                      : b.topic.topic_id === activeTopicId
                      ? -1
                      : 0
                  )
                  .map((ray) => {
                    const isActive = ray.topic.topic_id === activeTopicId;
                    const opacity = activeTopicId === null ? 0.85 : isActive ? 1 : 0.22;

                    return (
                      <g
                        key={ray.topic.topic_id}
                        style={{ opacity }}
                        className="cursor-pointer transition-opacity duration-200"
                        onClick={() => setSelectedTopicId(ray.topic.topic_id)}
                        onMouseEnter={() => setHoveredTopicId(ray.topic.topic_id)}
                        onMouseLeave={() => setHoveredTopicId(null)}
                      >
                        {/* Ribbon Glow Fill */}
                        {ray.areaPath && (
                          <path
                            d={ray.areaPath}
                            fill={ray.isPositive ? "url(#rayGradPos)" : "url(#rayGradNeg)"}
                            fillOpacity={isActive ? 0.95 : 0.25}
                          />
                        )}

                        {/* Invisible Thick Hitbox so any ray is easy to tap */}
                        <path
                          d={ray.rayPath}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={14}
                        />

                        {/* Main Luminous Momentum Ray */}
                        <path
                          d={ray.rayPath}
                          fill="none"
                          stroke={ray.color}
                          strokeWidth={isActive ? 2.8 : 1.5}
                          strokeLinecap="round"
                        />

                        {/* Connector Bezier Pipeline to Right Community Card */}
                        <path
                          d={ray.connectorPath}
                          fill="none"
                          stroke={ray.color}
                          strokeWidth={isActive ? 2.2 : 1.0}
                          strokeDasharray={isActive ? undefined : "3 3"}
                        />

                        {/* Spine Anchor Dot */}
                        <circle
                          cx={spineX}
                          cy={ray.spineY}
                          r={isActive ? 5 : 3}
                          fill={ray.color}
                          stroke="#07090D"
                          strokeWidth={1.5}
                        />

                        {/* Active Ray Left Telemetry Tag */}
                        {isActive && (
                          <g>
                            <text
                              x={16}
                              y={Math.max(22, Math.min(svgH - 22, ray.spineY))}
                              fill={ray.color}
                              fontSize="10.5"
                              fontWeight="bold"
                              fontFamily="monospace"
                            >
                              {ray.topic.growth_rate >= 0
                                ? `+${ray.topic.growth_rate}%`
                                : `${ray.topic.growth_rate}%`}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}

                {/* Chronological Hover Scrubber across dates */}
                {timelineDates.map((d, di) => {
                  const x = originX + (di / Math.max(1, timelineDates.length - 1)) * (spineX - originX);
                  const w = (spineX - originX) / Math.max(1, timelineDates.length);
                  return (
                    <g key={d}>
                      {hoverDateIdx === di && (
                        <line
                          x1={x}
                          y1={14}
                          x2={x}
                          y2={svgH - 14}
                          stroke="rgba(79, 163, 224, 0.4)"
                          strokeDasharray="3 3"
                        />
                      )}
                      <rect
                        x={x - w / 2}
                        y={0}
                        width={w}
                        height={svgH}
                        fill="transparent"
                        className="pointer-events-none"
                      />
                      {(di === 0 || di === Math.floor(timelineDates.length / 2) || di === timelineDates.length - 1) && (
                        <text
                          x={x}
                          y={svgH - 6}
                          textAnchor="middle"
                          fill="#68768C"
                          fontSize="9"
                          fontFamily="monospace"
                        >
                          {d}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* Date quick readout pill */}
              {timelineDates.length > 0 && (
                <div className="absolute top-2.5 left-3 font-mono text-[9px] uppercase tracking-[0.18em] text-content-muted bg-surface/85 px-2.5 py-1 rounded border border-hairline pointer-events-none">
                  WINDOW: {timelineDates[0]} → {timelineDates[timelineDates.length - 1]}
                </div>
              )}
            </div>

            {/* Right Column: Connected Top Driving Community Pills (Aligned Row-by-Row with Spine!) */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-1.5 min-h-[380px] sm:min-h-[480px]">
              {rayGeometries.map((ray) => {
                const isActive = ray.topic.topic_id === activeTopicId;
                const commName = ray.topComm?.name || ray.topic.topic_name;
                return (
                  <button
                    key={ray.topic.topic_id}
                    type="button"
                    onClick={() => setSelectedTopicId(ray.topic.topic_id)}
                    onMouseEnter={() => setHoveredTopicId(ray.topic.topic_id)}
                    onMouseLeave={() => setHoveredTopicId(null)}
                    className={`w-full flex-1 px-3 py-1.5 rounded-lg border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                      isActive
                        ? "bg-raised border-ion shadow-glass scale-[1.01]"
                        : "bg-surface/85 border-hairline/80 hover:border-ion/50 opacity-80 hover:opacity-100"
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: ray.color }}
                      />
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] font-bold text-content truncate">
                          {commName}
                        </div>
                        <div className="font-mono text-[8.5px] text-content-muted truncate">
                          {ray.topic.topic_name}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 font-mono">
                      {ray.topComm && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-base border border-hairline text-ion">
                          {ray.topComm.share_pct}%
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-bold tabular-nums ${
                          ray.isPositive ? "text-teal" : "text-rose"
                        }`}
                      >
                        {ray.topic.growth_rate >= 0
                          ? `+${ray.topic.growth_rate}%`
                          : `${ray.topic.growth_rate}%`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Selected Ray -> Top Driving Community & Live Project Intelligence Spotlight */}
        {activeTopic && (
          <div className="p-5 sm:p-6 border-t border-hairline bg-surface space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-hairline">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] tracking-[0.22em] uppercase">
                  <span className="px-2 py-0.5 rounded border border-teal/40 bg-teal/10 text-teal flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    TOP DRIVING COMMUNITY FOR SELECTED RAY
                  </span>
                  <span className="text-content-muted">
                    TOPIC: <strong className="text-content">{activeTopic.topic_name}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {activeTopCommunity && (
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: activeTopCommunity.color }}
                    />
                  )}
                  <h3 className="font-display text-lg sm:text-2xl text-content tracking-wide">
                    {activeTopCommunity
                      ? activeTopCommunity.name
                      : activeTopic.topic_name}
                  </h3>
                  {activeTopCommunity && (
                    <span className="font-mono text-xs px-2.5 py-0.5 rounded bg-raised border border-ion/40 text-ion">
                      {activeTopCommunity.share_pct}% share · {activeTopCommunity.count} posts
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0 font-mono text-[10px]">
                <Link
                  href="/dashboard/network"
                  className="px-3.5 py-2 rounded-lg border border-hairline hover:border-ion text-content-muted hover:text-content uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                >
                  <span>3D NETWORK GRAPH</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-teal" />
                </Link>
                <Link
                  href={`/dashboard/trending/${activeTopic.topic_id}${
                    datasetId ? `?dataset_id=${datasetId}` : ""
                  }`}
                  className="px-3.5 py-2 rounded-lg bg-ion text-base font-semibold uppercase tracking-wider flex items-center gap-1.5 hover:bg-ion-light transition-colors"
                >
                  <span>OPEN TOPIC INTELLIGENCE</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* 2-Column Breakdown: Community Attribution + Live News Articles in This Ray */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Top Communities Attribution */}
              <div className="lg:col-span-5 p-4 bg-raised/60 border border-hairline rounded-xl space-y-3">
                <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.18em] uppercase text-content-muted">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-ion" />
                    CONTRIBUTING COMMUNITIES
                  </span>
                  <span>
                    {activeTopic.post_count} POSTS · {activeTopic.unique_authors ?? 0} ACTORS
                  </span>
                </div>

                {activeTopic.top_communities && activeTopic.top_communities.length > 0 ? (
                  <div className="space-y-2.5">
                    {activeTopic.top_communities.map((comm, ci) => (
                      <div key={comm.community_id} className="space-y-1 font-mono text-[11px]">
                        <div className="flex justify-between gap-2">
                          <span className="text-content flex items-center gap-1.5 truncate">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: comm.color }}
                            />
                            <span className="truncate">
                              {ci === 0 ? "★ " : ""}
                              {comm.name}
                            </span>
                          </span>
                          <span className="text-content-muted shrink-0 tabular-nums">
                            {comm.share_pct}% ({comm.count}p)
                          </span>
                        </div>
                        <div className="h-1.5 bg-base rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(4, comm.share_pct)}%`,
                              backgroundColor: comm.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="font-mono text-xs text-content-muted">
                    Community mapping unavailable for this ray.
                  </p>
                )}

                {activeTopic.top_keywords.length > 0 && (
                  <div className="pt-2 border-t border-hairline flex flex-wrap gap-1.5">
                    {activeTopic.top_keywords.slice(0, 6).map((kw, ki) => (
                      <span
                        key={ki}
                        className="px-2 py-0.5 text-[9px] font-mono bg-base border border-hairline text-ion rounded"
                      >
                        #{kw}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Right: Top Real News Posts Driving This Ray */}
              <div className="lg:col-span-7 space-y-2.5">
                <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.18em] uppercase text-content-muted">
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-teal" />
                    TOP REAL DISCUSSIONS IN THIS RAY
                  </span>
                  <span>PEAK: {activeTopic.peak_date || "—"}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(activeTopic.top_posts || []).slice(0, 4).map((post) => (
                    <button
                      key={post.post_id}
                      type="button"
                      onClick={() => onSelectPost?.(post.post_id)}
                      className="text-left p-3.5 bg-raised/70 border border-hairline hover:border-ion/60 rounded-xl space-y-2 transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] text-content-muted">
                        <span className="text-ion font-semibold">@{post.author}</span>
                        <span className="text-[9px] text-teal opacity-80 group-hover:opacity-100">
                          READ →
                        </span>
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

      {/* Bottom Sparkline Stream Tiles Grid (Matching Screenshot's Bottom Grid in Social Pulse Palette!) */}
      <div className="space-y-3">
        <div className="font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted">
          ALL STREAM TILES // CLICK TO FOCUS RAY &amp; INSPECT TOP COMMUNITY
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {orderedTopics.map((t) => {
            const isPos = t.growth_rate >= 0;
            const isSelected = t.topic_id === activeTopicId;
            const topCommName = t.top_communities?.[0]?.name || "General Cohort";
            const vals = t.temporal_volume.map((v) => v.count);
            const maxVal = Math.max(1, ...vals);
            const sparkPts = vals.map((v, i) => ({
              x: (i / Math.max(1, vals.length - 1)) * 140,
              y: 44 - (v / maxVal) * 36,
            }));
            const sparkPath = buildSmoothPath(sparkPts);
            const sparkArea =
              sparkPts.length > 1
                ? `${sparkPath} L 140 48 L 0 48 Z`
                : "";

            const accentHex = isPos ? "#4DB6A0" : "#D96C75";

            return (
              <button
                key={t.topic_id}
                type="button"
                onClick={() => setSelectedTopicId(t.topic_id)}
                className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between space-y-2.5 cursor-pointer ${
                  isSelected
                    ? isPos
                      ? "bg-teal/10 border-teal ring-1 ring-teal/40"
                      : "bg-rose/10 border-rose ring-1 ring-rose/40"
                    : isPos
                    ? "bg-surface/90 border-teal/25 hover:border-teal/60"
                    : "bg-surface/90 border-rose/25 hover:border-rose/60"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-bold text-content truncate">
                      {topCommName}
                    </div>
                    <div className="font-mono text-[9px] text-content-muted truncate">
                      {t.topic_name}
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[8.5px] px-1.5 py-0.5 border rounded uppercase shrink-0 ${
                      isPos
                        ? "border-teal/40 text-teal bg-teal/10"
                        : "border-rose/40 text-rose bg-rose/10"
                    }`}
                  >
                    {t.momentum_status || (isPos ? "RISING" : "COOLING")}
                  </span>
                </div>

                {/* Bold Velocity + Real Mini Sparkline */}
                <div className="flex items-end justify-between gap-2">
                  <div
                    className={`font-mono text-xl font-bold tabular-nums leading-none ${
                      isPos ? "text-teal" : "text-rose"
                    }`}
                  >
                    {isPos ? `+${t.growth_rate}%` : `${t.growth_rate}%`}
                  </div>

                  {vals.length > 1 && (
                    <svg viewBox="0 0 140 48" className="w-24 h-10 shrink-0">
                      {sparkArea && (
                        <path d={sparkArea} fill={accentHex} fillOpacity={0.18} />
                      )}
                      <path
                        d={sparkPath}
                        fill="none"
                        stroke={accentHex}
                        strokeWidth={1.8}
                      />
                    </svg>
                  )}
                </div>

                <div className="pt-2 border-t border-hairline/70 flex items-center justify-between font-mono text-[9.5px] text-content-muted tabular-nums">
                  <span>{t.post_count} posts</span>
                  <span>{formatCompact(t.engagement_score ?? 0)} eng</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
