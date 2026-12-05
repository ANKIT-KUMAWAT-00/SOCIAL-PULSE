"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Flame,
  RefreshCw,
  Heart,
  BarChart2,
  Zap,
} from "lucide-react";
import { api } from "@/lib/api";
import { TrendingTopicItem } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { TiltCard } from "@/components/ui/TiltCard";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";
import { buildSmoothPath, momentumBadgeStyle, movingAverage } from "@/lib/trendingUtils";

type ChartMode = "smoothed" | "windows" | "raw";
type SortMode = "growth" | "score" | "volume" | "engagement";
type StatusFilter = "ALL" | "SURGING" | "RISING" | "STEADY" | "COOLING";

export default function TrendingTopicsPage() {
  const router = useRouter();
  const { selectedDatasetId, liveVersion } = useDataset();
  const [topics, setTopics] = useState<TrendingTopicItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [focusedTopicId, setFocusedTopicId] = useState<number | null>(null);
  const [hiddenTopicIds, setHiddenTopicIds] = useState<Set<number>>(new Set());
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [chartMode, setChartMode] = useState<ChartMode>("smoothed");
  const [sortMode, setSortMode] = useState<SortMode>("growth");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const silentRef = useRef(false);

  const loadTrending = useCallback(async () => {
    const silent = silentRef.current;
    silentRef.current = false;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const res = await api.getTrendingTopics(selectedDatasetId ?? undefined);
      setTopics(res.trending_topics);
      if (!silent) setHiddenTopicIds(new Set());
      setFocusedTopicId((prev) => {
        if (prev !== null && res.trending_topics.some((t) => t.topic_id === prev)) return prev;
        return res.trending_topics.length > 0 ? res.trending_topics[0].topic_id : null;
      });
    } catch (err: any) {
      setError(err.message || "Failed to load trending topics.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadTrending();
  }, [loadTrending]);

  useEffect(() => {
    if (liveVersion > 0) {
      silentRef.current = true;
      loadTrending();
    }
  }, [liveVersion, loadTrending]);

  const sortedTopics = useMemo(() => {
    const filtered =
      statusFilter === "ALL"
        ? topics
        : topics.filter((t) => (t.momentum_status || "STEADY") === statusFilter);

    return [...filtered].sort((a, b) => {
      if (sortMode === "volume") return b.post_count - a.post_count;
      if (sortMode === "engagement")
        return (b.engagement_score ?? 0) - (a.engagement_score ?? 0);
      if (sortMode === "score")
        return (b.trending_score ?? b.growth_rate) - (a.trending_score ?? a.growth_rate);
      return b.growth_rate - a.growth_rate;
    });
  }, [topics, sortMode, statusFilter]);

  const openTopicPage = (topicId: number) => {
    const query = selectedDatasetId ? `?dataset_id=${selectedDatasetId}` : "";
    router.push(`/dashboard/trending/${topicId}${query}`);
  };

  const toggleTopicVisibility = (id: number) => {
    setHiddenTopicIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const topChartTopics = useMemo(() => topics.slice(0, 6), [topics]);

  const { allDates, smoothedSeriesMap, maxSeriesY } = useMemo(() => {
    const dateList = topChartTopics[0]?.temporal_volume.map((v) => v.date) || [];
    const map = new Map<number, { raw: number[]; smoothed: number[] }>();
    let peak = 1;

    topChartTopics.forEach((t) => {
      const raw = t.temporal_volume.map((v) => v.count);
      const smoothed = movingAverage(raw, 3);
      const series = chartMode === "raw" ? raw : smoothed;
      series.forEach((val) => {
        if (val > peak) peak = val;
      });
      map.set(t.topic_id, { raw, smoothed });
    });

    return {
      allDates: dateList,
      smoothedSeriesMap: map,
      maxSeriesY: Math.max(1, peak),
    };
  }, [topChartTopics, chartMode]);

  const fastestRising = useMemo(() => {
    if (topics.length === 0) return null;
    return [...topics].sort((a, b) => b.growth_rate - a.growth_rate)[0];
  }, [topics]);

  const volumeLeader = useMemo(() => {
    if (topics.length === 0) return null;
    return [...topics].sort((a, b) => b.post_count - a.post_count)[0];
  }, [topics]);

  const engagementLeader = useMemo(() => {
    if (topics.length === 0) return null;
    return [...topics].sort(
      (a, b) => (b.engagement_score ?? 0) - (a.engagement_score ?? 0)
    )[0];
  }, [topics]);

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
  const padX = 42;
  const padY = 24;

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-ion uppercase mb-2">
            07 // TEMPORAL DYNAMICS & MOMENTUM
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <Flame className="w-6 h-6 text-amber" />
            <span>TRENDING TOPICS INTELLIGENCE</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            CHRONOLOGICAL GROWTH VELOCITY ({topics[0]?.early_window_label || "EARLY"} VS.{" "}
            {topics[0]?.recent_window_label || "RECENT"}), ENGAGEMENT & COMMUNITY DRIVERS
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

      {/* Top 3 Leaders Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {fastestRising && (
          <AnimatedItem>
            <TiltCard
              maxTilt={4}
              onClick={() => openTopicPage(fastestRising.topic_id)}
              className="p-5 bg-surface/90 cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-[9px] tracking-[0.24em] text-teal uppercase flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  FASTEST SURGING VELOCITY
                </span>
                <span className="font-mono text-sm font-bold text-teal tabular-nums">
                  {fastestRising.growth_rate >= 0
                    ? `+${fastestRising.growth_rate}%`
                    : `${fastestRising.growth_rate}%`}
                </span>
              </div>
              <div className="font-mono text-sm font-bold text-content truncate">
                {fastestRising.topic_name}
              </div>
              <div className="font-mono text-[10px] text-content-muted mt-1.5">
                WINDOW: {fastestRising.early_window_count ?? 0} →{" "}
                <strong className="text-content">{fastestRising.recent_window_count ?? 0}</strong> posts
              </div>
            </TiltCard>
          </AnimatedItem>
        )}

        {volumeLeader && (
          <AnimatedItem>
            <TiltCard
              maxTilt={4}
              onClick={() => openTopicPage(volumeLeader.topic_id)}
              className="p-5 bg-surface/90 cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-[9px] tracking-[0.24em] text-ion uppercase flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5" />
                  HIGHEST TOTAL VOLUME
                </span>
                <span className="font-mono text-sm font-bold text-ion tabular-nums">
                  {volumeLeader.post_count} POSTS
                </span>
              </div>
              <div className="font-mono text-sm font-bold text-content truncate">
                {volumeLeader.topic_name}
              </div>
              <div className="font-mono text-[10px] text-content-muted mt-1.5">
                {volumeLeader.unique_authors ?? 0} contributors · Peak {volumeLeader.peak_date || "—"} (
                {volumeLeader.peak_count ?? 0}p)
              </div>
            </TiltCard>
          </AnimatedItem>
        )}

        {engagementLeader && (
          <AnimatedItem>
            <TiltCard
              maxTilt={4}
              onClick={() => openTopicPage(engagementLeader.topic_id)}
              className="p-5 bg-surface/90 cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-[9px] tracking-[0.24em] text-amber uppercase flex items-center gap-1.5">
                  <Heart className="w-3.5 h-3.5" />
                  MOST ENGAGED TOPIC
                </span>
                <span className="font-mono text-sm font-bold text-amber tabular-nums">
                  {(engagementLeader.engagement_score ?? 0).toLocaleString()} PTS
                </span>
              </div>
              <div className="font-mono text-sm font-bold text-content truncate">
                {engagementLeader.topic_name}
              </div>
              <div className="font-mono text-[10px] text-content-muted mt-1.5">
                Avg {engagementLeader.avg_engagement ?? 0} pts/post ·{" "}
                {(engagementLeader.total_likes ?? 0).toLocaleString()} likes
              </div>
            </TiltCard>
          </AnimatedItem>
        )}
      </div>

      {/* Sort & Status Filter Bar for Topic Directory */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", "SURGING", "RISING", "STEADY", "COOLING"] as StatusFilter[]).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 font-mono text-[10px] tracking-[0.16em] uppercase border rounded transition-colors ${
                statusFilter === st
                  ? "bg-ion/20 border-ion text-ion font-semibold"
                  : "bg-surface border-hairline text-content-muted hover:text-content"
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 font-mono text-xs">
          <label htmlFor="trending-sort" className="text-[10px] text-content-muted uppercase">
            SORT BY:
          </label>
          <select
            id="trending-sort"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="bg-surface border border-hairline rounded px-2.5 py-1 font-mono text-xs text-content focus:outline-none focus:border-ion"
          >
            <option value="growth">Growth Velocity (%)</option>
            <option value="score">Composite Trend Score</option>
            <option value="volume">Total Post Volume</option>
            <option value="engagement">Weighted Engagement</option>
          </select>
        </div>
      </AnimatedItem>

      {/* Topic Cards Grid (Click any tile to open dedicated topic page) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {sortedTopics.map((t, idx) => {
          const isPositive = t.growth_rate >= 0;
          return (
            <AnimatedItem key={t.topic_id}>
              <TiltCard
                maxTilt={4}
                onClick={() => openTopicPage(t.topic_id)}
                className="p-6 flex flex-col justify-between space-y-4 bg-surface/90 cursor-pointer hover:border-ion/60 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] tracking-[0.2em] uppercase px-2 py-0.5 border border-hairline rounded text-content-muted">
                        RANK #{idx + 1}
                      </span>
                      <span
                        className={`font-mono text-[9px] tracking-[0.18em] uppercase px-2 py-0.5 border rounded ${momentumBadgeStyle(
                          t.momentum_status
                        )}`}
                      >
                        {t.momentum_status || "STEADY"}
                      </span>
                    </div>

                    <div
                      className={`flex items-center gap-1 font-mono text-xs font-bold px-2.5 py-0.5 border rounded tabular-nums ${
                        isPositive
                          ? "border-teal/40 text-teal bg-teal/5"
                          : "border-rose/40 text-rose bg-rose/5"
                      }`}
                    >
                      {t.growth_rate > 2 ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : t.growth_rate < -2 ? (
                        <TrendingDown className="w-3 h-3" />
                      ) : (
                        <Minus className="w-3 h-3" />
                      )}
                      <span>{isPositive ? `+${t.growth_rate}%` : `${t.growth_rate}%`}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 min-w-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                    <h3 className="font-mono text-sm font-bold text-content truncate">
                      {t.topic_name}
                    </h3>
                  </div>

                  {/* Detailed Metrics Row */}
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-raised/70 border border-hairline rounded-lg text-center font-mono">
                    <div>
                      <div className="text-[8px] text-content-muted uppercase">VOLUME</div>
                      <div className="text-xs font-bold text-content mt-0.5">{t.post_count}</div>
                    </div>
                    <div>
                      <div className="text-[8px] text-content-muted uppercase">EARLY→RECENT</div>
                      <div className="text-xs font-bold text-ion mt-0.5">
                        {t.early_window_count ?? 0}→{t.recent_window_count ?? 0}
                      </div>
                    </div>
                    <div>
                      <div className="text-[8px] text-content-muted uppercase">ENGAGEMENT</div>
                      <div className="text-xs font-bold text-amber mt-0.5">
                        {(t.engagement_score ?? 0).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {t.top_keywords.slice(0, 6).map((kw, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 text-[10px] font-mono bg-raised text-content-muted border border-hairline rounded"
                      >
                        #{kw}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-hairline space-y-2">
                  <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.18em] uppercase text-content-muted">
                    <span>PEAK: {t.peak_date || "—"} ({t.peak_count ?? 0}p)</span>
                    <span className="text-ion">OPEN TOPIC DETAILS →</span>
                  </div>
                  {t.temporal_volume.length > 0 && (
                    <div className="flex items-end gap-0.5 h-10 w-full pt-1">
                      {t.temporal_volume.map((item, dIdx) => {
                        const maxVal = Math.max(...t.temporal_volume.map((v) => v.count), 1);
                        const heightPct = Math.max(8, (item.count / maxVal) * 100);
                        return (
                          <div
                            key={dIdx}
                            className="flex-1 rounded-t"
                            style={{
                              height: `${heightPct}%`,
                              backgroundColor: t.color,
                              opacity: item.count === 0 ? 0.18 : 0.85,
                            }}
                            title={`${item.date}: ${item.count} posts`}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              </TiltCard>
            </AnimatedItem>
          );
        })}
      </div>

      {/* Multi-Topic Trend Trajectory Visualization */}
      {allDates.length > 1 && (
        <AnimatedItem>
          <div className="glass-panel rounded-xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-hairline">
              <div>
                <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content">
                  TOPIC MOMENTUM TRAJECTORIES
                </h2>
                <p className="font-mono text-[10px] text-content-muted mt-1">
                  SMOOTHED 3-DAY VELOCITY WAVES & EARLY VS. RECENT WINDOW COMPARISON (CLICK LEGEND TO HIGHLIGHT)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center p-1 bg-raised border border-hairline rounded">
                  {[
                    { key: "smoothed", label: "SMOOTHED CURVES" },
                    { key: "windows", label: "EARLY VS RECENT" },
                    { key: "raw", label: "DAILY RAW" },
                  ].map((mode) => (
                    <button
                      key={mode.key}
                      onClick={() => setChartMode(mode.key as ChartMode)}
                      className={`px-2.5 py-1 font-mono text-[9px] tracking-wider uppercase rounded transition-colors ${
                        chartMode === mode.key
                          ? "bg-ion text-base font-bold"
                          : "text-content-muted hover:text-content"
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Interactive Topic Legend Chips */}
            <div className="flex flex-wrap gap-2">
              {topChartTopics.map((t) => {
                const isHidden = hiddenTopicIds.has(t.topic_id);
                const isSelected = focusedTopicId === t.topic_id;
                return (
                  <button
                    key={t.topic_id}
                    onClick={() => {
                      if (isHidden) toggleTopicVisibility(t.topic_id);
                      setFocusedTopicId(t.topic_id);
                    }}
                    onDoubleClick={() => toggleTopicVisibility(t.topic_id)}
                    title="Click to highlight curve, double-click to hide/show"
                    className={`px-2.5 py-1 font-mono text-[9px] tracking-wider uppercase flex items-center gap-1.5 border rounded transition-all ${
                      isHidden
                        ? "border-hairline text-content-muted opacity-40"
                        : isSelected
                        ? "border-ion bg-ion/15 text-content font-semibold"
                        : "border-hairline text-content-muted bg-raised hover:text-content"
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
                    <span>{t.topic_name.split(":")[0]}</span>
                    <span className={t.growth_rate >= 0 ? "text-teal" : "text-rose"}>
                      {t.growth_rate >= 0 ? `+${t.growth_rate}%` : `${t.growth_rate}%`}
                    </span>
                  </button>
                );
              })}
            </div>

            {chartMode === "windows" ? (
              <div className="space-y-4 py-2">
                {topChartTopics.map((t) => {
                  const early = t.early_window_count ?? 0;
                  const recent = t.recent_window_count ?? 0;
                  const maxWin = Math.max(
                    1,
                    ...topChartTopics.map((x) =>
                      Math.max(x.early_window_count ?? 0, x.recent_window_count ?? 0)
                    )
                  );
                  return (
                    <div
                      key={t.topic_id}
                      onClick={() => openTopicPage(t.topic_id)}
                      className="p-3 bg-raised/60 border border-hairline hover:border-ion/50 rounded-lg cursor-pointer transition-colors space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                          <span className="text-content font-semibold">{t.topic_name}</span>
                        </div>
                        <span
                          className={`font-bold tabular-nums ${
                            t.growth_rate >= 0 ? "text-teal" : "text-rose"
                          }`}
                        >
                          {t.growth_rate >= 0 ? `+${t.growth_rate}%` : `${t.growth_rate}%`}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[10px]">
                        <div className="space-y-1">
                          <div className="flex justify-between text-content-muted">
                            <span>EARLY ({t.early_window_label || "FIRST HALF"})</span>
                            <span>{early} posts</span>
                          </div>
                          <div className="h-2 bg-base rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full opacity-60"
                              style={{
                                width: `${Math.max(4, (early / maxWin) * 100)}%`,
                                backgroundColor: "#8C9BB0",
                              }}
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-content">
                            <span>RECENT ({t.recent_window_label || "SECOND HALF"})</span>
                            <span className="font-bold">{recent} posts</span>
                          </div>
                          <div className="h-2 bg-base rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(4, (recent / maxWin) * 100)}%`,
                                backgroundColor: t.color,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="relative w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full min-w-[600px] h-64"
                  role="img"
                  aria-label="Multi-topic smoothed temporal momentum chart"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
                    const y = padY + (svgH - padY * 2) * (1 - frac);
                    const val = (maxSeriesY * frac).toFixed(chartMode === "smoothed" ? 1 : 0);
                    return (
                      <g key={idx}>
                        <line
                          x1={padX}
                          y1={y}
                          x2={svgW - padX}
                          y2={y}
                          stroke="rgba(190, 215, 255, 0.08)"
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

                  {allDates.length >= 4 && (
                    <g>
                      <line
                        x1={
                          padX +
                          (Math.floor(allDates.length / 2) / Math.max(1, allDates.length - 1)) *
                            (svgW - padX * 2)
                        }
                        y1={padY}
                        x2={
                          padX +
                          (Math.floor(allDates.length / 2) / Math.max(1, allDates.length - 1)) *
                            (svgW - padX * 2)
                        }
                        y2={svgH - padY}
                        stroke="rgba(79, 163, 224, 0.35)"
                        strokeDasharray="4 4"
                      />
                    </g>
                  )}

                  {topChartTopics
                    .filter((t) => !hiddenTopicIds.has(t.topic_id))
                    .map((t) => {
                      const s = smoothedSeriesMap.get(t.topic_id);
                      if (!s) return null;
                      const vals = chartMode === "raw" ? s.raw : s.smoothed;
                      const pts = vals.map((v, idx) => ({
                        x: padX + (idx / Math.max(1, allDates.length - 1)) * (svgW - padX * 2),
                        y: padY + (svgH - padY * 2) * (1 - v / maxSeriesY),
                      }));

                      const isFocused = !focusedTopicId || focusedTopicId === t.topic_id;
                      const pathStr = buildSmoothPath(pts);
                      const baseY = svgH - padY;
                      const areaStr =
                        pts.length > 1
                          ? `${pathStr} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${baseY} Z`
                          : "";

                      return (
                        <g key={t.topic_id}>
                          {isFocused && areaStr && (
                            <path d={areaStr} fill={t.color} fillOpacity={0.12} />
                          )}
                          <path
                            d={pathStr}
                            fill="none"
                            stroke={t.color}
                            strokeWidth={isFocused ? 2.6 : 1.3}
                            strokeOpacity={isFocused ? 0.95 : 0.25}
                          />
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
                            stroke="rgba(190, 215, 255, 0.4)"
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
                        {(idx % Math.max(1, Math.ceil(allDates.length / 8)) === 0 ||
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
                        const cnt = t.temporal_volume[hoverIndex]?.count ?? 0;
                        const smoothVal =
                          smoothedSeriesMap.get(t.topic_id)?.smoothed[hoverIndex]?.toFixed(1) ?? "0";
                        return (
                          <span key={t.topic_id} className="flex items-center gap-1.5 text-content-muted">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
                            {t.topic_name.split(":")[0]}:{" "}
                            <strong className="text-content">{cnt}</strong>
                            <span className="text-[9px]">(avg {smoothVal})</span>
                          </span>
                        );
                      })}
                  </div>
                )}
              </div>
            )}
          </div>
        </AnimatedItem>
      )}
    </PageTransition>
  );
}
