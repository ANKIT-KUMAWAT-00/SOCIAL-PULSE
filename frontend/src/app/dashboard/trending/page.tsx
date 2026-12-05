"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Flame,
  RefreshCw,
  Heart,
  MessageSquare,
  Share2,
  Users,
  Calendar,
  BarChart2,
  Activity,
  ArrowRight,
  Zap,
} from "lucide-react";
import { api } from "@/lib/api";
import { TrendingTopicItem } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { TiltCard } from "@/components/ui/TiltCard";
import { CountUp } from "@/components/ui/CountUp";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";
import { PostDetailModal } from "@/components/ui/PostDetailModal";

type ChartMode = "smoothed" | "windows" | "raw";
type SortMode = "growth" | "score" | "volume" | "engagement";
type StatusFilter = "ALL" | "SURGING" | "RISING" | "STEADY" | "COOLING";

function movingAverage(values: number[], windowSize = 3): number[] {
  return values.map((_, idx) => {
    const start = Math.max(0, idx - Math.floor(windowSize / 2));
    const end = Math.min(values.length, idx + Math.ceil(windowSize / 2));
    const slice = values.slice(start, end);
    return slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
  });
}

function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function momentumBadgeStyle(status?: string) {
  switch (status) {
    case "SURGING":
      return "border-teal/50 text-teal bg-teal/10";
    case "RISING":
      return "border-ion/50 text-ion bg-ion/10";
    case "COOLING":
      return "border-rose/50 text-rose bg-rose/10";
    default:
      return "border-amber/50 text-amber bg-amber/10";
  }
}

export default function TrendingTopicsPage() {
  const { selectedDatasetId, liveVersion } = useDataset();
  const [topics, setTopics] = useState<TrendingTopicItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(null);
  const [hiddenTopicIds, setHiddenTopicIds] = useState<Set<number>>(new Set());
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [chartMode, setChartMode] = useState<ChartMode>("smoothed");
  const [sortMode, setSortMode] = useState<SortMode>("growth");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [activePostId, setActivePostId] = useState<string | null>(null);

  const detailRef = useRef<HTMLDivElement>(null);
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
      setSelectedTopicId((prev) => {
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

  const selectedTopic = useMemo(() => {
    return (
      topics.find((t) => t.topic_id === selectedTopicId) ||
      sortedTopics[0] ||
      topics[0] ||
      null
    );
  }, [topics, sortedTopics, selectedTopicId]);

  const handleInspectTopic = (topicId: number) => {
    setSelectedTopicId(topicId);
    requestAnimationFrame(() => {
      detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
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

  const detailTimeline = selectedTopic?.temporal_volume || [];
  const detailRaw = detailTimeline.map((d) => d.count);
  const detailSmooth = movingAverage(detailRaw, 3);
  const detailMax = Math.max(1, ...detailRaw);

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
              onClick={() => handleInspectTopic(fastestRising.topic_id)}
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
              onClick={() => handleInspectTopic(volumeLeader.topic_id)}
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
              onClick={() => handleInspectTopic(engagementLeader.topic_id)}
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

      {/* Topic Cards Grid (Tiles on Top) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {sortedTopics.map((t, idx) => {
          const isPositive = t.growth_rate >= 0;
          const isSelected = selectedTopic?.topic_id === t.topic_id;
          return (
            <AnimatedItem key={t.topic_id}>
              <TiltCard
                maxTilt={4}
                onClick={() => handleInspectTopic(t.topic_id)}
                className={`p-6 flex flex-col justify-between space-y-4 bg-surface/90 cursor-pointer ${
                  isSelected ? "border-ion ring-1 ring-ion/40" : ""
                }`}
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
                    <span className="text-ion">
                      {isSelected ? "INSPECTING ▼" : "CLICK FOR DETAILS ↓"}
                    </span>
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

      {/* Selected Topic Full Description & Posts Inspector */}
      {selectedTopic && (
        <div ref={detailRef} className="scroll-mt-4">
          <AnimatedItem>
            <div className="glass-panel rounded-xl p-6 sm:p-8 space-y-6 border-ion/30">
              {/* Detail Header */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-hairline">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: selectedTopic.color }}
                    />
                    <span
                      className={`px-2 py-0.5 font-mono text-[9px] tracking-[0.2em] uppercase border rounded ${momentumBadgeStyle(
                        selectedTopic.momentum_status
                      )}`}
                    >
                      {selectedTopic.momentum_status || "STEADY"}
                    </span>
                    <span className="font-mono text-[10px] text-content-muted uppercase">
                      TREND SCORE: <strong className="text-content">{selectedTopic.trending_score ?? 0}</strong>
                    </span>
                  </div>
                  <h2 className="font-display text-lg sm:text-xl tracking-wide uppercase text-content">
                    {selectedTopic.topic_name}
                  </h2>
                  <p className="text-xs sm:text-sm text-content-muted leading-relaxed">
                    Clustering{" "}
                    <strong className="text-content">{selectedTopic.post_count}</strong> posts across{" "}
                    <strong className="text-content">{selectedTopic.unique_authors ?? 0}</strong> contributors
                    {selectedTopic.top_keywords.length > 0 && (
                      <>
                        {" "}around{" "}
                        <span className="font-mono text-ion">
                          {selectedTopic.top_keywords.slice(0, 5).map((k) => `#${k}`).join(", ")}
                        </span>
                      </>
                    )}
                    {selectedTopic.peak_date
                      ? ` — peaking on ${selectedTopic.peak_date} (${selectedTopic.peak_count ?? 0} posts).`
                      : "."}
                  </p>
                </div>

                <div className="flex items-center gap-4 font-mono shrink-0">
                  <div className="text-right">
                    <div className="text-[9px] tracking-wider text-content-muted uppercase">
                      PERIOD GROWTH
                    </div>
                    <div
                      className={`text-2xl font-bold tabular-nums ${
                        selectedTopic.growth_rate >= 0 ? "text-teal" : "text-rose"
                      }`}
                    >
                      {selectedTopic.growth_rate >= 0
                        ? `+${selectedTopic.growth_rate}%`
                        : `${selectedTopic.growth_rate}%`}
                    </div>
                  </div>
                </div>
              </div>

              {/* Detail KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
                  <div className="font-mono text-[9px] text-content-muted uppercase">EARLY → RECENT</div>
                  <div className="font-mono text-sm font-bold text-content mt-1 flex items-center gap-1.5 tabular-nums">
                    <span>{selectedTopic.early_window_count ?? 0}</span>
                    <ArrowRight className="w-3 h-3 text-ion" />
                    <span className="text-ion">{selectedTopic.recent_window_count ?? 0}</span>
                  </div>
                </div>
                <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
                  <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-amber" /> PEAK SPIKE
                  </div>
                  <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                    {selectedTopic.peak_date || "—"} ({selectedTopic.peak_count ?? 0}p)
                  </div>
                </div>
                <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
                  <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                    <Users className="w-3 h-3 text-teal" /> AUTHORS
                  </div>
                  <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                    <CountUp value={selectedTopic.unique_authors ?? 0} />
                  </div>
                </div>
                <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
                  <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                    <Heart className="w-3 h-3 text-rose" /> TOTAL LIKES
                  </div>
                  <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                    <CountUp value={selectedTopic.total_likes ?? 0} />
                  </div>
                </div>
                <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
                  <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                    <MessageSquare className="w-3 h-3 text-ion" /> COMMENTS
                  </div>
                  <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                    <CountUp value={selectedTopic.total_comments ?? 0} />
                  </div>
                </div>
                <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
                  <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                    <Share2 className="w-3 h-3 text-violet" /> SHARES
                  </div>
                  <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                    <CountUp value={selectedTopic.total_shares ?? 0} />
                  </div>
                </div>
              </div>

              {/* Focused Topic Volume Bar + Community Drivers + Top Viral Posts */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Timeline + Community Breakdown */}
                <div className="lg:col-span-5 space-y-5">
                  <div className="p-4 bg-raised/60 border border-hairline rounded-lg space-y-3">
                    <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-ion" />
                        DAILY POST CADENCE & TRENDLINE
                      </span>
                      <span>AVG {selectedTopic.avg_engagement ?? 0} ENG/POST</span>
                    </div>

                    {detailTimeline.length > 0 && (
                      <svg viewBox="0 0 420 120" className="w-full h-28">
                        {detailTimeline.map((pt, i) => {
                          const barW = Math.max(3, 380 / detailTimeline.length - 2);
                          const x = 16 + (i / Math.max(1, detailTimeline.length)) * 388;
                          const h = (pt.count / detailMax) * 86;
                          return (
                            <rect
                              key={i}
                              x={x}
                              y={98 - h}
                              width={barW}
                              height={Math.max(1, h)}
                              rx={1.5}
                              fill={selectedTopic.color}
                              fillOpacity={0.35}
                            />
                          );
                        })}
                        <path
                          d={buildSmoothPath(
                            detailSmooth.map((v, i) => ({
                              x: 20 + (i / Math.max(1, detailSmooth.length - 1)) * 384,
                              y: 98 - (v / detailMax) * 86,
                            }))
                          )}
                          fill="none"
                          stroke={selectedTopic.color}
                          strokeWidth={2}
                        />
                        <text x="16" y="114" fill="#8C9BB0" fontSize="8" fontFamily="monospace">
                          {detailTimeline[0]?.date}
                        </text>
                        <text
                          x="404"
                          y="114"
                          textAnchor="end"
                          fill="#8C9BB0"
                          fontSize="8"
                          fontFamily="monospace"
                        >
                          {detailTimeline[detailTimeline.length - 1]?.date}
                        </text>
                      </svg>
                    )}
                  </div>

                  {/* Community Drivers */}
                  <div className="p-4 bg-raised/60 border border-hairline rounded-lg space-y-3">
                    <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted">
                      COMMUNITY DRIVERS OF THIS TREND
                    </div>
                    {selectedTopic.top_communities && selectedTopic.top_communities.length > 0 ? (
                      <div className="space-y-2.5">
                        {selectedTopic.top_communities.map((comm) => (
                          <div key={comm.community_id} className="space-y-1 font-mono text-[11px]">
                            <div className="flex justify-between">
                              <span className="text-content flex items-center gap-1.5 truncate">
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: comm.color }}
                                />
                                {comm.name}
                              </span>
                              <span className="text-content-muted tabular-nums">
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
                      <div className="font-mono text-xs text-content-muted">
                        Community attribution not computed yet.
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Top Viral Posts Driving the Trend */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted">
                    TOP ENGAGING POSTS DRIVING THIS TREND
                  </div>
                  {selectedTopic.top_posts && selectedTopic.top_posts.length > 0 ? (
                    <div className="space-y-3">
                      {selectedTopic.top_posts.map((post) => (
                        <button
                          key={post.post_id}
                          type="button"
                          onClick={() => setActivePostId(post.post_id)}
                          className="w-full text-left p-4 bg-raised/70 border border-hairline hover:border-ion/60 rounded-lg space-y-2 transition-colors group"
                        >
                          <div className="flex items-center justify-between font-mono text-[10px] text-content-muted">
                            <span className="text-ion font-semibold">@{post.author}</span>
                            <span className="flex items-center gap-2">
                              <span>{post.date}</span>
                              <span className="text-ion opacity-80 group-hover:opacity-100">
                                READ FULL →
                              </span>
                            </span>
                          </div>
                          <p className="text-xs text-content leading-relaxed">"{post.text}"</p>
                          <div className="flex items-center gap-4 pt-1 border-t border-hairline font-mono text-[10px] text-content-muted tabular-nums">
                            <span className="flex items-center gap-1">
                              <Heart className="w-3 h-3 text-rose" /> {post.likes}
                            </span>
                            <span className="flex items-center gap-1">
                              <MessageSquare className="w-3 h-3 text-ion" /> {post.comments}
                            </span>
                            <span className="flex items-center gap-1">
                              <Share2 className="w-3 h-3 text-teal" /> {post.shares}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 bg-raised/50 border border-hairline rounded-lg text-center font-mono text-xs text-content-muted">
                      No posts available for this topic.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </AnimatedItem>
        </div>
      )}

      {/* Multi-Topic Trend Trajectory Visualization (Graph below Description) */}
      {allDates.length > 1 && (
        <AnimatedItem>
          <div className="glass-panel rounded-xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-hairline">
              <div>
                <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content">
                  TOPIC MOMENTUM TRAJECTORIES
                </h2>
                <p className="font-mono text-[10px] text-content-muted mt-1">
                  SMOOTHED 3-DAY VELOCITY WAVES & EARLY VS. RECENT WINDOW COMPARISON (CLICK TOPIC TO FOCUS)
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
                const isSelected = selectedTopic?.topic_id === t.topic_id;
                return (
                  <button
                    key={t.topic_id}
                    onClick={() => {
                      if (isHidden) {
                        toggleTopicVisibility(t.topic_id);
                      }
                      setSelectedTopicId(t.topic_id);
                    }}
                    onDoubleClick={() => toggleTopicVisibility(t.topic_id)}
                    title="Click to highlight topic, double-click to hide/show"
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
              /* Early vs Recent Window Comparison Bars */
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
                      onClick={() => setSelectedTopicId(t.topic_id)}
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
              /* Smoothed or Raw Multi-Topic SVG Chart */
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

                  {/* Vertical Midpoint Split Marker (Early vs Recent Boundary) */}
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

                      const isFocused = !selectedTopic || selectedTopic.topic_id === t.topic_id;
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

      <PostDetailModal
        postId={activePostId}
        datasetId={selectedDatasetId}
        onClose={() => setActivePostId(null)}
        onSelectPost={(pid) => setActivePostId(pid)}
      />
    </PageTransition>
  );
}
