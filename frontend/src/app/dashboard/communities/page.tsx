"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Users, Network, Search, ArrowUpRight, AlertCircle, Tag } from "lucide-react";
import { api } from "@/lib/api";
import { NetworkGraphData, Community, NetworkNode } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";

export default function CommunityExplorerPage() {
  const { selectedDatasetId } = useDataset();
  const [data, setData] = useState<NetworkGraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [selectedUser, setSelectedUser] = useState<NetworkNode | null>(null);
  const [userSearch, setUserSearch] = useState("");

  const loadGraphData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getNetworkGraph(selectedDatasetId ?? undefined);
      setData(res);
      if (res.communities.length > 0) {
        setSelectedCommunity(res.communities[0]);
      } else {
        setSelectedCommunity(null);
      }
      if (res.nodes.length > 0) {
        setSelectedUser(res.nodes[0]);
      } else {
        setSelectedUser(null);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load community network data.");
    } finally {
      setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadGraphData();
  }, [loadGraphData]);

  const communityMembers =
    data?.nodes.filter((n) =>
      selectedCommunity ? n.community_id === selectedCommunity.community_label_id : true
    ) || [];

  const filteredMembers = communityMembers.filter(
    (u) =>
      u.username.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.id.toLowerCase().includes(userSearch.toLowerCase())
  );

  if (loading) {
    return (
      <div className="h-full min-h-[400px] flex flex-col items-center justify-center space-y-4 py-24">
        <div className="w-8 h-8 border-2 border-rose border-t-transparent rounded-full animate-spin" />
        <p className="font-mono text-xs tracking-[0.25em] uppercase text-content-muted">
          COMPUTING LOUVAIN MODULARITY & CENTRALITIES...
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 bg-surface border border-rose/30 text-center max-w-xl mx-auto my-12 rounded-xl shadow-glass">
        <AlertCircle className="w-7 h-7 text-rose mx-auto mb-3" />
        <h3 className="font-display text-sm tracking-[0.15em] uppercase text-content">
          COMMUNITY ENGINE ERROR
        </h3>
        <p className="text-xs text-content-muted mt-2 mb-5">{error || "No data received."}</p>
        <button
          onClick={loadGraphData}
          className="px-5 py-2 border border-ion text-ion hover:bg-ion hover:text-base font-mono text-xs tracking-[0.2em] uppercase transition-colors rounded"
        >
          RETRY
        </button>
      </div>
    );
  }

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-rose uppercase mb-2">
            03 // PIPELINE B — COMMUNITY DETECTION
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <Users className="w-6 h-6 text-rose" />
            <span>COMMUNITY EXPLORER</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            LOUVAIN MODULARITY OPTIMIZATION, INTERNAL DENSITY & ACTOR CENTRALITY METRICS
          </p>
        </div>

        <Link
          href="/dashboard/network"
          className="self-start sm:self-auto px-5 py-2.5 border border-ion text-ion hover:bg-ion hover:text-base font-mono font-bold text-[10px] tracking-[0.22em] uppercase flex items-center gap-2 transition-colors rounded shadow-sm"
        >
          <Network className="w-3.5 h-3.5" />
          <span>OPEN 3D GRAPH</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </AnimatedItem>

      {/* Network Metrics Strip */}
      <AnimatedItem className="grid grid-cols-2 sm:grid-cols-4 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline bg-surface/90 rounded-xl overflow-hidden shadow-glass">
        <div className="p-5">
          <div className="font-mono text-[9px] tracking-[0.28em] uppercase text-content-muted">
            TOTAL USERS
          </div>
          <div className="text-2xl font-bold font-mono text-content mt-1 tabular-nums">
            {data.num_nodes}
          </div>
        </div>
        <div className="p-5">
          <div className="font-mono text-[9px] tracking-[0.28em] uppercase text-content-muted">
            EDGES / INTERACTIONS
          </div>
          <div className="text-2xl font-bold font-mono text-ion mt-1 tabular-nums">
            {data.num_edges}
          </div>
        </div>
        <div className="p-5">
          <div className="font-mono text-[9px] tracking-[0.28em] uppercase text-content-muted">
            MODULARITY (Q)
          </div>
          <div className="text-2xl font-bold font-mono text-rose mt-1 tabular-nums">
            {data.modularity}
          </div>
        </div>
        <div className="p-5">
          <div className="font-mono text-[9px] tracking-[0.28em] uppercase text-content-muted">
            GRAPH DENSITY
          </div>
          <div className="text-2xl font-bold font-mono text-teal mt-1 tabular-nums">
            {data.density}
          </div>
        </div>
      </AnimatedItem>

      {/* Community Selector Tabs */}
      <AnimatedItem className="flex flex-wrap gap-2 p-2 border border-hairline bg-surface/90 rounded-xl shadow-glass">
        {data.communities.map((c) => {
          const isSelected = selectedCommunity?.community_label_id === c.community_label_id;
          return (
            <button
              key={c.community_label_id}
              onClick={() => setSelectedCommunity(c)}
              className={`px-3.5 py-2 font-mono text-[10px] tracking-[0.14em] uppercase flex items-center gap-2 transition-colors border rounded-lg ${
                isSelected
                  ? "bg-raised text-content border-ion shadow-sm"
                  : "border-transparent text-content-muted hover:text-content hover:bg-raised/40"
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
              <span>{c.name}</span>
            </button>
          );
        })}
      </AnimatedItem>

      {/* Top Discussed Topics of Active Community */}
      {selectedCommunity && selectedCommunity.top_discussed_topics && selectedCommunity.top_discussed_topics.length > 0 && (
        <AnimatedItem className="p-4 bg-surface/90 border border-hairline rounded-xl flex flex-wrap items-center gap-3 shadow-glass">
          <span className="font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-teal" />
            TOP TOPICS DISCUSSED BY THIS COMMUNITY:
          </span>
          <div className="flex flex-wrap gap-2">
            {selectedCommunity.top_discussed_topics.map((t: any, idx: number) => (
              <span
                key={idx}
                className="px-2.5 py-1 bg-raised border border-hairline rounded font-mono text-xs text-content flex items-center gap-1.5"
              >
                <span className="text-ion font-medium">{t.name}</span>
                <span className="text-content-muted text-[10px]">({Math.round((t.affinity || 0) * 100)}% affinity)</span>
              </span>
            ))}
          </div>
        </AnimatedItem>
      )}

      {/* Member Directory + Actor Detail Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border border-hairline bg-surface/90 rounded-xl overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-hairline items-start shadow-glass">
        <AnimatedItem className="lg:col-span-8 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-hairline">
            <div>
              <h3 className="font-mono font-bold text-content text-sm uppercase tracking-wider">
                {selectedCommunity?.name || "COMMUNITY MEMBERS"}
              </h3>
              <p className="font-mono text-[11px] text-content-muted mt-1">
                INTERNAL DENSITY:{" "}
                <strong className="text-ion">{selectedCommunity?.internal_density}</strong> //
                MEMBERS:{" "}
                <strong className="text-content">{communityMembers.length}</strong>
              </p>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="SEARCH MEMBERS..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="bg-raised border border-hairline rounded pl-8 pr-3 py-1 font-mono text-[10px] text-content placeholder-content-muted/60 focus:outline-none focus:border-ion w-48"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[460px]">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-raised text-content-muted border-b border-hairline uppercase text-[10px] tracking-[0.16em] sticky top-0">
                <tr>
                  <th className="py-2.5 px-3">Actor Handle</th>
                  <th className="py-2.5 px-3">Followers</th>
                  <th className="py-2.5 px-3">PageRank</th>
                  <th className="py-2.5 px-3">Degree</th>
                  <th className="py-2.5 px-3">Betweenness</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-content-muted tabular-nums">
                {filteredMembers.map((u) => {
                  const isSelected = selectedUser?.id === u.id;
                  return (
                    <tr
                      key={u.id}
                      onClick={() => setSelectedUser(u)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-raised/80 text-content" : "hover:bg-raised/30"
                      }`}
                    >
                      <td className="py-3 px-3 flex items-center gap-2 font-semibold text-content">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: u.color }} />
                        @{u.username}
                      </td>
                      <td className="py-3 px-3">{u.followers.toLocaleString()}</td>
                      <td className="py-3 px-3 text-ion font-semibold">
                        {u.pagerank.toFixed(4)}
                      </td>
                      <td className="py-3 px-3 text-rose">{u.degree.toFixed(3)}</td>
                      <td className="py-3 px-3">{u.betweenness.toFixed(3)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </AnimatedItem>

        {/* User Telemetry Panel */}
        <AnimatedItem className="lg:col-span-4 p-6 space-y-6 sticky top-0">
          {selectedUser ? (
            <>
              <div className="flex items-center gap-3.5 pb-4 border-b border-hairline">
                <div
                  className="w-11 h-11 rounded-lg flex items-center justify-center font-display font-bold text-base text-content border"
                  style={{
                    borderColor: selectedUser.color,
                    backgroundColor: `${selectedUser.color}18`,
                  }}
                >
                  {selectedUser.username.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h4 className="font-mono font-bold text-content text-sm">
                    @{selectedUser.username}
                  </h4>
                  <div className="font-mono text-[10px] tracking-[0.18em] uppercase text-ion mt-0.5">
                    {selectedUser.community_name}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h5 className="font-mono text-[9px] tracking-[0.28em] uppercase text-content-muted">
                  CENTRALITY RANKINGS
                </h5>
                <div className="space-y-2.5 text-xs font-mono tabular-nums">
                  <div className="flex justify-between items-center py-1 border-b border-hairline">
                    <span className="text-content-muted">PageRank Influence</span>
                    <span className="text-ion font-bold">
                      {selectedUser.pagerank.toFixed(4)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-hairline">
                    <span className="text-content-muted">Degree Centrality</span>
                    <span className="text-rose font-bold">
                      {selectedUser.degree.toFixed(4)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-hairline">
                    <span className="text-content-muted">Betweenness Centrality</span>
                    <span className="text-content font-bold">
                      {selectedUser.betweenness.toFixed(4)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-hairline">
                    <span className="text-content-muted">Primary Topic</span>
                    <span className="text-teal font-bold">
                      {selectedUser.primary_topic || "General"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 border border-hairline divide-x divide-hairline bg-raised/70 rounded-lg text-center">
                <div className="p-3">
                  <div className="font-mono text-[9px] tracking-[0.2em] uppercase text-content-muted">
                    FOLLOWERS
                  </div>
                  <div className="text-base font-bold font-mono text-content mt-1 tabular-nums">
                    {selectedUser.followers.toLocaleString()}
                  </div>
                </div>
                <div className="p-3">
                  <div className="font-mono text-[9px] tracking-[0.2em] uppercase text-content-muted">
                    FOLLOWING
                  </div>
                  <div className="text-base font-bold font-mono text-content mt-1 tabular-nums">
                    {selectedUser.following.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-raised/50 border border-hairline rounded font-mono text-[10px] text-content-muted tabular-nums">
                3D COORD: ({selectedUser.x.toFixed(1)}, {selectedUser.y.toFixed(1)},{" "}
                {selectedUser.z.toFixed(1)})
              </div>
            </>
          ) : (
            <div className="text-center py-12 font-mono text-xs tracking-widest uppercase text-content-muted">
              SELECT A USER TO INSPECT METRICS
            </div>
          )}
        </AnimatedItem>
      </div>
    </PageTransition>
  );
}
