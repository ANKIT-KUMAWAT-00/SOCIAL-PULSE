"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { GitCompare, AlertTriangle, Search, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { TopicVisualizationData, NetworkGraphData } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { TiltCard } from "@/components/ui/TiltCard";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";
import { PostDetailModal } from "@/components/ui/PostDetailModal";

export default function ClusterAnalysisPage() {
  const { selectedDatasetId, liveVersion } = useDataset();
  const [topicData, setTopicData] = useState<TopicVisualizationData | null>(null);
  const [graphData, setGraphData] = useState<NetworkGraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [clusterAId, setClusterAId] = useState<number | null>(null);
  const [clusterBId, setClusterBId] = useState<number | null>(null);
  const [outlierSearch, setOutlierSearch] = useState("");
  const [hoveredUser, setHoveredUser] = useState<string | null>(null);
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const silentRef = useRef(false);

  const loadData = useCallback(async () => {
    const silent = silentRef.current;
    silentRef.current = false;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const [tRes, gRes] = await Promise.all([
        api.getTopicVisualization(selectedDatasetId ?? undefined),
        api.getNetworkGraph(selectedDatasetId ?? undefined),
      ]);
      setTopicData(tRes);
      setGraphData(gRes);

      const validClusters = tRes.clusters.filter((c) => c.cluster_label_id !== -1);
      if (validClusters.length >= 2) {
        setClusterAId((prev) =>
          prev !== null && validClusters.some((c) => c.cluster_label_id === prev)
            ? prev
            : validClusters[0].cluster_label_id
        );
        setClusterBId((prev) =>
          prev !== null && validClusters.some((c) => c.cluster_label_id === prev)
            ? prev
            : validClusters[1].cluster_label_id
        );
      } else if (validClusters.length === 1) {
        setClusterAId(validClusters[0].cluster_label_id);
        setClusterBId(validClusters[0].cluster_label_id);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load cluster analysis data.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (liveVersion > 0) {
      silentRef.current = true;
      loadData();
    }
  }, [liveVersion, loadData]);

  const validClusters = useMemo(
    () => (topicData?.clusters || []).filter((c) => c.cluster_label_id !== -1),
    [topicData]
  );

  const clusterA = validClusters.find((c) => c.cluster_label_id === clusterAId);
  const clusterB = validClusters.find((c) => c.cluster_label_id === clusterBId);

  const statsForCluster = useCallback(
    (clusterLabelId: number | undefined) => {
      if (clusterLabelId === undefined || !topicData) {
        return { avgLikes: 0, avgComments: 0, uniqueAuthors: 0 };
      }
      const pts = topicData.points.filter((p) => p.topic_cluster_id === clusterLabelId);
      if (pts.length === 0) return { avgLikes: 0, avgComments: 0, uniqueAuthors: 0 };
      const likes = pts.reduce((acc, p) => acc + p.likes, 0) / pts.length;
      const comments = pts.reduce((acc, p) => acc + p.comments, 0) / pts.length;
      const authors = new Set(pts.map((p) => p.user_id)).size;
      return {
        avgLikes: Number(likes.toFixed(1)),
        avgComments: Number(comments.toFixed(1)),
        uniqueAuthors: authors,
      };
    },
    [topicData]
  );

  const statsA = statsForCluster(clusterA?.cluster_label_id);
  const statsB = statsForCluster(clusterB?.cluster_label_id);

  const keywordOverlap = useMemo(() => {
    if (!clusterA || !clusterB) return [];
    const setB = new Set(clusterB.top_keywords.map((k) => k.toLowerCase()));
    return clusterA.top_keywords.filter((k) => setB.has(k.toLowerCase()));
  }, [clusterA, clusterB]);

  const outlierPoints = useMemo(() => {
    if (!topicData) return [];
    return topicData.points.filter(
      (p) =>
        (p.is_outlier || p.topic_cluster_id === -1) &&
        (!outlierSearch ||
          p.text.toLowerCase().includes(outlierSearch.toLowerCase()) ||
          p.user_id.toLowerCase().includes(outlierSearch.toLowerCase()))
    );
  }, [topicData, outlierSearch]);

  const coreAvgLikes = useMemo(() => {
    if (!topicData) return 0;
    const core = topicData.points.filter((p) => !p.is_outlier && p.topic_cluster_id !== -1);
    return core.length ? core.reduce((s, p) => s + p.likes, 0) / core.length : 0;
  }, [topicData]);

  const outlierAvgLikes = useMemo(() => {
    if (!topicData) return 0;
    const out = topicData.points.filter((p) => p.is_outlier || p.topic_cluster_id === -1);
    return out.length ? out.reduce((s, p) => s + p.likes, 0) / out.length : 0;
  }, [topicData]);

  const maxPageRank = useMemo(
    () => Math.max(...(graphData?.nodes.map((n) => n.pagerank) || [0.01]), 0.01),
    [graphData]
  );
  const maxBetweenness = useMemo(
    () => Math.max(...(graphData?.nodes.map((n) => n.betweenness) || [0.01]), 0.01),
    [graphData]
  );

  if (loading) {
    return <LoadingState label="ANALYZING CLUSTER SEPARATION & NOISE..." />;
  }

  if (error || !topicData || !graphData) {
    return <OfflineState title="CLUSTER ANALYSIS OFFLINE" message={error} onRetry={loadData} />;
  }

  if (topicData.total_points === 0 && graphData.num_nodes === 0) {
    return (
      <EmptyState
        title="NO CLUSTER DIAGNOSTICS AVAILABLE"
        message="This dataset contains no analyzed posts or graph actors yet."
      />
    );
  }

  const noisePct = topicData.total_points
    ? ((topicData.outliers_count / topicData.total_points) * 100).toFixed(1)
    : "0.0";

  const topCentralNodes = [...graphData.nodes]
    .sort((a, b) => b.pagerank - a.pagerank)
    .slice(0, 6);

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-ion uppercase mb-2">
            05 // DIAGNOSTIC ANALYTICS
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <GitCompare className="w-6 h-6 text-ion" />
            <span>CLUSTER & CENTRALITY ANALYSIS</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            SIDE-BY-SIDE TOPIC CLUSTER COMPARISON, OUTLIER DIAGNOSTICS & PAGERANK VS BETWEENNESS CORRELATION
          </p>
        </div>

        <button
          onClick={loadData}
          className="self-start sm:self-auto px-4 py-2 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded shadow-sm"
        >
          <RefreshCw className="w-3.5 h-3.5 text-ion" />
          <span>RELOAD DIAGNOSTICS</span>
        </button>
      </AnimatedItem>

      {/* Section 1: Side-by-Side Cluster Comparison */}
      <AnimatedItem>
        <div className="glass-panel rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-hairline">
            <div>
              <h2 className="font-display text-sm tracking-[0.12em] uppercase text-content">
                CLUSTER COMPARISON MATRIX
              </h2>
              <p className="font-mono text-[11px] text-content-muted mt-1">
                Compare semantic density, engagement, author spread, and lexical overlap between two discovered clusters.
              </p>
            </div>
            <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-ion border border-ion/40 bg-ion/5 px-3 py-1 rounded">
              SHARED KEYWORDS: {keywordOverlap.length}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
              {
                label: "CLUSTER A",
                accent: "#4FA3E0",
                selectedId: clusterAId,
                onSelect: setClusterAId,
                cluster: clusterA,
                stats: statsA,
              },
              {
                label: "CLUSTER B",
                accent: "#D96C75",
                selectedId: clusterBId,
                onSelect: setClusterBId,
                cluster: clusterB,
                stats: statsB,
              },
            ].map((col) => (
              <TiltCard key={col.label} maxTilt={3} className="p-6 space-y-5 bg-raised/60">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor={`select-${col.label}`}
                    className="font-mono text-[10px] tracking-[0.26em] uppercase"
                    style={{ color: col.accent }}
                  >
                    {col.label}
                  </label>
                  <select
                    id={`select-${col.label}`}
                    value={col.selectedId ?? ""}
                    onChange={(e) => col.onSelect(Number(e.target.value))}
                    className="bg-surface border border-hairline rounded px-3 py-1.5 font-mono text-xs text-content max-w-xs focus:outline-none focus:border-ion"
                  >
                    {validClusters.map((c) => (
                      <option key={c.cluster_label_id} value={c.cluster_label_id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {col.cluster && (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 border border-hairline divide-x divide-hairline text-center bg-surface/80 rounded-lg overflow-hidden">
                      <div className="p-3">
                        <div className="font-mono text-[9px] text-content-muted">POSTS</div>
                        <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                          {col.cluster.post_count}
                        </div>
                      </div>
                      <div className="p-3">
                        <div className="font-mono text-[9px] text-content-muted">COHERENCE</div>
                        <div
                          className="font-mono text-sm font-bold mt-1 tabular-nums"
                          style={{ color: col.accent }}
                        >
                          {col.cluster.coherence_score}
                        </div>
                      </div>
                      <div className="p-3">
                        <div className="font-mono text-[9px] text-content-muted">AVG LIKES</div>
                        <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                          {col.stats.avgLikes}
                        </div>
                      </div>
                      <div className="p-3">
                        <div className="font-mono text-[9px] text-content-muted">AUTHORS</div>
                        <div className="font-mono text-sm font-bold text-content mt-1 tabular-nums">
                          {col.stats.uniqueAuthors}
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="font-mono text-[9px] tracking-[0.22em] text-content-muted uppercase mb-2">
                        DISTINGUISHING TERMS
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {col.cluster.top_keywords.map((kw, i) => {
                          const isShared = keywordOverlap.includes(kw);
                          return (
                            <span
                              key={i}
                              className={`px-2 py-0.5 text-[10px] font-mono border rounded ${
                                isShared
                                  ? "border-ion/60 text-content bg-ion/15"
                                  : "border-hairline text-content-muted bg-surface"
                              }`}
                            >
                              #{kw}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </TiltCard>
            ))}
          </div>
        </div>
      </AnimatedItem>

      {/* Section 2: Network Centrality Analysis */}
      <AnimatedItem className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 glass-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <div>
              <div className="font-mono text-[9px] tracking-[0.26em] text-ion uppercase">
                NETWORK CENTRALITY SCATTER
              </div>
              <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content mt-1">
                PAGERANK VS. BETWEENNESS BROKERAGE
              </h2>
            </div>
            {hoveredUser && (
              <span className="font-mono text-[10px] text-rose border border-rose/40 px-2 py-0.5 rounded bg-rose/5">
                {hoveredUser}
              </span>
            )}
          </div>

          <div className="bg-base/70 border border-hairline rounded-lg p-4">
            <svg
              viewBox="0 0 420 220"
              className="w-full h-56"
              role="img"
              aria-label="PageRank versus Betweenness Centrality scatter plot"
            >
              {[0.25, 0.5, 0.75].map((g) => (
                <g key={g}>
                  <line
                    x1="35"
                    y1={190 - g * 165}
                    x2="405"
                    y2={190 - g * 165}
                    stroke="rgba(190, 215, 255, 0.1)"
                    strokeDasharray="2 4"
                  />
                  <line
                    x1={35 + g * 365}
                    y1="20"
                    x2={35 + g * 365}
                    y2="190"
                    stroke="rgba(190, 215, 255, 0.1)"
                    strokeDasharray="2 4"
                  />
                </g>
              ))}
              <line x1="35" y1="190" x2="405" y2="190" stroke="rgba(190, 215, 255, 0.25)" />
              <line x1="35" y1="20" x2="35" y2="190" stroke="rgba(190, 215, 255, 0.25)" />
              <text x="220" y="212" fill="#8C9BB0" fontSize="8" textAnchor="middle" fontFamily="monospace">
                PAGERANK INFLUENCE →
              </text>
              <text
                x="14"
                y="105"
                fill="#8C9BB0"
                fontSize="8"
                textAnchor="middle"
                fontFamily="monospace"
                transform="rotate(-90 14 105)"
              >
                BETWEENNESS →
              </text>

              {graphData.nodes.map((n) => {
                const cx = 40 + (n.pagerank / maxPageRank) * 355;
                const cy = 185 - (n.betweenness / maxBetweenness) * 155;
                const r = 3 + n.degree * 12;
                return (
                  <circle
                    key={n.id}
                    cx={cx}
                    cy={cy}
                    r={Math.min(9, Math.max(3, r))}
                    fill={n.color}
                    fillOpacity={0.85}
                    stroke="#07090D"
                    strokeWidth={0.8}
                    className="cursor-pointer hover:stroke-content"
                    onMouseEnter={() =>
                      setHoveredUser(
                        `@${n.username} | PR: ${n.pagerank.toFixed(4)} | BW: ${n.betweenness.toFixed(3)}`
                      )
                    }
                    onMouseLeave={() => setHoveredUser(null)}
                  />
                );
              })}
            </svg>
          </div>
        </div>

        {/* Top Hub Ranking */}
        <div className="lg:col-span-5 glass-panel rounded-xl p-6 space-y-4">
          <div className="border-b border-hairline pb-3">
            <div className="font-mono text-[9px] tracking-[0.26em] text-rose uppercase">
              TOP INFLUENTIAL ACTORS
            </div>
            <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content mt-1">
              HIGH-DEGREE NETWORK HUBS
            </h2>
          </div>

          <div className="space-y-2.5">
            {topCentralNodes.map((u, idx) => (
              <div
                key={u.id}
                className="p-3 bg-raised/70 border border-hairline rounded-lg flex items-center justify-between font-mono text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] text-content-muted">0{idx + 1}</span>
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: u.color }} />
                  <span className="text-content font-semibold">@{u.username}</span>
                </div>
                <div className="text-[11px] tabular-nums flex items-center gap-3">
                  <span className="text-ion">PR {u.pagerank.toFixed(4)}</span>
                  <span className="text-content-muted">DEG {u.degree.toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </AnimatedItem>

      {/* Section 3: Noise & Outlier Analysis */}
      <AnimatedItem>
        <div className="glass-panel rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-hairline">
            <div>
              <div className="font-mono text-[9px] tracking-[0.26em] text-amber uppercase flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>NOISE & OUTLIER DIAGNOSTICS</span>
              </div>
              <h2 className="font-display text-sm tracking-[0.12em] uppercase text-content mt-1">
                UNCLUSTERED POSTS ({topicData.outliers_count} // {noisePct}%)
              </h2>
            </div>

            <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
              <span className="text-content-muted">
                CORE AVG LIKES: <strong className="text-ion">{coreAvgLikes.toFixed(1)}</strong>
              </span>
              <span className="text-content-muted">
                OUTLIER AVG LIKES:{" "}
                <strong className="text-rose">{outlierAvgLikes.toFixed(1)}</strong>
              </span>
            </div>
          </div>

          <div className="relative max-w-sm">
            <Search className="w-3.5 h-3.5 text-content-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Filter outlier posts"
              placeholder="FILTER OUTLIER POSTS..."
              value={outlierSearch}
              onChange={(e) => setOutlierSearch(e.target.value)}
              className="w-full bg-raised border border-hairline rounded pl-8 pr-3 py-1.5 font-mono text-[10px] tracking-wider text-content placeholder-content-muted/60 focus:outline-none focus:border-rose"
            />
          </div>

          {outlierPoints.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
              {outlierPoints.slice(0, 20).map((pt) => (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => setActivePostId(pt.post_id)}
                  className="text-left p-3.5 bg-raised/70 border border-hairline hover:border-ion/60 rounded-lg text-xs space-y-2 transition-colors"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-content-muted">
                    <span className="text-rose">@{pt.user_id} // LABEL -1</span>
                    <span>{pt.likes} LIKES</span>
                  </div>
                  <p className="text-content/90 leading-relaxed">"{pt.text}"</p>
                </button>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center font-mono text-xs tracking-widest uppercase text-content-muted">
              NO OUTLIER POSTS IN CURRENT PARTITION.
            </div>
          )}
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
