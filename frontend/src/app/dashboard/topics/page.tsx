"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import {
  Layers,
  Search,
  Tag,
  MessageSquare,
  Play,
  RefreshCw,
} from "lucide-react";
import { api } from "@/lib/api";
import { TopicVisualizationData, TopicCluster } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";

const EmbeddingScatter3D = dynamic(
  () => import("@/components/3d/EmbeddingScatter3D").then((m) => m.EmbeddingScatter3D),
  {
    ssr: false,
    loading: () => (
      <div className="h-[540px] bg-surface border border-hairline rounded-xl flex items-center justify-center text-content-muted font-mono text-[10px] tracking-[0.28em] uppercase">
        CALIBRATING 3D EMBEDDING MANIFOLD...
      </div>
    ),
  }
);

export default function TopicExplorerPage() {
  const { selectedDatasetId, liveVersion } = useDataset();
  const [data, setData] = useState<TopicVisualizationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCluster, setSelectedCluster] = useState<TopicCluster | null>(null);
  const [filterClusterId, setFilterClusterId] = useState<number | null>(null);
  const [searchFilter, setSearchFilter] = useState("");
  const [algo, setAlgo] = useState("hdbscan");
  const [dimMethod, setDimMethod] = useState("umap");
  const [featureExtractor, setFeatureExtractor] = useState("embeddings");
  const silentRef = useRef(false);

  useEffect(() => {
    try {
      const raw =
        localStorage.getItem("socialpulse_settings_v1") ||
        localStorage.getItem("socialpulse_preferences_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.defaultAlgorithm || parsed.defaultAlgo)
          setAlgo(parsed.defaultAlgorithm || parsed.defaultAlgo);
        if (parsed.defaultReducer || parsed.defaultDim)
          setDimMethod(parsed.defaultReducer || parsed.defaultDim);
        if (parsed.defaultExtractor || parsed.defaultFeature)
          setFeatureExtractor(parsed.defaultExtractor || parsed.defaultFeature);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadTopics = useCallback(async () => {
    const silent = silentRef.current;
    silentRef.current = false;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const res = await api.getTopicVisualization(selectedDatasetId ?? undefined);
      setData(res);
      setSelectedCluster((prev) =>
        prev && res.clusters.some((c) => c.cluster_label_id === prev.cluster_label_id)
          ? res.clusters.find((c) => c.cluster_label_id === prev.cluster_label_id) || null
          : res.clusters.length > 0
          ? res.clusters[0]
          : null
      );
      if (!silent) setFilterClusterId(null);
    } catch (err: any) {
      setError(err.message || "Failed to load topic visualization data.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadTopics();
  }, [loadTopics]);

  useEffect(() => {
    if (liveVersion > 0) {
      silentRef.current = true;
      loadTopics();
    }
  }, [liveVersion, loadTopics]);

  const handleRunRecluster = async () => {
    if (!data) return;
    try {
      setRunning(true);
      setError(null);
      const res = await api.runTopicClustering({
        dataset_id: data.dataset_id,
        algorithm: algo,
        dim_reduction: dimMethod,
        feature_extractor: featureExtractor,
        n_clusters: 5,
        min_cluster_size: 5,
      });
      setData(res);
      if (res.clusters.length > 0) {
        setSelectedCluster(res.clusters[0]);
      }
    } catch (err: any) {
      setError(err.message || "Failed to run clustering pipeline.");
    } finally {
      setRunning(false);
    }
  };

  if (loading) {
    return <LoadingState label="EXTRACTING HIGH-DIMENSIONAL EMBEDDINGS..." />;
  }

  if (error || !data) {
    return <OfflineState title="SEMANTIC EXTRACTION OFFLINE" message={error} onRetry={loadTopics} />;
  }

  if (data.total_points === 0) {
    return (
      <EmptyState
        title="NO POSTS TO CLUSTER"
        message="This dataset contains 0 posts. Upload or generate a synthetic dataset first."
      />
    );
  }

  const filteredClusters = data.clusters.filter((c) =>
    c.name.toLowerCase().includes(searchFilter.toLowerCase())
  );

  const clusterPosts = data.points
    .filter((p) => selectedCluster && p.topic_cluster_id === selectedCluster.cluster_label_id)
    .slice(0, 5);

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Page Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-ion uppercase mb-2">
            02 // TOPIC DISCOVERY
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <Layers className="w-6 h-6 text-ion" />
            <span>SEMANTIC TOPIC EXPLORER</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            {data.total_points} POSTS • {data.num_clusters} CLUSTERS • {data.algorithm.toUpperCase()} + {dimMethod.toUpperCase()}
          </p>
        </div>

        <button
          onClick={loadTopics}
          className="self-start sm:self-auto px-4 py-2 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded shadow-sm"
        >
          <RefreshCw className="w-3.5 h-3.5 text-ion" />
          <span>RELOAD TOPICS</span>
        </button>
      </AnimatedItem>

      {/* Re-clustering Experiment Toolbar */}
      <AnimatedItem className="border border-hairline bg-surface/90 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-glass">
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
          <div className="flex items-center gap-2">
            <span className="text-content-muted text-[10px] tracking-wider uppercase">ALGORITHM:</span>
            <select
              value={algo}
              onChange={(e) => setAlgo(e.target.value)}
              className="bg-raised border border-hairline px-2.5 py-1 text-content rounded focus:outline-none focus:border-ion"
            >
              <option value="hdbscan">HDBSCAN (Density-Based)</option>
              <option value="kmeans">K-Means (Centroid)</option>
              <option value="dbscan">DBSCAN</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-content-muted text-[10px] tracking-wider uppercase">DIM REDUCTION:</span>
            <select
              value={dimMethod}
              onChange={(e) => setDimMethod(e.target.value)}
              className="bg-raised border border-hairline px-2.5 py-1 text-content rounded focus:outline-none focus:border-ion"
            >
              <option value="umap">UMAP (Nonlinear)</option>
              <option value="pca">PCA (Linear)</option>
              <option value="svd">TruncatedSVD</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-content-muted text-[10px] tracking-wider uppercase">EXTRACTOR:</span>
            <select
              value={featureExtractor}
              onChange={(e) => setFeatureExtractor(e.target.value)}
              className="bg-raised border border-hairline px-2.5 py-1 text-content rounded focus:outline-none focus:border-ion"
            >
              <option value="embeddings">SentenceTransformers (384-dim)</option>
              <option value="tfidf">TF-IDF Vectorizer</option>
            </select>
          </div>
        </div>

        <button
          onClick={handleRunRecluster}
          disabled={running}
          className="px-5 py-2 bg-ion text-base font-mono text-xs tracking-[0.2em] uppercase font-semibold flex items-center gap-2 rounded hover:bg-ion-light disabled:opacity-50 transition-colors shadow-sm"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>{running ? "CLUSTERING..." : "RUN CLUSTERING"}</span>
        </button>
      </AnimatedItem>

      {/* 3D Scatter Viewport */}
      <AnimatedItem className="h-[560px]">
        <EmbeddingScatter3D
          points={data.points}
          clusters={data.clusters}
          selectedClusterId={filterClusterId}
          onSelectClusterId={(id) => {
            setFilterClusterId(id);
            if (id !== null) {
              const match = data.clusters.find((c) => c.cluster_label_id === id);
              if (match) setSelectedCluster(match);
            }
          }}
        />
      </AnimatedItem>

      {/* Detailed Cluster Exploration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Cluster List */}
        <AnimatedItem className="lg:col-span-5 border border-hairline bg-surface/90 rounded-xl p-6 space-y-4 shadow-glass">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content">
              DISCOVERED TOPICS ({data.clusters.length})
            </h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="FILTER..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="bg-raised border border-hairline rounded pl-7 pr-2.5 py-1 font-mono text-[10px] text-content placeholder-content-muted/60 focus:outline-none focus:border-ion w-28"
              />
            </div>
          </div>

          <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
            {filteredClusters.map((cluster) => {
              const isSelected = selectedCluster?.id === cluster.id;
              return (
                <div
                  key={cluster.id}
                  onClick={() => {
                    setSelectedCluster(cluster);
                    setFilterClusterId(cluster.cluster_label_id);
                  }}
                  className={`p-3.5 border rounded-lg cursor-pointer transition-all ${
                    isSelected
                      ? "border-ion bg-raised shadow-sm"
                      : "border-hairline bg-surface/50 hover:border-hairline hover:bg-raised/40"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cluster.color }} />
                      <span className="font-mono text-xs font-semibold text-content">{cluster.name}</span>
                    </div>
                    <span className="font-mono text-[10px] text-content-muted tabular-nums">
                      {cluster.post_count} posts ({cluster.percentage}%)
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1 mt-2.5">
                    {cluster.top_keywords.slice(0, 4).map((kw, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 text-[9px] font-mono bg-base/60 text-content-muted rounded border border-hairline"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </AnimatedItem>

        {/* Right Selected Cluster Inspector */}
        <AnimatedItem className="lg:col-span-7 border border-hairline bg-surface/90 rounded-xl p-6 sm:p-8 space-y-6 shadow-glass">
          {selectedCluster ? (
            <>
              <div className="flex items-center justify-between pb-4 border-b border-hairline">
                <div className="flex items-center gap-3">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: selectedCluster.color }} />
                  <h2 className="font-display text-base tracking-wide uppercase text-content">
                    {selectedCluster.name}
                  </h2>
                </div>
                <span className="font-mono text-[10px] text-content-muted uppercase tracking-wider px-2 py-0.5 border border-hairline rounded">
                  CLUSTER ID #{selectedCluster.cluster_label_id}
                </span>
              </div>

              {/* Stats Bar */}
              <div className="grid grid-cols-3 border border-hairline divide-x divide-hairline bg-raised/70 rounded-lg text-center">
                <div className="p-3">
                  <div className="font-mono text-[9px] tracking-[0.2em] uppercase text-content-muted">
                    POST COUNT
                  </div>
                  <div className="text-base font-bold font-mono text-content mt-1 tabular-nums">
                    {selectedCluster.post_count}
                  </div>
                </div>
                <div className="p-3">
                  <div className="font-mono text-[9px] tracking-[0.2em] uppercase text-content-muted">
                    CORPUS SHARE
                  </div>
                  <div className="text-base font-bold font-mono text-ion mt-1 tabular-nums">
                    {selectedCluster.percentage}%
                  </div>
                </div>
                <div className="p-3">
                  <div className="font-mono text-[9px] tracking-[0.2em] uppercase text-content-muted">
                    COHERENCE
                  </div>
                  <div className="text-base font-bold font-mono text-rose mt-1 tabular-nums">
                    {selectedCluster.coherence_score}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-content-muted mb-2.5 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-ion" />
                  <span>C-TF-IDF KEYWORDS</span>
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCluster.top_keywords.map((kw, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 text-[11px] font-mono bg-raised text-ion border border-ion/30 rounded"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-content-muted mb-2.5 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-rose" />
                  <span>CENTROID EXEMPLAR POSTS</span>
                </h3>
                <div className="space-y-2.5">
                  {(selectedCluster.representative_posts.length > 0
                    ? selectedCluster.representative_posts
                    : clusterPosts.map((p) => p.text)
                  ).map((post, i) => (
                    <div
                      key={i}
                      className="p-3.5 bg-raised/70 border border-hairline rounded-lg text-xs text-content/90 leading-relaxed italic"
                    >
                      "{post}"
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-12 font-mono text-xs tracking-widest uppercase text-content-muted">
              SELECT A CLUSTER TO INSPECT KEYWORDS & EXEMPLARS
            </div>
          )}
        </AnimatedItem>
      </div>
    </PageTransition>
  );
}
