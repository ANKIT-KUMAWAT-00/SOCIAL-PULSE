"use client";

import React, { useState, useEffect, useCallback } from "react";
import { FlaskConical, Play, Sliders, AlertCircle, RefreshCw, BarChart3 } from "lucide-react";
import { api } from "@/lib/api";
import { MLExperiment } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";

export default function ExperimentsPage() {
  const { selectedDatasetId, datasetError, refreshDatasets } = useDataset();
  const [experiments, setExperiments] = useState<MLExperiment[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningExp, setRunningExp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chartMetric, setChartMetric] = useState<"silhouette" | "davies" | "duration">(
    "silhouette"
  );

  const [algoType, setAlgoType] = useState<string>("kmeans");
  const [expName, setExpName] = useState<string>("");
  const [nClusters, setNClusters] = useState<number>(5);
  const [featureExtractor, setFeatureExtractor] = useState<string>("embeddings");
  const [dimReduction, setDimReduction] = useState<string>("umap");
  const [eps, setEps] = useState<number>(0.5);
  const [minSamples, setMinSamples] = useState<number>(5);
  const [resolution, setResolution] = useState<number>(1.0);

  useEffect(() => {
    try {
      const raw =
        localStorage.getItem("socialpulse_settings_v1") ||
        localStorage.getItem("socialpulse_preferences_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.defaultAlgorithm || parsed.defaultAlgo)
          setAlgoType(parsed.defaultAlgorithm || parsed.defaultAlgo);
        if (parsed.defaultExtractor || parsed.defaultFeature)
          setFeatureExtractor(parsed.defaultExtractor || parsed.defaultFeature);
        if (parsed.defaultReducer || parsed.defaultDim)
          setDimReduction(parsed.defaultReducer || parsed.defaultDim);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadExperiments = useCallback(async () => {
    if (!selectedDatasetId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const expList = await api.getExperiments(selectedDatasetId);
      setExperiments(expList);
    } catch (err: any) {
      setError(err.message || "Failed to load experiments.");
    } finally {
      setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadExperiments();
  }, [loadExperiments]);

  const handleLaunchExperiment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDatasetId) return;

    try {
      setRunningExp(true);
      setError(null);

      const params: Record<string, any> = {};
      if (algoType === "kmeans") {
        params.n_clusters = nClusters;
        params.feature_extractor = featureExtractor;
        params.dim_reduction = dimReduction;
      } else if (algoType === "dbscan") {
        params.eps = eps;
        params.min_samples = minSamples;
        params.feature_extractor = featureExtractor;
        params.dim_reduction = dimReduction;
      } else if (algoType === "hdbscan") {
        params.min_cluster_size = minSamples;
        params.feature_extractor = featureExtractor;
        params.dim_reduction = dimReduction;
      } else if (algoType === "louvain") {
        params.resolution = resolution;
      }

      const res = await api.runExperiment({
        dataset_id: selectedDatasetId,
        name: expName || undefined,
        algorithm_type: algoType,
        pipeline_type: algoType === "louvain" ? "community" : "topic",
        parameters: params,
      });

      setExperiments([res, ...experiments]);
      setExpName("");
    } catch (err: any) {
      setError(err.message || "Experiment run failed.");
    } finally {
      setRunningExp(false);
    }
  };

  if (datasetError && !selectedDatasetId) {
    return <OfflineState message={datasetError} onRetry={() => refreshDatasets(false)} />;
  }

  if (loading && experiments.length === 0) {
    return <LoadingState label="LOADING BENCHMARK EXPERIMENTS..." />;
  }

  if (error && experiments.length === 0) {
    return <OfflineState title="EXPERIMENTS SERVICE OFFLINE" message={error} onRetry={loadExperiments} />;
  }

  const chartExps = experiments.slice(0, 8);
  const getMetricValue = (exp: MLExperiment): number | null => {
    if (chartMetric === "silhouette") return exp.silhouette_score;
    if (chartMetric === "davies") return exp.davies_bouldin_score;
    return exp.execution_time_ms;
  };
  const validVals = chartExps
    .map(getMetricValue)
    .filter((v): v is number => v !== null && v !== undefined);
  const maxChartVal = Math.max(...validVals.map(Math.abs), 0.001);

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-ion uppercase mb-2">
            09 // BENCHMARK LAB
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <FlaskConical className="w-6 h-6 text-ion" />
            <span>ML EXPERIMENTS</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            COMPARE K-MEANS, HDBSCAN, DBSCAN & LOUVAIN WITH EMPIRICAL SILHOUETTE, DAVIES-BOULDIN & CALINSKI-HARABASZ SCORES
          </p>
        </div>

        <button
          onClick={loadExperiments}
          className="self-start sm:self-auto px-4 py-2 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded shadow-sm"
        >
          <RefreshCw className="w-3.5 h-3.5 text-ion" />
          <span>REFRESH RUNS</span>
        </button>
      </AnimatedItem>

      {error && (
        <AnimatedItem>
          <div
            role="alert"
            className="p-4 glass-panel rounded-xl border-rose/40 text-rose font-mono text-xs flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 min-w-4" />
            <span>{error}</span>
          </div>
        </AnimatedItem>
      )}

      {/* Configurator */}
      <AnimatedItem>
        <div className="glass-panel rounded-xl p-6 space-y-6">
          <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.28em] uppercase text-ion pb-3 border-b border-hairline">
            <Sliders className="w-3.5 h-3.5" />
            <span>CONFIGURE ALGORITHM RUN</span>
          </div>

          <form onSubmit={handleLaunchExperiment} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div>
                <label
                  htmlFor="exp-algo"
                  className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                >
                  Algorithm
                </label>
                <select
                  id="exp-algo"
                  value={algoType}
                  onChange={(e) => setAlgoType(e.target.value)}
                  className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content focus:outline-none focus:border-ion"
                >
                  <option value="kmeans">K-Means (Centroid)</option>
                  <option value="hdbscan">HDBSCAN (Density)</option>
                  <option value="dbscan">DBSCAN (Epsilon)</option>
                  <option value="louvain">Louvain (Graph)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="exp-label"
                  className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                >
                  Experiment Label
                </label>
                <input
                  id="exp-label"
                  type="text"
                  placeholder="e.g. K-Means k=6 Embeddings"
                  value={expName}
                  onChange={(e) => setExpName(e.target.value)}
                  className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content placeholder-content-muted/60 focus:outline-none focus:border-ion"
                />
              </div>

              {algoType === "kmeans" && (
                <div>
                  <label
                    htmlFor="exp-k"
                    className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                  >
                    Clusters (k): {nClusters}
                  </label>
                  <input
                    id="exp-k"
                    type="range"
                    min="2"
                    max="12"
                    value={nClusters}
                    onChange={(e) => setNClusters(Number(e.target.value))}
                    className="w-full accent-ion"
                  />
                </div>
              )}

              {algoType === "dbscan" && (
                <div>
                  <label
                    htmlFor="exp-eps"
                    className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                  >
                    Epsilon (eps): {eps}
                  </label>
                  <input
                    id="exp-eps"
                    type="range"
                    min="0.1"
                    max="1.5"
                    step="0.05"
                    value={eps}
                    onChange={(e) => setEps(Number(e.target.value))}
                    className="w-full accent-rose"
                  />
                </div>
              )}

              {algoType === "hdbscan" && (
                <div>
                  <label
                    htmlFor="exp-min-cluster"
                    className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                  >
                    Min Cluster Size: {minSamples}
                  </label>
                  <input
                    id="exp-min-cluster"
                    type="range"
                    min="2"
                    max="20"
                    value={minSamples}
                    onChange={(e) => setMinSamples(Number(e.target.value))}
                    className="w-full accent-ion"
                  />
                </div>
              )}

              {algoType === "louvain" && (
                <div>
                  <label
                    htmlFor="exp-resolution"
                    className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                  >
                    Resolution: {resolution}
                  </label>
                  <input
                    id="exp-resolution"
                    type="range"
                    min="0.5"
                    max="2.5"
                    step="0.1"
                    value={resolution}
                    onChange={(e) => setResolution(Number(e.target.value))}
                    className="w-full accent-amber"
                  />
                </div>
              )}

              {algoType !== "louvain" && (
                <div>
                  <label
                    htmlFor="exp-extractor"
                    className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                  >
                    Feature Vectorizer
                  </label>
                  <select
                    id="exp-extractor"
                    value={featureExtractor}
                    onChange={(e) => setFeatureExtractor(e.target.value)}
                    className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content focus:outline-none focus:border-ion"
                  >
                    <option value="embeddings">Sentence Transformers</option>
                    <option value="tfidf">TF-IDF Matrix</option>
                  </select>
                </div>
              )}

              {algoType !== "louvain" && (
                <div>
                  <label
                    htmlFor="exp-reducer"
                    className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                  >
                    Manifold Reducer
                  </label>
                  <select
                    id="exp-reducer"
                    value={dimReduction}
                    onChange={(e) => setDimReduction(e.target.value)}
                    className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content focus:outline-none focus:border-ion"
                  >
                    <option value="umap">UMAP</option>
                    <option value="pca">PCA</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={runningExp || !selectedDatasetId}
                className="px-6 py-2.5 bg-ion hover:bg-ion-light text-base font-mono font-bold text-[11px] tracking-[0.22em] uppercase flex items-center gap-2 transition-colors disabled:opacity-40 rounded shadow-sm"
              >
                {runningExp ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>EXECUTING BENCHMARK...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>LAUNCH EXPERIMENT</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </AnimatedItem>

      {/* Algorithm Comparison Chart */}
      {chartExps.length > 0 && (
        <AnimatedItem>
          <div className="glass-panel rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-hairline">
              <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-ion" />
                <span>ALGORITHM COMPARISON CHART</span>
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: "silhouette", label: "SILHOUETTE (HIGHER BETTER)" },
                  { key: "davies", label: "DAVIES-BOULDIN (LOWER BETTER)" },
                  { key: "duration", label: "DURATION (MS)" },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setChartMetric(tab.key as any)}
                    className={`px-3 py-1 font-mono text-[9px] tracking-[0.16em] uppercase border rounded transition-colors ${
                      chartMetric === tab.key
                        ? "bg-ion text-base font-bold border-ion"
                        : "bg-raised border-hairline text-content-muted hover:text-content"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {chartExps.map((exp) => {
                const val = getMetricValue(exp);
                const pct =
                  val !== null && val !== undefined
                    ? Math.max(4, (Math.abs(val) / maxChartVal) * 100)
                    : 0;
                return (
                  <div key={exp.id} className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-content font-medium">{exp.name}</span>
                      <span className="text-content-muted tabular-nums">
                        {val !== null && val !== undefined
                          ? chartMetric === "duration"
                            ? `${val.toFixed(1)} ms`
                            : val.toFixed(4)
                          : "N/A (unsuitable partition)"}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-raised border border-hairline rounded-full overflow-hidden">
                      <div
                        className="h-full transition-all rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor:
                            chartMetric === "davies" ? "#D96C75" : "#4FA3E0",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </AnimatedItem>
      )}

      {/* Results Table */}
      <AnimatedItem>
        <div className="glass-panel rounded-xl p-6 space-y-4">
          <h2 className="font-display text-sm tracking-[0.12em] uppercase text-content">
            RECORDED BENCHMARK RUNS
          </h2>

          {experiments.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-raised text-content-muted border-b border-hairline uppercase text-[10px] tracking-[0.16em]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Experiment</th>
                    <th className="py-3 px-4 font-medium">Algorithm</th>
                    <th className="py-3 px-4 font-medium">Clusters</th>
                    <th className="py-3 px-4 font-medium">Outliers</th>
                    <th className="py-3 px-4 font-medium">Silhouette</th>
                    <th className="py-3 px-4 font-medium">Davies-Bouldin</th>
                    <th className="py-3 px-4 font-medium">Calinski-Harabasz</th>
                    <th className="py-3 px-4 font-medium">Modularity</th>
                    <th className="py-3 px-4 font-medium">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-content-muted tabular-nums">
                  {experiments.map((exp) => (
                    <tr key={exp.id} className="hover:bg-raised/40 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-content flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-ion" />
                        {exp.name}
                      </td>
                      <td className="py-3.5 px-4 uppercase text-content-muted">
                        {exp.algorithm_type}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-content">{exp.num_clusters}</td>
                      <td className="py-3.5 px-4 text-rose">{exp.num_outliers}</td>
                      <td className="py-3.5 px-4 text-ion font-bold">
                        {exp.silhouette_score !== null ? exp.silhouette_score.toFixed(4) : "—"}
                      </td>
                      <td className="py-3.5 px-4">
                        {exp.davies_bouldin_score !== null ? exp.davies_bouldin_score.toFixed(4) : "—"}
                      </td>
                      <td className="py-3.5 px-4">
                        {exp.calinski_harabasz_score !== null
                          ? exp.calinski_harabasz_score.toFixed(1)
                          : "—"}
                      </td>
                      <td className="py-3.5 px-4 text-teal">
                        {exp.modularity !== null ? exp.modularity.toFixed(4) : "—"}
                      </td>
                      <td className="py-3.5 px-4 text-content-muted">
                        {exp.execution_time_ms.toFixed(1)}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="NO BENCHMARK RUNS RECORDED"
              message="Configure parameters above and launch an experiment to compare algorithm metrics."
            />
          )}
        </div>
      </AnimatedItem>
    </PageTransition>
  );
}
