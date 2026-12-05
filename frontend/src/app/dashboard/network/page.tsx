"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  Network,
  RefreshCw,
  Share2,
  Users,
  Compass,
  ArrowDown,
  Crosshair,
  Award,
  Activity,
  Box,
} from "lucide-react";
import { api } from "@/lib/api";
import { NetworkGraphData, NetworkNode, CommunityRaysData } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";
import { RayPipelineExplorer } from "@/components/charts/RayPipelineExplorer";
import { PostDetailModal } from "@/components/ui/PostDetailModal";

const NetworkGraph3D = dynamic(
  () => import("@/components/3d/NetworkGraph3D").then((m) => m.NetworkGraph3D),
  {
    ssr: false,
    loading: () => (
      <div className="h-[calc(100vh-9.5rem)] min-h-[580px] bg-surface flex flex-col items-center justify-center space-y-3 border border-hairline rounded-xl">
        <div className="w-8 h-8 border-2 border-ion border-t-transparent rounded-full animate-spin" />
        <span className="font-mono text-[10px] tracking-[0.28em] uppercase text-content-muted">
          CALIBRATING 3D CONSTELLATION NETWORK...
        </span>
      </div>
    ),
  }
);

function NetworkPageInner() {
  const searchParams = useSearchParams();
  const initialCommParam = searchParams.get("community");
  const { selectedDatasetId, liveVersion } = useDataset();
  const [data, setData] = useState<NetworkGraphData | null>(null);
  const [raysData, setRaysData] = useState<CommunityRaysData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<NetworkNode | null>(null);
  const [selectedCommunity, setSelectedCommunity] = useState<number | null>(
    initialCommParam !== null ? Number(initialCommParam) : null
  );
  const [viewMode, setViewMode] = useState<"3d" | "pipeline">("3d");
  const [activePostId, setActivePostId] = useState<string | null>(null);

  const silentRef = useRef(false);
  const graphTopRef = useRef<HTMLDivElement>(null);
  const infoSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialCommParam !== null && !Number.isNaN(Number(initialCommParam))) {
      setSelectedCommunity(Number(initialCommParam));
      setViewMode("3d");
    }
  }, [initialCommParam]);

  const loadGraph = useCallback(async () => {
    const silent = silentRef.current;
    silentRef.current = false;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const [res, raysRes] = await Promise.all([
        api.getNetworkGraph(selectedDatasetId ?? undefined),
        api.getCommunityRays(selectedDatasetId ?? undefined).catch(() => null),
      ]);
      setData(res);
      setRaysData(raysRes);
    } catch (err: any) {
      setError(err.message || "Failed to load network graph data.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  useEffect(() => {
    if (liveVersion > 0) {
      silentRef.current = true;
      loadGraph();
    }
  }, [liveVersion, loadGraph]);

  const topInfluencers = useMemo(() => {
    if (!data) return [];
    return [...data.nodes]
      .sort((a, b) => (b.pagerank || 0) - (a.pagerank || 0))
      .slice(0, 12);
  }, [data]);

  const handleFocusCommunity = (communityId: number | null) => {
    setSelectedCommunity(communityId);
    setViewMode("3d");
    graphTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (loading) {
    return <LoadingState label="SYNTHESIZING TOPOLOGICAL NETWORK MANIFOLD..." />;
  }

  if (error || !data) {
    return <OfflineState title="NETWORK TOPOLOGY OFFLINE" message={error} onRetry={loadGraph} />;
  }

  if (data.num_nodes === 0) {
    return (
      <EmptyState
        title="EMPTY NETWORK GRAPH"
        message="Select or ingest a dataset containing user relationships to render the 3D topology."
      />
    );
  }

  return (
    <PageTransition className="space-y-8 w-full">
      {/* Compact Top Bar + Mode Switch */}
      <div ref={graphTopRef} className="space-y-3 scroll-mt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-lg sm:text-xl tracking-[0.06em] uppercase text-content flex items-center gap-2.5">
              <Network className="w-5 h-5 text-ion" />
              <span>3D SOCIAL NETWORK GRAPH</span>
            </h1>
            <span className="hidden xl:inline-block font-mono text-[10px] tracking-[0.2em] text-content-muted uppercase">
              {data.num_nodes} NODES · {data.num_edges} EDGES · {data.communities.length} COMMUNITIES
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 3D Constellation vs Ray Telemetry Pipeline Toggle */}
            <div className="flex items-center p-1 bg-surface border border-hairline rounded-lg font-mono text-[10px]">
              <button
                type="button"
                onClick={() => setViewMode("3d")}
                className={`px-3 py-1 rounded uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "3d"
                    ? "bg-ion text-base font-bold"
                    : "text-content-muted hover:text-content"
                }`}
              >
                <Box className="w-3 h-3" />
                <span>3D GRAPH</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("pipeline")}
                className={`px-3 py-1 rounded uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "pipeline"
                    ? "bg-teal text-base font-bold"
                    : "text-content-muted hover:text-content"
                }`}
              >
                <Activity className="w-3 h-3" />
                <span>RAY PIPELINE</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => infoSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="px-3 py-1.5 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.18em] uppercase text-content-muted hover:text-content flex items-center gap-1.5 transition-colors rounded-lg cursor-pointer"
            >
              <span>DETAILS</span>
              <ArrowDown className="w-3 h-3 text-teal" />
            </button>

            <button
              type="button"
              onClick={loadGraph}
              className="px-3.5 py-1.5 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.18em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded-lg shadow-sm cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-ion" />
              <span>RELOAD</span>
            </button>
          </div>
        </div>

        {/* Full-Viewport 3D Constellation OR Interactive Ray Pipeline */}
        {viewMode === "3d" ? (
          <div className="w-full h-[calc(100vh-8.25rem)] min-h-[640px]">
            <NetworkGraph3D
              nodes={data.nodes}
              edges={data.edges}
              communities={data.communities}
              selectedCommunity={selectedCommunity}
              onSelectCommunity={setSelectedCommunity}
              onSelectNode={setSelectedNode}
            />
          </div>
        ) : (
          <RayPipelineExplorer
            rays={raysData?.rays || []}
            totalPosts={raysData?.total_posts || 0}
            totalUsers={data.num_nodes}
            totalCommunities={data.communities.length}
            risingCount={raysData?.rising_count || 0}
            coolingCount={raysData?.cooling_count || 0}
            datasetId={selectedDatasetId}
            onSelectPost={(pid) => setActivePostId(pid)}
            title="ALL-COMMUNITY RAY TELEMETRY PIPELINE"
          />
        )}
      </div>

      {/* Below-the-Fold Scrollable Intelligence & Community Details */}
      <div ref={infoSectionRef} className="space-y-8 pt-2 scroll-mt-4">
        {selectedNode && (
          <AnimatedItem className="p-4 border border-ion/40 bg-surface/90 rounded-xl font-mono text-xs text-content flex flex-wrap items-center justify-between gap-4 shadow-glass">
            <span>
              FOCUSED ACTOR: <strong className="text-ion">@{selectedNode.username}</strong> ({selectedNode.community_name})
            </span>
            <span className="text-content-muted">
              PAGERANK: <strong className="text-content">{selectedNode.pagerank.toFixed(4)}</strong> · TOPIC:{" "}
              <strong className="text-teal">{selectedNode.primary_topic || "General"}</strong>
            </span>
          </AnimatedItem>
        )}

        {/* Graph Metrics Strip */}
        <AnimatedItem className="grid grid-cols-1 md:grid-cols-3 border border-hairline divide-y md:divide-y-0 md:divide-x divide-hairline bg-surface/90 rounded-xl overflow-hidden shadow-glass">
          <div className="p-6 space-y-2">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.24em] uppercase text-ion">
              <Users className="w-4 h-4" />
              <span>COMMUNITY PARTITIONS</span>
            </div>
            <div className="text-2xl font-bold font-mono text-content tabular-nums">
              {data.communities.length} COMMUNITIES
            </div>
            <p className="text-xs text-content-muted leading-relaxed">
              Computed via Louvain greedy modularity optimization and labeled automatically from each cluster&apos;s anchor discussions.
            </p>
          </div>

          <div className="p-6 space-y-2">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.24em] uppercase text-rose">
              <Share2 className="w-4 h-4" />
              <span>INTERACTIONS & DENSITY</span>
            </div>
            <div className="text-2xl font-bold font-mono text-content tabular-nums">
              {data.edges.length} EDGES (D = {data.density})
            </div>
            <p className="text-xs text-content-muted leading-relaxed">
              Glowing pipelines represent reply &amp; mention links weighted by interaction frequency across discussion threads.
            </p>
          </div>

          <div className="p-6 space-y-2">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.24em] uppercase text-teal">
              <Compass className="w-4 h-4 text-teal" />
              <span>GRAPH MODULARITY</span>
            </div>
            <div className="text-2xl font-bold font-mono text-teal tabular-nums">
              Q = {data.modularity}
            </div>
            <p className="text-xs text-content-muted leading-relaxed">
              Values above 0.3 indicate strong non-random community separation and dense intra-community cohesion.
            </p>
          </div>
        </AnimatedItem>

        {/* Detected Communities Directory (Real Names) */}
        <AnimatedItem className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm tracking-[0.14em] uppercase text-content flex items-center gap-2">
              <Users className="w-4 h-4 text-ion" />
              <span>DETECTED COMMUNITIES ({data.communities.length})</span>
            </h2>
            {selectedCommunity !== null && (
              <button
                type="button"
                onClick={() => handleFocusCommunity(null)}
                className="font-mono text-[10px] uppercase tracking-wider text-ion hover:underline cursor-pointer"
              >
                SHOW ALL IN 3D
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.communities.slice(0, 18).map((c) => {
              const isFocused = selectedCommunity === c.community_label_id;
              return (
                <div
                  key={c.community_label_id}
                  className={`p-5 bg-surface/90 border rounded-xl space-y-3 transition-colors ${
                    isFocused ? "border-ion ring-1 ring-ion/40" : "border-hairline hover:border-ion/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: c.color }}
                      />
                      <h3 className="font-mono text-sm font-bold text-content truncate">
                        {c.name}
                      </h3>
                    </div>
                    <span className="font-mono text-[10px] px-2 py-0.5 bg-raised border border-hairline rounded text-ion shrink-0">
                      {c.member_count} nodes
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 font-mono text-[10px] text-content-muted bg-raised/60 border border-hairline rounded-lg p-2.5">
                    <div>
                      DENSITY: <strong className="text-content">{c.internal_density}</strong>
                    </div>
                    <div className="text-right">
                      MODULARITY: <strong className="text-teal">{c.modularity_contribution}</strong>
                    </div>
                  </div>

                  {c.top_discussed_topics && c.top_discussed_topics.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-mono text-[9px] uppercase tracking-wider text-content-muted">
                        TOP DISCUSSED TOPICS
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {c.top_discussed_topics.slice(0, 2).map((t, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 text-[10px] font-mono bg-raised text-content-muted border border-hairline rounded truncate max-w-full"
                          >
                            {t.name} ({Math.round(t.affinity * 100)}%)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleFocusCommunity(c.community_label_id)}
                    className="w-full py-1.5 border border-ion/40 hover:bg-ion hover:text-base text-ion font-mono text-[10px] tracking-[0.18em] uppercase rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Crosshair className="w-3 h-3" />
                    <span>FOCUS CONSTELLATION IN 3D ↑</span>
                  </button>
                </div>
              );
            })}
          </div>
        </AnimatedItem>

        {/* Top Network Influencers & Bridge Actors */}
        {topInfluencers.length > 0 && (
          <AnimatedItem className="bg-surface/90 border border-hairline rounded-xl overflow-hidden shadow-glass">
            <div className="px-6 py-4 border-b border-hairline flex items-center justify-between">
              <h2 className="font-display text-sm tracking-[0.14em] uppercase text-content flex items-center gap-2">
                <Award className="w-4 h-4 text-amber" />
                <span>TOP NETWORK INFLUENCERS & BRIDGE ACTORS</span>
              </h2>
              <span className="font-mono text-[10px] text-content-muted uppercase">
                SORTED BY PAGERANK CENTRALITY
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead className="bg-raised/70 border-b border-hairline text-[10px] text-content-muted uppercase">
                  <tr>
                    <th className="px-5 py-3">ACTOR</th>
                    <th className="px-5 py-3">COMMUNITY</th>
                    <th className="px-5 py-3">PRIMARY TOPIC</th>
                    <th className="px-5 py-3 text-right">PAGERANK</th>
                    <th className="px-5 py-3 text-right">BETWEENNESS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {topInfluencers.map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => {
                        setSelectedNode(u);
                        handleFocusCommunity(u.community_id);
                      }}
                      className="hover:bg-raised/50 transition-colors cursor-pointer"
                    >
                      <td className="px-5 py-3 font-semibold text-ion">@{u.username}</td>
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center gap-1.5 text-content">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: u.color }}
                          />
                          <span className="truncate max-w-[220px]">{u.community_name}</span>
                        </span>
                      </td>
                      <td className="px-5 py-3 text-content-muted truncate max-w-[240px]">
                        {u.primary_topic || "General"}
                      </td>
                      <td className="px-5 py-3 text-right text-teal tabular-nums">
                        {u.pagerank.toFixed(4)}
                      </td>
                      <td className="px-5 py-3 text-right text-content tabular-nums">
                        {u.betweenness.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AnimatedItem>
        )}
      </div>

      <PostDetailModal
        postId={activePostId}
        datasetId={selectedDatasetId}
        onClose={() => setActivePostId(null)}
        onSelectPost={(pid) => setActivePostId(pid)}
      />
    </PageTransition>
  );
}

export default function NetworkPage() {
  return (
    <Suspense fallback={<LoadingState label="SYNTHESIZING TOPOLOGICAL NETWORK MANIFOLD..." />}>
      <NetworkPageInner />
    </Suspense>
  );
}
