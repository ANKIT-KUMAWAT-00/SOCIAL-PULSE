"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  FileText,
  Users,
  Layers,
  Network,
  Share2,
  AlertTriangle,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import { api } from "@/lib/api";
import { OverviewMetrics, TrendingTopicItem } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { TiltCard } from "@/components/ui/TiltCard";
import { CountUp } from "@/components/ui/CountUp";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";
import { PostDetailModal } from "@/components/ui/PostDetailModal";
import { RayPipelineExplorer } from "@/components/charts/RayPipelineExplorer";

export default function OverviewPage() {
  const { selectedDatasetId, liveVersion } = useDataset();
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [trendingTopics, setTrendingTopics] = useState<TrendingTopicItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const silentRef = useRef(false);

  const loadOverview = useCallback(async () => {
    const silent = silentRef.current;
    silentRef.current = false;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const [data, trendRes] = await Promise.all([
        api.getOverviewMetrics(selectedDatasetId ?? undefined),
        api.getTrendingTopics(selectedDatasetId ?? undefined).catch(() => ({
          dataset_id: selectedDatasetId ?? 0,
          trending_topics: [],
        })),
      ]);
      setMetrics(data);
      setTrendingTopics(trendRes.trending_topics || []);
    } catch (err: any) {
      setError(err.message || "Failed to load overview data from backend.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (liveVersion > 0) {
      silentRef.current = true;
      loadOverview();
    }
  }, [liveVersion, loadOverview]);

  if (loading) {
    return <LoadingState label="CALIBRATING TELEMETRY FEED..." />;
  }

  if (error || !metrics) {
    return <OfflineState title="CONNECTION OFFLINE" message={error} onRetry={loadOverview} />;
  }

  if (metrics.total_posts === 0) {
    return (
      <EmptyState
        title="NO TELEMETRY RECORDED"
        message="Upload a dataset or generate a synthetic cohort to view analytical telemetry."
      />
    );
  }

  const kpis = [
    {
      label: "TOTAL POSTS",
      rawNumber: metrics.total_posts,
      sub: "Corpus text records",
      icon: FileText,
      accent: "text-ion",
      border: "hover:border-ion/40",
    },
    {
      label: "GRAPH USERS",
      rawNumber: metrics.total_users,
      sub: "Active nodes in network",
      icon: Users,
      accent: "text-teal",
      border: "hover:border-teal/40",
    },
    {
      label: "TOPIC CLUSTERS",
      rawNumber: metrics.discovered_topics,
      sub: "Semantic partitions",
      icon: Layers,
      accent: "text-violet",
      border: "hover:border-violet/40",
    },
    {
      label: "COMMUNITIES",
      rawNumber: metrics.discovered_communities,
      sub: "Louvain modularity",
      icon: Network,
      accent: "text-amber",
      border: "hover:border-amber/40",
    },
    {
      label: "RELATIONSHIPS",
      rawNumber: metrics.total_connections,
      sub: "Inter-user edges",
      icon: Share2,
      accent: "text-ion",
      border: "hover:border-ion/40",
    },
    {
      label: "NOISE FRACTION",
      rawNumber: metrics.noise_outlier_percentage,
      suffix: "%",
      decimals: 1,
      sub: "HDBSCAN outliers",
      icon: AlertTriangle,
      accent: "text-rose",
      border: "hover:border-rose/40",
    },
  ];

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Page Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-ion uppercase mb-2">
            01 // COMMAND OVERVIEW
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content">
            EXECUTIVE PULSE
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            ACTIVE DATASET:{" "}
            <span className="text-content font-medium">{metrics.dataset_name}</span>
          </p>
        </div>

        <button
          onClick={loadOverview}
          className="self-start sm:self-auto px-4 py-2 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded shadow-sm"
        >
          <RefreshCw className="w-3.5 h-3.5 text-ion" />
          <span>REFRESH ANALYTICS</span>
        </button>
      </AnimatedItem>

      {/* KPI Cards with 3D Tilt and Spring Physics */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <AnimatedItem key={idx}>
              <TiltCard maxTilt={5} className="p-4 bg-surface/90">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-[9px] tracking-[0.2em] text-content-muted uppercase truncate">
                    {kpi.label}
                  </span>
                  <Icon className={`w-3.5 h-3.5 ${kpi.accent}`} />
                </div>
                <div className="font-mono text-xl sm:text-2xl font-bold tracking-tight text-content my-1">
                  <CountUp
                    value={kpi.rawNumber}
                    decimals={kpi.decimals ?? 0}
                    suffix={kpi.suffix ?? ""}
                  />
                </div>
                <div className="font-mono text-[9px] text-content-muted tracking-wider truncate">
                  {kpi.sub}
                </div>
              </TiltCard>
            </AnimatedItem>
          );
        })}
      </div>

      {/* Interactive Ray Telemetry Pipeline — Click Any Ray for Top Community */}
      {trendingTopics.length > 0 && (
        <AnimatedItem>
          <RayPipelineExplorer
            topics={trendingTopics}
            totalPosts={metrics.total_posts}
            totalUsers={metrics.total_users}
            totalCommunities={metrics.discovered_communities}
            datasetId={selectedDatasetId}
            onSelectPost={(pid) => setActivePostId(pid)}
          />
        </AnimatedItem>
      )}

      {/* Main Visual Summaries (Topics & Communities Distribution) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Topic Distribution */}
        <AnimatedItem>
          <TiltCard maxTilt={3} className="p-6 bg-surface/90 space-y-4">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <div>
                <div className="font-mono text-[9px] tracking-[0.28em] text-content-muted uppercase mb-0.5">
                  SEMANTIC SPECTRUM
                </div>
                <h2 className="font-display text-xs tracking-[0.12em] uppercase text-content">
                  TOPIC CLUSTER DENSITY
                </h2>
              </div>
              <Link
                href="/dashboard/topics"
                className="font-mono text-[10px] tracking-[0.16em] uppercase text-ion hover:text-ion-light flex items-center gap-1 transition-colors"
              >
                <span>EXPLORE</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-3">
              {metrics.topic_distribution.slice(0, 6).map((t) => (
                <div key={t.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-content truncate max-w-[280px]">{t.name}</span>
                    <span className="text-content-muted">{t.count} posts</span>
                  </div>
                  <div className="w-full h-1.5 bg-raised rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(6, (t.count / Math.max(1, metrics.total_posts)) * 100)
                        )}%`,
                        backgroundColor: t.color || "#4FA3E0",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </TiltCard>
        </AnimatedItem>

        {/* Community Distribution */}
        <AnimatedItem>
          <TiltCard maxTilt={3} className="p-6 bg-surface/90 space-y-4">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <div>
                <div className="font-mono text-[9px] tracking-[0.28em] text-content-muted uppercase mb-0.5">
                  TOPOLOGICAL STRUCTURE
                </div>
                <h2 className="font-display text-xs tracking-[0.12em] uppercase text-content">
                  COMMUNITY COHORT SIZE
                </h2>
              </div>
              <Link
                href="/dashboard/communities"
                className="font-mono text-[10px] tracking-[0.16em] uppercase text-ion hover:text-ion-light flex items-center gap-1 transition-colors"
              >
                <span>EXPLORE</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-3">
              {metrics.community_distribution.slice(0, 6).map((c) => (
                <div key={c.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-content truncate max-w-[280px]">{c.name}</span>
                    <span className="text-content-muted">{c.count} members</span>
                  </div>
                  <div className="w-full h-1.5 bg-raised rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(6, (c.count / Math.max(1, metrics.total_users)) * 100)
                        )}%`,
                        backgroundColor: c.color || "#4DB6A0",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </TiltCard>
        </AnimatedItem>
      </div>

      {/* Algorithm Benchmark Table */}
      <AnimatedItem>
        <div className="border border-hairline bg-surface/90 rounded-xl p-6 sm:p-8 space-y-5 shadow-glass">
          <div className="flex items-center justify-between border-b border-hairline pb-4">
            <div>
              <div className="font-mono text-[9px] tracking-[0.28em] text-content-muted uppercase mb-1">
                EMPIRICAL METRICS
              </div>
              <h2 className="font-display text-sm tracking-[0.1em] uppercase text-content">
                ALGORITHM PERFORMANCE COMPARISON
              </h2>
            </div>
            <Link
              href="/dashboard/experiments"
              className="font-mono text-[10px] tracking-[0.2em] uppercase text-ion hover:text-rose flex items-center gap-1 transition-colors"
            >
              <span>RUN BENCHMARK</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {metrics.algorithm_benchmark.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-raised text-content-muted border-b border-hairline uppercase text-[10px] tracking-[0.18em]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Algorithm</th>
                    <th className="py-3 px-4 font-medium">Clusters</th>
                    <th className="py-3 px-4 font-medium">Outliers</th>
                    <th className="py-3 px-4 font-medium">Silhouette</th>
                    <th className="py-3 px-4 font-medium">Davies-Bouldin</th>
                    <th className="py-3 px-4 font-medium">Calinski-Harabasz</th>
                    <th className="py-3 px-4 font-medium">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-content-muted tabular-nums">
                  {metrics.algorithm_benchmark.map((b) => (
                    <tr key={b.id} className="hover:bg-raised/40 transition-colors">
                      <td className="py-3 px-4 font-semibold text-content flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-ion" />
                        {b.name}
                      </td>
                      <td className="py-3 px-4 text-content">{b.clusters}</td>
                      <td className="py-3 px-4 text-rose">{b.outliers}</td>
                      <td className="py-3 px-4 text-ion font-semibold">
                        {b.silhouette !== null ? b.silhouette.toFixed(4) : "—"}
                      </td>
                      <td className="py-3 px-4">
                        {b.davies_bouldin !== null ? b.davies_bouldin.toFixed(4) : "—"}
                      </td>
                      <td className="py-3 px-4">
                        {b.calinski_harabasz !== null ? b.calinski_harabasz.toFixed(2) : "—"}
                      </td>
                      <td className="py-3 px-4 text-content-muted">{b.duration_ms.toFixed(1)}ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-10 text-center font-mono text-[11px] tracking-[0.2em] uppercase text-content-muted">
              NO BENCHMARKS RECORDED YET. LAUNCH AN EXPERIMENT IN THE ML LAB TO COMPARE ALGORITHMS.
            </div>
          )}
        </div>
      </AnimatedItem>

      {/* Recent Ingested Activity Sample */}
      <AnimatedItem>
        <div className="border border-hairline bg-surface/90 rounded-xl p-6 sm:p-8 space-y-5 shadow-glass">
          <div className="border-b border-hairline pb-4">
            <div className="font-mono text-[9px] tracking-[0.28em] text-content-muted uppercase mb-1">
              CORPUS STREAM
            </div>
            <h2 className="font-display text-sm tracking-[0.1em] uppercase text-content">
              RECENT ANALYZED POSTS
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {metrics.recent_activity.map((post) => (
              <button
                key={post.id}
                type="button"
                onClick={() => setActivePostId(post.post_id)}
                className="text-left p-4 bg-raised/70 border border-hairline hover:border-ion/60 transition-colors space-y-2 rounded-lg group"
              >
                <div className="flex items-center justify-between text-[10px] font-mono tracking-wider text-content-muted">
                  <span className="text-ion font-medium">@{post.author}</span>
                  <span className="flex items-center gap-2">
                    <span>{post.likes} LIKES</span>
                    <span className="text-ion opacity-75 group-hover:opacity-100">DETAILS →</span>
                  </span>
                </div>
                <p className="text-xs text-content/90 line-clamp-2 leading-relaxed">
                  "{post.text}"
                </p>
              </button>
            ))}
          </div>
        </div>
      </AnimatedItem>

      <PostDetailModal
        postId={activePostId}
        datasetId={selectedDatasetId}
        onClose={() => setActivePostId(null)}
        onSelectPost={(pid) => setActivePostId(pid)}
      />
    </PageTransition>
  );
}
