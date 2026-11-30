"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { TrendingUp, Clock, Flame, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";
import { TrendingTopicItem } from "@/types";
import { useDataset } from "@/context/DatasetContext";

export default function TrendingTopicsPage() {
  const { selectedDatasetId } = useDataset();
  const [topics, setTopics] = useState<TrendingTopicItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hiddenTopicIds, setHiddenTopicIds] = useState<Set<number>>(new Set());
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const loadTrending = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getTrendingTopics(selectedDatasetId ?? undefined);
      setTopics(res.trending_topics);
      setHiddenTopicIds(new Set());
    } catch (err: any) {
      setError(err.message || "Failed to load trending topics.");
    } finally {
      setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadTrending();
  }, [loadTrending]);

  const topChartTopics = useMemo(() => topics.slice(0, 6), [topics]);

  const { allDates, maxY } = useMemo(() => {
    const dateSet = new Set<string>();
    let peak = 1;
    topChartTopics.forEach((t) => {
      t.temporal_volume.forEach((pt) => {
        dateSet.add(pt.date);
        if (pt.count > peak) peak = pt.count;
      });
    });
    // Sort chronologically assuming format like "Oct 12", "Nov 03"
    const sorted = Array.from(dateSet).sort((a, b) => {
      const da = Date.parse(`${a} ${new Date().getFullYear()}`);
      const db = Date.parse(`${b} ${new Date().getFullYear()}`);
      if (!isNaN(da) && !isNaN(db)) return da - db;
      return a.localeCompare(b);
    });
    return { allDates: sorted, maxY: peak };
  }, [topChartTopics]);

  const toggleTopic = (id: number) => {
    setHiddenTopicIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const volumeLeader = useMemo(() => {
    if (topics.length === 0) return null;
    return [...topics].sort((a, b) => b.post_count - a.post_count)[0];
  }, [topics]);

  const fastestRising = topics[0] || null;

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center space-y-4 py-24">
        <div className="w-8 h-8 border-2 border-[#56B4F9] border-t-transparent rounded-full animate-spin" />
        <p className="font-mono text-xs tracking-[0.25em] uppercase text-zinc-500">
          ANALYZING TEMPORAL TOPIC VELOCITIES...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8 bg-[#050608] border border-[#FF2E93]/40 text-center max-w-xl mx-auto my-12">
        <AlertCircle className="w-7 h-7 text-[#FF2E93] mx-auto mb-3" />
        <h3 className="font-display text-sm tracking-[0.15em] uppercase text-white">
          TREND ANALYSIS ERROR
        </h3>
        <p className="text-xs text-zinc-400 mt-2 mb-5">{error}</p>
        <button
          onClick={loadTrending}
          className="px-5 py-2 border border-[#56B4F9] text-[#56B4F9] hover:bg-[#56B4F9] hover:text-black font-mono text-xs tracking-[0.2em] uppercase transition-colors"
        >
          RETRY
        </button>
      </div>
    );
  }

  const svgW = 860;
  const svgH = 240;
  const padX = 40;
  const padY = 24;

  return (
    <div className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="pb-6 border-b border-white/15">
        <div className="font-mono text-[10px] tracking-[0.34em] text-[#56B4F9] uppercase mb-2">
          07 // TEMPORAL DYNAMICS
        </div>
        <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-white flex items-center gap-3">
          <Flame className="w-6 h-6 text-[#FF2E93]" />
          <span>TRENDING TOPICS</span>
        </h1>
        <p className="text-xs text-zinc-400 mt-1.5 font-mono">
          DISTINGUISHING RAW POST VOLUME FROM GENUINE TEMPORAL GROWTH VELOCITY
        </p>
      </div>

      {/* Volume vs. Velocity Distinction Strip */}
      {(volumeLeader || fastestRising) && (
        <div className="grid grid-cols-1 md:grid-cols-2 border border-white/15 divide-y md:divide-y-0 md:divide-x divide-white/15 bg-[#050608]">
          {fastestRising && (
            <div className="p-5 flex items-center justify-between gap-4">
              <div>
                <div className="font-mono text-[9px] tracking-[0.26em] text-[#FF2E93] uppercase">
                  FASTEST RISING VELOCITY
                </div>
                <div className="font-mono text-sm font-bold text-white mt-1">
                  {fastestRising.topic_name}
                </div>
              </div>
              <div className="font-mono text-lg font-bold text-[#FF2E93] tabular-nums">
                {fastestRising.growth_rate >= 0
                  ? `+${fastestRising.growth_rate}%`
                  : `${fastestRising.growth_rate}%`}
              </div>
            </div>
          )}
          {volumeLeader && (
            <div className="p-5 flex items-center justify-between gap-4">
              <div>
                <div className="font-mono text-[9px] tracking-[0.26em] text-[#56B4F9] uppercase">
                  HIGHEST TOTAL VOLUME
                </div>
                <div className="font-mono text-sm font-bold text-white mt-1">
                  {volumeLeader.topic_name}
                </div>
              </div>
              <div className="font-mono text-lg font-bold text-[#56B4F9] tabular-nums">
                {volumeLeader.post_count} POSTS
              </div>
            </div>
          )}
        </div>
      )}

      {/* Multi-Topic Temporal Activity SVG Timeline Chart */}
      {allDates.length > 1 && (
        <div className="border border-white/15 bg-[#050608] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div>
              <h2 className="font-display text-xs tracking-[0.14em] uppercase text-white">
                TEMPORAL TOPIC ACTIVITY TIMELINE
              </h2>
              <p className="font-mono text-[10px] text-zinc-500 mt-0.5">
                CLICK LEGEND CHIPS TO ISOLATE OR COMPARE TOPIC CURVES
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topChartTopics.map((t) => {
                const isHidden = hiddenTopicIds.has(t.topic_id);
                return (
                  <button
                    key={t.topic_id}
                    onClick={() => toggleTopic(t.topic_id)}
                    className={`px-2.5 py-1 font-mono text-[9px] tracking-wider uppercase flex items-center gap-1.5 border transition-opacity ${
                      isHidden
                        ? "border-white/10 text-zinc-600 opacity-50"
                        : "border-white/25 text-zinc-200 bg-black"
                    }`}
                  >
                    <span className="w-2 h-2" style={{ backgroundColor: t.color }} />
                    {t.topic_name.split(":")[0]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative w-full overflow-x-auto">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[600px] h-64">
              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
                const y = padY + (svgH - padY * 2) * (1 - frac);
                const val = Math.round(maxY * frac);
                return (
                  <g key={idx}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={svgW - padX}
                      y2={y}
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth={1}
                    />
                    <text
                      x={padX - 8}
                      y={y + 3}
                      textAnchor="end"
                      fill="#71717A"
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Polylines for each visible topic */}
              {topChartTopics
                .filter((t) => !hiddenTopicIds.has(t.topic_id))
                .map((t) => {
                  const dateMap = new Map(t.temporal_volume.map((v) => [v.date, v.count]));
                  const pts = allDates.map((d, idx) => {
                    const x =
                      padX + (idx / Math.max(1, allDates.length - 1)) * (svgW - padX * 2);
                    const count = dateMap.get(d) || 0;
                    const y = padY + (svgH - padY * 2) * (1 - count / maxY);
                    return { x, y, count, date: d };
                  });

                  const polylineStr = pts.map((p) => `${p.x},${p.y}`).join(" ");

                  return (
                    <g key={t.topic_id}>
                      <polyline
                        fill="none"
                        stroke={t.color}
                        strokeWidth={1.8}
                        points={polylineStr}
                        strokeOpacity={0.9}
                      />
                      {pts.map((p, i) => (
                        <circle
                          key={i}
                          cx={p.x}
                          cy={p.y}
                          r={hoverIndex === i ? 4 : 2.2}
                          fill={t.color}
                        />
                      ))}
                    </g>
                  );
                })}

              {/* Interactive Vertical Hover Strips */}
              {allDates.map((d, idx) => {
                const x = padX + (idx / Math.max(1, allDates.length - 1)) * (svgW - padX * 2);
                const sliceW = (svgW - padX * 2) / Math.max(1, allDates.length);
                return (
                  <g key={d}>
                    {hoverIndex === idx && (
                      <line
                        x1={x}
                        y1={padY}
                        x2={x}
                        y2={svgH - padY}
                        stroke="rgba(255,255,255,0.35)"
                        strokeDasharray="3 3"
                      />
                    )}
                    <rect
                      x={x - sliceW / 2}
                      y={padY}
                      width={sliceW}
                      height={svgH - padY * 2}
                      fill="transparent"
                      onMouseEnter={() => setHoverIndex(idx)}
                      onMouseLeave={() => setHoverIndex(null)}
                    />
                    {(idx % Math.ceil(allDates.length / 8) === 0 ||
                      idx === allDates.length - 1) && (
                      <text
                        x={x}
                        y={svgH - 6}
                        textAnchor="middle"
                        fill="#71717A"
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

            {hoverIndex !== null && allDates[hoverIndex] && (
              <div className="mt-2 p-2.5 bg-black border border-white/15 flex flex-wrap items-center gap-4 font-mono text-[10px]">
                <span className="text-white font-bold">{allDates[hoverIndex]}</span>
                {topChartTopics
                  .filter((t) => !hiddenTopicIds.has(t.topic_id))
                  .map((t) => {
                    const cnt =
                      t.temporal_volume.find((v) => v.date === allDates[hoverIndex])?.count || 0;
                    return (
                      <span key={t.topic_id} className="flex items-center gap-1.5 text-zinc-300">
                        <span className="w-2 h-2" style={{ backgroundColor: t.color }} />
                        {t.topic_name.split(":")[0]}: <strong className="text-white">{cnt}</strong>
                      </span>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Topic Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-0 border border-white/15 bg-[#050608]">
        {topics.map((t, idx) => {
          const isPositive = t.growth_rate >= 0;
          return (
            <div
              key={t.topic_id}
              className="p-6 border-b border-r border-white/15 flex flex-col justify-between space-y-5 hover:bg-white/[0.02] transition-colors"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono text-[10px] tracking-[0.22em] uppercase px-2 py-0.5 border border-white/15 text-zinc-400">
                    RANK #{idx + 1}
                  </span>
                  <div
                    className={`flex items-center gap-1 font-mono text-xs font-bold px-2.5 py-0.5 border tabular-nums ${
                      isPositive
                        ? "border-[#56B4F9]/40 text-[#56B4F9]"
                        : "border-[#FF2E93]/40 text-[#FF2E93]"
                    }`}
                  >
                    <TrendingUp className="w-3 h-3" />
                    <span>{isPositive ? `+${t.growth_rate}%` : `${t.growth_rate}%`}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 mb-2">
                  <span className="w-2.5 h-2.5 min-w-2.5" style={{ backgroundColor: t.color }} />
                  <h3 className="font-mono text-sm font-bold text-white truncate">
                    {t.topic_name}
                  </h3>
                </div>

                <div className="font-mono text-[11px] text-zinc-500 mb-4">
                  TOTAL VOLUME: <strong className="text-white">{t.post_count}</strong> POSTS
                </div>

                <div className="flex flex-wrap gap-1.5 mb-4">
                  {t.top_keywords.map((kw, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 text-[10px] font-mono bg-black text-zinc-300 border border-white/10"
                    >
                      #{kw}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-white/10">
                <div className="font-mono text-[9px] tracking-[0.24em] uppercase text-zinc-500 mb-2 flex items-center gap-1.5">
                  <Clock className="w-3 h-3" />
                  <span>TEMPORAL VOLUME CURVE</span>
                </div>
                {t.temporal_volume.length > 0 ? (
                  <div className="flex items-end gap-1 h-12 w-full pt-2">
                    {t.temporal_volume.map((item, dIdx) => {
                      const maxVal = Math.max(...t.temporal_volume.map((v) => v.count), 1);
                      const heightPct = Math.max(12, (item.count / maxVal) * 100);
                      return (
                        <div
                          key={dIdx}
                          className="flex-1 transition-all hover:brightness-125 group relative"
                          style={{
                            height: `${heightPct}%`,
                            backgroundColor: t.color,
                            opacity: 0.8,
                          }}
                        >
                          <div className="opacity-0 group-hover:opacity-100 absolute -top-7 left-1/2 -translate-x-1/2 px-1.5 py-0.5 bg-black border border-white/20 text-[9px] font-mono text-white whitespace-nowrap pointer-events-none transition-opacity z-10">
                            {item.date}: {item.count}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="font-mono text-[10px] text-zinc-600">
                    NO TIMESTAMP DISTRIBUTION AVAILABLE
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
