"use client";

import React, { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { Network, RefreshCw, AlertCircle, Share2, Users, Compass } from "lucide-react";
import { api } from "@/lib/api";
import { NetworkGraphData, NetworkNode } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";

const NetworkGraph3D = dynamic(
  () => import("@/components/3d/NetworkGraph3D").then((m) => m.NetworkGraph3D),
  {
    ssr: false,
    loading: () => (
      <div className="h-[640px] bg-surface flex flex-col items-center justify-center space-y-3 border border-hairline rounded-xl">
        <div className="w-8 h-8 border-2 border-ion border-t-transparent rounded-full animate-spin" />
        <span className="font-mono text-[10px] tracking-[0.28em] uppercase text-content-muted">
          CALIBRATING 3D FORCE-DIRECTED GRAPH...
        </span>
      </div>
    ),
  }
);

export default function NetworkPage() {
  const { selectedDatasetId } = useDataset();
  const [data, setData] = useState<NetworkGraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<NetworkNode | null>(null);

  const loadGraph = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getNetworkGraph(selectedDatasetId ?? undefined);
      setData(res);
    } catch (err: any) {
      setError(err.message || "Failed to load network graph data.");
    } finally {
      setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  if (loading) {
    return (
      <div className="h-full min-h-[400px] flex flex-col items-center justify-center space-y-4 py-24">
        <div className="w-8 h-8 border-2 border-ion border-t-transparent rounded-full animate-spin" />
        <p className="font-mono text-xs tracking-[0.25em] uppercase text-content-muted">
          SYNTHESIZING TOPOLOGICAL NETWORK MANIFOLD...
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 bg-surface border border-rose/30 text-center max-w-xl mx-auto my-12 rounded-xl shadow-glass">
        <AlertCircle className="w-7 h-7 text-rose mx-auto mb-3" />
        <h3 className="font-display text-sm tracking-[0.15em] uppercase text-content">
          NETWORK TOPOLOGY ERROR
        </h3>
        <p className="text-xs text-content-muted mt-2 mb-5">{error || "No network data received."}</p>
        <button
          onClick={loadGraph}
          className="px-5 py-2 border border-ion text-ion hover:bg-ion hover:text-base font-mono text-xs tracking-[0.2em] uppercase transition-colors rounded"
        >
          RETRY
        </button>
      </div>
    );
  }

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Page Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-ion uppercase mb-2">
            04 // TOPOLOGICAL RECONSTRUCTION
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <Network className="w-6 h-6 text-ion" />
            <span>3D SOCIAL NETWORK GRAPH</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            USERS SIZED BY PAGERANK // COLORED BY LOUVAIN COMMUNITIES // ANIMATED EDGE FLOW
          </p>
        </div>

        <button
          onClick={loadGraph}
          className="self-start sm:self-auto px-4 py-2 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded shadow-sm"
        >
          <RefreshCw className="w-3.5 h-3.5 text-ion" />
          <span>RELOAD GRAPH</span>
        </button>
      </AnimatedItem>

      {/* Signature 3D Network Canvas */}
      <AnimatedItem className="h-[640px]">
        <NetworkGraph3D
          nodes={data.nodes}
          edges={data.edges}
          communities={data.communities}
          onSelectNode={setSelectedNode}
        />
      </AnimatedItem>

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
            Computed via Louvain greedy modularity optimization on the weighted interaction adjacency matrix.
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
            Edges represent mutual follows, retweets, replies, and mentions weighted by interaction frequency.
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

      {selectedNode && (
        <AnimatedItem className="p-4 border border-ion/40 bg-surface/90 rounded-xl font-mono text-xs text-content flex flex-wrap items-center justify-between gap-4 shadow-glass">
          <span>
            FOCUSED NODE: <strong className="text-ion">@{selectedNode.username}</strong> ({selectedNode.community_name})
          </span>
          <span className="text-content-muted">
            PAGERANK: <strong className="text-content">{selectedNode.pagerank.toFixed(4)}</strong> // TOPIC:{" "}
            <strong className="text-teal">{selectedNode.primary_topic || "General"}</strong>
          </span>
        </AnimatedItem>
      )}
    </PageTransition>
  );
}
