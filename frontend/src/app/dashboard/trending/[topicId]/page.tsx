"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Activity,
  Calendar,
  Heart,
  MessageSquare,
  Share2,
  Users,
  RefreshCw,
  Flame,
} from "lucide-react";
import { api } from "@/lib/api";
import { TrendingTopicItem } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { CountUp } from "@/components/ui/CountUp";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";
import { PostDetailModal } from "@/components/ui/PostDetailModal";
import { buildSmoothPath, momentumBadgeStyle, movingAverage } from "@/lib/trendingUtils";

export default function TrendingTopicDetailPage() {
  const params = useParams<{ topicId: string }>();
  const searchParams = useSearchParams();
  const { selectedDatasetId, liveVersion } = useDataset();

  const queryDatasetId = searchParams.get("dataset_id");
  const effectiveDatasetId = queryDatasetId ? Number(queryDatasetId) : selectedDatasetId;
  const targetTopicId = Number(params.topicId);

  const [topics, setTopics] = useState<TrendingTopicItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const silentRef = useRef(false);

  const loadTopicDetails = useCallback(async () => {
    const silent = silentRef.current;
    silentRef.current = false;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const res = await api.getTrendingTopics(effectiveDatasetId ?? undefined);
      setTopics(res.trending_topics);
    } catch (err: any) {
      setError(err.message || "Failed to load topic details.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [effectiveDatasetId]);

  useEffect(() => {
    loadTopicDetails();
  }, [loadTopicDetails]);

  useEffect(() => {
    if (liveVersion > 0) {
      silentRef.current = true;
      loadTopicDetails();
    }
  }, [liveVersion, loadTopicDetails]);

  const topic = useMemo(
    () => topics.find((t) => t.topic_id === targetTopicId) || null,
    [topics, targetTopicId]
  );

  const siblingTopics = useMemo(
    () => topics.filter((t) => t.topic_id !== targetTopicId).slice(0, 6),
    [topics, targetTopicId]
  );

  if (loading) {
    return <LoadingState label="LOADING TOPIC INTELLIGENCE BRIEFING..." />;
  }

  if (error) {
    return <OfflineState title="TOPIC DETAIL OFFLINE" message={error} onRetry={loadTopicDetails} />;
  }

  if (!topic) {
    return (
      <div className="max-w-[1200px] mx-auto space-y-6">
        <Link
          href="/dashboard/trending"
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-surface border border-hairline hover:border-ion rounded-lg font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted hover:text-content transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-ion" />
          <span>BACK TO TRENDING TOPICS</span>
        </Link>
        <EmptyState
          title="TOPIC NOT FOUND"
          message="This topic cluster may have shifted after a live sync update. Return to Trending Topics to pick an active topic."
        />
      </div>
    );
  }

  const detailTimeline = topic.temporal_volume || [];
  const detailRaw = detailTimeline.map((d) => d.count);
  const detailSmooth = movingAverage(detailRaw, 3);
  const detailMax = Math.max(1, ...detailRaw);

  return (
    <PageTransition className="space-y-6 max-w-[1400px] mx-auto">
      {/* Top Navigation & Actions */}
      <AnimatedItem className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard/trending"
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-surface border border-hairline hover:border-ion rounded-lg font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted hover:text-content transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-ion" />
          <span>BACK TO TRENDING TOPICS</span>
        </Link>

        <button
          onClick={loadTopicDetails}
          className="px-4 py-2 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded-lg shadow-sm"
        >
          <RefreshCw className="w-3.5 h-3.5 text-ion" />
          <span>REFRESH TOPIC</span>
        </button>
      </AnimatedItem>

      {/* Main Topic Description & Briefing Card */}
      <AnimatedItem>
        <div className="glass-panel rounded-2xl p-6 sm:p-8 space-y-6 border-ion/30">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-6 border-b border-hairline">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: topic.color }} />
                <span
                  className={`px-2.5 py-0.5 font-mono text-[9px] tracking-[0.2em] uppercase border rounded ${momentumBadgeStyle(
                    topic.momentum_status
                  )}`}
                >
                  {topic.momentum_status || "STEADY"}
                </span>
                <span className="font-mono text-[10px] text-content-muted uppercase">
                  TREND SCORE: <strong className="text-content">{topic.trending_score ?? 0}</strong>
                </span>
              </div>

              <h1 className="font-display text-2xl sm:text-3xl tracking-wide uppercase text-content">
                {topic.topic_name}
              </h1>

              <p className="text-sm text-content-muted leading-relaxed max-w-3xl">
                Clustering <strong className="text-content">{topic.post_count}</strong> real posts
                and discussions across{" "}
                <strong className="text-content">{topic.unique_authors ?? 0}</strong> unique
                contributors
                {topic.top_keywords.length > 0 && (
                  <>
                    {" "}centered on{" "}
                    <span className="font-mono text-ion">
                      {topic.top_keywords.slice(0, 6).map((k) => `#${k}`).join(", ")}
                    </span>
                  </>
                )}
                {topic.peak_date
                  ? ` — reaching peak velocity on ${topic.peak_date} (${topic.peak_count ?? 0} posts).`
                  : "."}
              </p>

              {topic.top_keywords.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {topic.top_keywords.map((kw, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-0.5 text-[10px] font-mono bg-raised text-ion border border-ion/30 rounded"
                    >
                      #{kw}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 font-mono shrink-0 bg-raised/60 border border-hairline rounded-xl px-5 py-3">
              <div className="text-right">
                <div className="text-[9px] tracking-wider text-content-muted uppercase">
                  PERIOD GROWTH
                </div>
                <div
                  className={`text-3xl font-bold tabular-nums ${
                    topic.growth_rate >= 0 ? "text-teal" : "text-rose"
                  }`}
                >
                  {topic.growth_rate >= 0 ? `+${topic.growth_rate}%` : `${topic.growth_rate}%`}
                </div>
              </div>
            </div>
          </div>

          {/* 6-KPI Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
              <div className="font-mono text-[9px] text-content-muted uppercase">EARLY → RECENT</div>
              <div className="font-mono text-sm font-bold text-content mt-1 flex items-center gap-1.5 tabular-nums">
                <span>{topic.early_window_count ?? 0}</span>
                <ArrowRight className="w-3 h-3 text-ion" />
                <span className="text-ion">{topic.recent_window_count ?? 0}</span>
              </div>
            </div>
            <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
              <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                <Calendar className="w-3 h-3 text-amber" /> PEAK SPIKE
              </div>
              <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                {topic.peak_date || "—"} ({topic.peak_count ?? 0}p)
              </div>
            </div>
            <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
              <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                <Users className="w-3 h-3 text-teal" /> AUTHORS
              </div>
              <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                <CountUp value={topic.unique_authors ?? 0} />
              </div>
            </div>
            <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
              <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                <Heart className="w-3 h-3 text-rose" /> TOTAL LIKES
              </div>
              <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                <CountUp value={topic.total_likes ?? 0} />
              </div>
            </div>
            <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
              <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                <MessageSquare className="w-3 h-3 text-ion" /> COMMENTS
              </div>
              <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                <CountUp value={topic.total_comments ?? 0} />
              </div>
            </div>
            <div className="p-3.5 bg-raised/70 border border-hairline rounded-lg">
              <div className="font-mono text-[9px] text-content-muted uppercase flex items-center gap-1">
                <Share2 className="w-3 h-3 text-violet" /> SHARES
              </div>
              <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                <CountUp value={topic.total_shares ?? 0} />
              </div>
            </div>
          </div>

          {/* Visualizations + Engaging News Posts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Daily Cadence Chart + Community Drivers */}
            <div className="lg:col-span-5 space-y-5">
              <div className="p-4 bg-raised/60 border border-hairline rounded-xl space-y-3">
                <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-ion" />
                    DAILY POST CADENCE & TRENDLINE
                  </span>
                  <span>AVG {topic.avg_engagement ?? 0} ENG/POST</span>
                </div>

                {detailTimeline.length > 0 && (
                  <svg viewBox="0 0 420 130" className="w-full h-32">
                    {detailTimeline.map((pt, i) => {
                      const barW = Math.max(3, 380 / detailTimeline.length - 2);
                      const x = 16 + (i / Math.max(1, detailTimeline.length)) * 388;
                      const h = (pt.count / detailMax) * 94;
                      return (
                        <rect
                          key={i}
                          x={x}
                          y={106 - h}
                          width={barW}
                          height={Math.max(1, h)}
                          rx={1.5}
                          fill={topic.color}
                          fillOpacity={0.35}
                        />
                      );
                    })}
                    <path
                      d={buildSmoothPath(
                        detailSmooth.map((v, i) => ({
                          x: 20 + (i / Math.max(1, detailSmooth.length - 1)) * 384,
                          y: 106 - (v / detailMax) * 94,
                        }))
                      )}
                      fill="none"
                      stroke={topic.color}
                      strokeWidth={2.2}
                    />
                    <text x="16" y="124" fill="#8C9BB0" fontSize="8" fontFamily="monospace">
                      {detailTimeline[0]?.date}
                    </text>
                    <text
                      x="404"
                      y="124"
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

              <div className="p-4 bg-raised/60 border border-hairline rounded-xl space-y-3">
                <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted">
                  COMMUNITY DRIVERS OF THIS TREND
                </div>
                {topic.top_communities && topic.top_communities.length > 0 ? (
                  <div className="space-y-2.5">
                    {topic.top_communities.map((comm) => (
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

            {/* Right: Top Engaging News & Posts Driving This Trend */}
            <div className="lg:col-span-7 space-y-3">
              <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted">
                TOP ENGAGING NEWS & POSTS DRIVING THIS TREND (CLICK TO READ)
              </div>
              {topic.top_posts && topic.top_posts.length > 0 ? (
                <div className="space-y-3">
                  {topic.top_posts.map((post) => (
                    <button
                      key={post.post_id}
                      type="button"
                      onClick={() => setActivePostId(post.post_id)}
                      className="w-full text-left p-4 bg-raised/70 border border-hairline hover:border-ion/60 rounded-xl space-y-2 transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] text-content-muted">
                        <span className="text-ion font-semibold">@{post.author}</span>
                        <span className="flex items-center gap-2">
                          <span>{post.date}</span>
                          <span className="text-ion opacity-80 group-hover:opacity-100">
                            READ ARTICLE →
                          </span>
                        </span>
                      </div>
                      <p className="text-sm text-content leading-relaxed">"{post.text}"</p>
                      <div className="flex items-center gap-4 pt-1.5 border-t border-hairline font-mono text-[10px] text-content-muted tabular-nums">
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
                <div className="p-6 bg-raised/50 border border-hairline rounded-xl text-center font-mono text-xs text-content-muted">
                  No posts available for this topic.
                </div>
              )}
            </div>
          </div>
        </div>
      </AnimatedItem>

      {/* Switch to Other Trending Topics */}
      {siblingTopics.length > 0 && (
        <AnimatedItem className="space-y-3 pt-2">
          <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted">
            <Flame className="w-3.5 h-3.5 text-amber" />
            <span>OTHER TRENDING TOPICS</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {siblingTopics.map((st) => (
              <Link
                key={st.topic_id}
                href={`/dashboard/trending/${st.topic_id}${
                  effectiveDatasetId ? `?dataset_id=${effectiveDatasetId}` : ""
                }`}
                className="p-4 bg-surface/90 border border-hairline hover:border-ion/50 rounded-xl flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: st.color }}
                  />
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-bold text-content truncate">
                      {st.topic_name}
                    </div>
                    <div className="font-mono text-[10px] text-content-muted">
                      {st.post_count} posts
                    </div>
                  </div>
                </div>
                <span
                  className={`font-mono text-xs font-bold shrink-0 tabular-nums ${
                    st.growth_rate >= 0 ? "text-teal" : "text-rose"
                  }`}
                >
                  {st.growth_rate >= 0 ? `+${st.growth_rate}%` : `${st.growth_rate}%`}
                </span>
              </Link>
            ))}
          </div>
        </AnimatedItem>
      )}

      <PostDetailModal
        postId={activePostId}
        datasetId={effectiveDatasetId}
        onClose={() => setActivePostId(null)}
        onSelectPost={(pid) => setActivePostId(pid)}
      />
    </PageTransition>
  );
}
