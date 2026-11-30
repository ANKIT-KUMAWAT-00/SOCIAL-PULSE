"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { GitCompare, AlertTriangle, Activity, Search, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";
import { TopicVisualizationData, NetworkGraphData } from "@/types";
import { useDataset } from "@/context/DatasetContext";

export default function ClusterAnalysisPage() {
  const { selectedDatasetId } = useDataset();
  const [topicData, setTopicData] = useState<TopicVisualizationData | null>(null);
  const [graphData, setGraphData] = useState<NetworkGraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [clusterAId, setClusterAId] = useState<number | null>(null);
  const [clusterBId, setClusterBId] = useState<number | null>(null);
  const [outlierSearch, setOutlierSearch] = useState("");
  const [hoveredUser, setHoveredUser] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [tRes, gRes] = await Promise.all([
        api.getTopicVisualization(selectedDatasetId ?? undefined),
        api.getNetworkGraph(selectedDatasetId ?? undefined),
      ]);
      setTopicData(tRes);
      setGraphData(gRes);

      const validClusters = tRes.clusters.filter((c) => c.cluster_label_id !== -1);
      if (validClusters.length >= 2) {
        setClusterAId(validClusters[0].cluster_label_id);
        setClusterBId(validClusters[1].cluster_label_id);
      } else if (validClusters.length === 1) {
        setClusterAId(validClusters[0].cluster_label_id);
        setClusterBId(validClusters[0].cluster_label_id);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load cluster analysis data.");
    } finally {
      setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
    return (
      <div className="h-full flex flex-col items-center justify-center space-y-4 py-24">
        <div className="w-8 h-8 border-2 border-[#56B4F9] border-t-transparent rounded-full animate-spin" />
        <p className="font-mono text-xs tracking-[0.25em] uppercase text-zinc-500">
          ANALYZING CLUSTER SEPARATION & NOISE...
        </p>
      </div>
    );
  }

  if (error || !topicData || !graphData) {
    return (
      <div className="p-8 bg-[#050608] border border-[#FF2E93]/40 text-center max-w-xl mx-auto my-12">
        <AlertCircle className="w-7 h-7 text-[#FF2E93] mx-auto mb-3" />
        <h3 className="font-display text-sm tracking-[0.15em] uppercase text-white">
          CLUSTER ANALYSIS ERROR
        </h3>
        <p className="text-xs text-zinc-400 mt-2 mb-5">{error || "No data available."}</p>
        <button
          onClick={loadData}
          className="px-5 py-2 border border-[#56B4F9] text-[#56B4F9] hover:bg-[#56B4F9] hover:text-black font-mono text-xs tracking-[0.2em] uppercase transition-colors"
        >
          RETRY
        </button>
      </div>
    );
  }

  const noisePct = topicData.total_points
    ? ((topicData.outliers_count / topicData.total_points) * 100).toFixed(1)
    : "0.0";

  const topCentralNodes = [...graphData.nodes]
    .sort((a, b) => b.pagerank - a.pagerank)
    .slice(0, 6);

  return (
    <div className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="pb-6 border-b border-white/15">
        <div className="font-mono text-[10px] tracking-[0.34em] text-[#56B4F9] uppercase mb-2">
          05 // DIAGNOSTIC ANALYTICS
        </div>
        <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-white flex items-center gap-3">
          <GitCompare className="w-6 h-6 text-[#56B4F9]" />
          <span>CLUSTER & CENTRALITY ANALYSIS</span>
        </h1>
        <p className="text-xs text-zinc-400 mt-1.5 font-mono">
          SIDE-BY-SIDE TOPIC CLUSTER COMPARISON, OUTLIER DIAGNOSTICS & PAGERANK VS BETWEENNESS CORRELATION
        </p>
      </div>

      {/* Section 1: Side-by-Side Cluster Comparison */}
      <div className="border border-white/15 bg-[#050608] p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-sm tracking-[0.12em] uppercase text-white">
              CLUSTER COMPARISON MATRIX
            </h2>
            <p className="font-mono text-[11px] text-zinc-500 mt-1">
              Compare semantic density, engagement, author spread, and lexical overlap between two discovered clusters.
            </p>
          </div>
          <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-[#56B4F9] border border-[#56B4F9]/40 px-3 py-1">
            SHARED KEYWORDS: {keywordOverlap.length}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 border border-white/15 divide-y md:divide-y-0 md:divide-x divide-white/15 bg-black">
          {[
            {
              label: "CLUSTER A",
              accent: "#56B4F9",
              selectedId: clusterAId,
              onSelect: setClusterAId,
              cluster: clusterA,
              stats: statsA,
            },
            {
              label: "CLUSTER B",
              accent: "#FF2E93",
              selectedId: clusterBId,
              onSelect: setClusterBId,
              cluster: clusterB,
              stats: statsB,
            },
          ].map((col) => (
            <div key={col.label} className="p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <span
                  className="font-mono text-[10px] tracking-[0.26em] uppercase"
                  style={{ color: col.accent }}
                >
                  {col.label}
                </span>
                <select
                  value={col.selectedId ?? ""}
                  onChange={(e) => col.onSelect(Number(e.target.value))}
                  className="bg-[#050608] border border-white/15 px-3 py-1.5 font-mono text-xs text-white max-w-xs focus:outline-none focus:border-[#56B4F9]"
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
                  <div className="grid grid-cols-2 sm:grid-cols-4 border border-white/10 divide-x divide-white/10 text-center bg-[#050608]">
                    <div className="p-3">
                      <div className="font-mono text-[9px] text-zinc-500">POSTS</div>
                      <div className="font-mono text-sm font-bold text-white mt-1 tabular-nums">
                        {col.cluster.post_count}
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="font-mono text-[9px] text-zinc-500">COHERENCE</div>
                      <div
                        className="font-mono text-sm font-bold mt-1 tabular-nums"
                        style={{ color: col.accent }}
                      >
                        {col.cluster.coherence_score}
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="font-mono text-[9px] text-zinc-500">AVG LIKES</div>
                      <div className="font-mono text-sm font-bold text-white mt-1 tabular-nums">
                        {col.stats.avgLikes}
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="font-mono text-[9px] text-zinc-500">AUTHORS</div>
                      <div className="font-mono text-sm font-bold text-white mt-1 tabular-nums">
                        {col.stats.uniqueAuthors}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="font-mono text-[9px] tracking-[0.22em] text-zinc-500 uppercase mb-2">
                      DISTINGUISHING TERMS
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {col.cluster.top_keywords.map((kw, i) => {
                        const isShared = keywordOverlap.includes(kw);
                        return (
                          <span
                            key={i}
                            className={`px-2 py-0.5 text-[10px] font-mono border ${
                              isShared
                                ? "border-white text-white bg-white/10"
                                : "border-white/10 text-zinc-400 bg-[#050608]"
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
            </div>
          ))}
        </div>
      </div>

      {/* Section 2: Network Centrality Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border border-white/15 bg-[#050608] divide-y lg:divide-y-0 lg:divide-x divide-white/15">
        <div className="lg:col-span-7 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <div className="font-mono text-[9px] tracking-[0.26em] text-[#56B4F9] uppercase">
                NETWORK CENTRALITY SCATTER
              </div>
              <h3 className="font-display text-xs tracking-[0.14em] uppercase text-white mt-1">
                PAGERANK VS. BETWEENNESS BROKERAGE
              </h3>
            </div>
            {hoveredUser && (
              <span className="font-mono text-[10px] text-[#FF2E93] border border-[#FF2E93]/40 px-2 py-0.5">
                {hoveredUser}
              </span>
            )}
          </div>

          <div className="bg-black border border-white/10 p-4">
            <svg viewBox="0 0 420 220" className="w-full h-56">
              {/* Grid lines */}
              {[0.25, 0.5, 0.75].map((g) => (
                <g key={g}>
                  <line
                    x1="35"
                    y1={190 - g * 165}
                    x2="405"
                    y2={190 - g * 165}
                    stroke="rgba(255,255,255,0.08)"
                    strokeDasharray="2 4"
                  />
                  <line
                    x1={35 + g * 365}
                    y1="20"
                    x2={35 + g * 365}
                    y2="190"
                    stroke="rgba(255,255,255,0.08)"
                    strokeDasharray="2 4"
                  />
                </g>
              ))}
              {/* Axes */}
              <line x1="35" y1="190" x2="405" y2="190" stroke="rgba(255,255,255,0.25)" />
              <line x1="35" y1="20" x2="35" y2="190" stroke="rgba(255,255,255,0.25)" />
              <text x="220" y="212" fill="#71717a" fontSize="8" textAnchor="middle" fontFamily="monospace">
                PAGERANK INFLUENCE →
              </text>
              <text
                x="14"
                y="105"
                fill="#71717a"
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
                    fillOpacity={0.82}
                    stroke="#000000"
                    strokeWidth={0.8}
                    className="cursor-pointer hover:stroke-white"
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
        <div className="lg:col-span-5 p-6 space-y-4">
          <div className="border-b border-white/10 pb-3">
            <div className="font-mono text-[9px] tracking-[0.26em] text-[#FF2E93] uppercase">
              TOP INFLUENTIAL ACTORS
            </div>
            <h3 className="font-display text-xs tracking-[0.14em] uppercase text-white mt-1">
              HIGH-DEGREE NETWORK HUBS
            </h3>
          </div>

          <div className="space-y-2.5">
            {topCentralNodes.map((u, idx) => (
              <div
                key={u.id}
                className="p-3 bg-black border border-white/10 flex items-center justify-between font-mono text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] text-zinc-500">0{idx + 1}</span>
                  <span className="w-2 h-2" style={{ backgroundColor: u.color }} />
                  <span className="text-white font-semibold">@{u.username}</span>
                </div>
                <div className="text-[11px] tabular-nums flex items-center gap-3">
                  <span className="text-[#56B4F9]">PR {u.pagerank.toFixed(4)}</span>
                  <span className="text-zinc-500">DEG {u.degree.toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 3: Noise & Outlier Analysis */}
      <div className="border border-white/15 bg-[#050608] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <div className="font-mono text-[9px] tracking-[0.26em] text-[#FF2E93] uppercase flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>NOISE & OUTLIER DIAGNOSTICS</span>
            </div>
            <h3 className="font-display text-sm tracking-[0.12em] uppercase text-white mt-1">
              UNCLUSTERED POSTS ({topicData.outliers_count} // {noisePct}%)
            </h3>
          </div>

          <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
            <span className="text-zinc-400">
              CORE AVG LIKES: <strong className="text-[#56B4F9]">{coreAvgLikes.toFixed(1)}</strong>
            </span>
            <span className="text-zinc-400">
              OUTLIER AVG LIKES:{" "}
              <strong className="text-[#FF2E93]">{outlierAvgLikes.toFixed(1)}</strong>
            </span>
          </div>
        </div>

        <div className="relative max-w-sm">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="FILTER OUTLIER POSTS..."
            value={outlierSearch}
            onChange={(e) => setOutlierSearch(e.target.value)}
            className="w-full bg-black border border-white/15 pl-8 pr-3 py-1.5 font-mono text-[10px] tracking-wider text-white placeholder-zinc-600 focus:outline-none focus:border-[#FF2E93]"
          />
        </div>

        {outlierPoints.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
            {outlierPoints.slice(0, 20).map((pt) => (
              <div
                key={pt.id}
                className="p-3.5 bg-black border border-white/10 text-xs space-y-2"
              >
                <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500">
                  <span className="text-[#FF2E93]">@{pt.user_id} // LABEL -1</span>
                  <span>{pt.likes} LIKES</span>
                </div>
                <p className="text-zinc-300 leading-relaxed">"{pt.text}"</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-8 text-center font-mono text-xs tracking-widest uppercase text-zinc-500">
            NO OUTLIER POSTS IN CURRENT PARTITION (e.g. K-MEANS ASSIGNS ALL POINTS TO CLUSTERS).
          </div>
        )}
      </div>
    </div>
  );
}
