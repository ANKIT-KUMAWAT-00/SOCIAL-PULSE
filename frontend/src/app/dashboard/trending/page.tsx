"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { TrendingUp, Clock, Flame, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { TrendingTopicItem } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { TiltCard } from "@/components/ui/TiltCard";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";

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
    return <LoadingState label="ANALYZING TEMPORAL TOPIC VELOCITIES..." />;
  }

  if (error) {
    return <OfflineState title="TREND ANALYSIS OFFLINE" message={error} onRetry={loadTrending} />;
  }

  if (topics.length === 0) {
    return (
      <EmptyState
        title="NO TRENDING TOPICS FOUND"
        message="Run topic discovery on a timestamped dataset to inspect temporal velocity curves."
      />
    );
  }

  const svgW = 860;
  const svgH = 240;
  const padX = 40;
  const padY = 24;

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-ion uppercase mb-2">
            07 // TEMPORAL DYNAMICS
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <Flame className="w-6 h-6 text-amber" />
            <span>TRENDING TOPICS</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            DISTINGUISHING RAW POST VOLUME FROM GENUINE TEMPORAL GROWTH VELOCITY
          </p>
        </div>

        <button
          onClick={loadTrending}
          className="self-start sm:self-auto px-4 py-2 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded shadow-sm"
        >
          <RefreshCw className="w-3.5 h-3.5 text-ion" />
          <span>REFRESH TRENDS</span>
        </button>
      </AnimatedItem>

      {/* Volume vs. Velocity Distinction Strip */}
      {(volumeLeader || fastestRising) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {fastestRising && (
            <AnimatedItem>
              <TiltCard maxTilt={4} className="p-5 flex items-center justify-between gap-4 bg-surface/90">
                <div>
                  <div className="font-mono text-[9px] tracking-[0.26em] text-rose uppercase">
                    FASTEST RISING VELOCITY
                  </div>
                  <div className="font-mono text-sm font-bold text-content mt-1">
                    {fastestRising.topic_name}
                  </div>
                </div>
                <div className="font-mono text-lg font-bold text-rose tabular-nums">
                  {fastestRising.growth_rate >= 0
                    ? `+${fastestRising.growth_rate}%`
                    : `${fastestRising.growth_rate}%`}
                </div>
              </TiltCard>
            </AnimatedItem>
          )}
          {volumeLeader && (
            <AnimatedItem>
              <TiltCard maxTilt={4} className="p-5 flex items-center justify-between gap-4 bg-surface/90">
                <div>
                  <div className="font-mono text-[9px] tracking-[0.26em] text-ion uppercase">
                    HIGHEST TOTAL VOLUME
                  </div>
                  <div className="font-mono text-sm font-bold text-content mt-1">
                    {volumeLeader.topic_name}
                  </div>
                </div>
                <div className="font-mono text-lg font-bold text-ion tabular-nums">
                  {volumeLeader.post_count} POSTS
                </div>
              </TiltCard>
            </AnimatedItem>
          )}
        </div>
      )}

      {/* Multi-Topic Temporal Activity SVG Timeline Chart */}
      {allDates.length > 1 && (
        <AnimatedItem>
          <div className="glass-panel rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-hairline">
              <div>
                <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content">
                  TEMPORAL TOPIC ACTIVITY TIMELINE
                </h2>
                <p className="font-mono text-[10px] text-content-muted mt-0.5">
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
                      aria-pressed={!isHidden}
                      className={`px-2.5 py-1 font-mono text-[9px] tracking-wider uppercase flex items-center gap-1.5 border rounded transition-opacity ${
                        isHidden
                          ? "border-hairline text-content-muted/50 opacity-50"
                          : "border-hairline text-content bg-raised"
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
                      {t.topic_name.split(":")[0]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full min-w-[600px] h-64"
                role="img"
                aria-label="Multi-topic temporal post volume chart"
              >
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
                        stroke="rgba(190, 215, 255, 0.1)"
                        strokeWidth={1}
                      />
                      <text
                        x={padX - 8}
                        y={y + 3}
                        textAnchor="end"
                        fill="#8C9BB0"
                        fontSize="9"
                        fontFamily="monospace"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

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
                          stroke="rgba(190, 215, 255, 0.35)"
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
                          fill="#8C9BB0"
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
                <div className="mt-2 p-2.5 bg-raised border border-hairline rounded flex flex-wrap items-center gap-4 font-mono text-[10px]">
                  <span className="text-content font-bold">{allDates[hoverIndex]}</span>
                  {topChartTopics
                    .filter((t) => !hiddenTopicIds.has(t.topic_id))
                    .map((t) => {
                      const cnt =
                        t.temporal_volume.find((v) => v.date === allDates[hoverIndex])?.count || 0;
                      return (
                        <span key={t.topic_id} className="flex items-center gap-1.5 text-content-muted">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
                          {t.topic_name.split(":")[0]}: <strong className="text-content">{cnt}</strong>
                        </span>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </AnimatedItem>
      )}

      {/* Topic Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {topics.map((t, idx) => {
          const isPositive = t.growth_rate >= 0;
          return (
            <AnimatedItem key={t.topic_id}>
              <TiltCard maxTilt={4} className="p-6 flex flex-col justify-between space-y-5 bg-surface/90">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="font-mono text-[10px] tracking-[0.22em] uppercase px-2 py-0.5 border border-hairline rounded text-content-muted">
                      RANK #{idx + 1}
                    </span>
                    <div
                      className={`flex items-center gap-1 font-mono text-xs font-bold px-2.5 py-0.5 border rounded tabular-nums ${
                        isPositive
                          ? "border-teal/40 text-teal bg-teal/5"
                          : "border-rose/40 text-rose bg-rose/5"
                      }`}
                    >
                      <TrendingUp className="w-3 h-3" />
                      <span>{isPositive ? `+${t.growth_rate}%` : `${t.growth_rate}%`}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 mb-2">
                    <span className="w-2.5 h-2.5 min-w-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                    <h3 className="font-mono text-sm font-bold text-content truncate">
                      {t.topic_name}
                    </h3>
                  </div>

                  <div className="font-mono text-[11px] text-content-muted mb-4">
                    TOTAL VOLUME: <strong className="text-content">{t.post_count}</strong> POSTS
                  </div>

                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {t.top_keywords.map((kw, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 text-[10px] font-mono bg-raised text-content-muted border border-hairline rounded"
                      >
                        #{kw}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-hairline">
                  <div className="font-mono text-[9px] tracking-[0.24em] uppercase text-content-muted mb-2 flex items-center gap-1.5">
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
                            className="flex-1 transition-all hover:brightness-125 group relative rounded-t"
                            style={{
                              height: `${heightPct}%`,
                              backgroundColor: t.color,
                              opacity: 0.85,
                            }}
                          >
                            <div className="opacity-0 group-hover:opacity-100 absolute -top-7 left-1/2 -translate-x-1/2 px-1.5 py-0.5 bg-surface border border-hairline rounded text-[9px] font-mono text-content whitespace-nowrap pointer-events-none transition-opacity z-10 shadow-glass">
                              {item.date}: {item.count}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="font-mono text-[10px] text-content-muted/70">
                      NO TIMESTAMP DISTRIBUTION AVAILABLE
                    </div>
                  )}
                </div>
              </TiltCard>
            </AnimatedItem>
          );
        })}
      </div>
    </PageTransition>
  );
}
