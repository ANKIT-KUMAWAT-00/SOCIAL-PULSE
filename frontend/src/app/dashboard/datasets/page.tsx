"use client";

import React, { useState } from "react";
import {
  Database,
  Upload,
  Sparkles,
  Trash2,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Globe,
} from "lucide-react";
import { api } from "@/lib/api";
import { useDataset } from "@/context/DatasetContext";
import { TiltCard } from "@/components/ui/TiltCard";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";

export default function DatasetManagementPage() {
  const {
    datasets,
    selectedDatasetId,
    setSelectedDatasetId,
    refreshDatasets,
    loadingDatasets,
    datasetError,
  } = useDataset();
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [ingestingLive, setIngestingLive] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const [liveName, setLiveName] = useState("Hacker News Live Tech Discourse");
  const [liveQuery, setLiveQuery] = useState("");
  const [liveDays, setLiveDays] = useState(28);
  const [liveMaxPosts, setLiveMaxPosts] = useState(320);

  const [synthName, setSynthName] = useState("AI & Distributed Systems Cohort");
  const [numPosts, setNumPosts] = useState(400);
  const [numUsers, setNumUsers] = useState(60);
  const [outlierRatio, setOutlierRatio] = useState(0.08);

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadName, setUploadName] = useState("");

  const handleIngestLive = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIngestingLive(true);
      setStatusMsg(null);
      const newDs = await api.ingestLiveDataset({
        name: liveName,
        query: liveQuery,
        days_back: liveDays,
        max_posts: liveMaxPosts,
      });
      await refreshDatasets(true);
      setStatusMsg({
        type: "success",
        text: `Ingested real public data "${newDs.name}" (${newDs.num_posts} posts, ${newDs.num_users} users, ${newDs.num_relationships} reply edges).`,
      });
    } catch (err: any) {
      setStatusMsg({ type: "error", text: err.message || "Live ingestion failed." });
    } finally {
      setIngestingLive(false);
    }
  };

  const handleGenerateSynthetic = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setGenerating(true);
      setStatusMsg(null);
      const newDs = await api.createSyntheticDataset({
        name: synthName,
        description: `Synthetic benchmark with ${numPosts} posts, ${numUsers} users, and ${Math.round(
          outlierRatio * 100
        )}% outliers.`,
        num_posts: numPosts,
        num_users: numUsers,
        outlier_ratio: outlierRatio,
      });
      await refreshDatasets(true);
      setStatusMsg({
        type: "success",
        text: `Generated and analyzed "${newDs.name}" successfully.`,
      });
    } catch (err: any) {
      setStatusMsg({ type: "error", text: err.message || "Synthetic generation failed." });
    } finally {
      setGenerating(false);
    }
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;

    try {
      setUploading(true);
      setStatusMsg(null);
      const newDs = await api.uploadDataset(uploadFile, uploadName);
      await refreshDatasets(true);
      setStatusMsg({
        type: "success",
        text: `Uploaded and processed "${newDs.name}" (${newDs.num_posts} posts).`,
      });
      setUploadFile(null);
      setUploadName("");
    } catch (err: any) {
      setStatusMsg({ type: "error", text: err.message || "File upload failed." });
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this dataset and all associated clusters/communities?")) return;
    try {
      await api.deleteDataset(id);
      await refreshDatasets(false);
      setStatusMsg({ type: "success", text: "Dataset deleted." });
    } catch (err: any) {
      setStatusMsg({ type: "error", text: err.message || "Failed to delete dataset." });
    }
  };

  if (loadingDatasets && datasets.length === 0) {
    return <LoadingState label="LOADING DATASET REGISTRY..." />;
  }

  if (datasetError && datasets.length === 0) {
    return (
      <OfflineState
        title="DATASET SERVICE OFFLINE"
        message={datasetError}
        onRetry={() => refreshDatasets(false)}
      />
    );
  }

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-rose uppercase mb-2">
            08 // DATA INGESTION
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <Database className="w-6 h-6 text-rose" />
            <span>DATASET MANAGEMENT</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            INGEST CSV/JSON SOCIAL CORPORA OR SYNTHESIZE LABELED MULTI-COMMUNITY BENCHMARKS
          </p>
        </div>

        <button
          onClick={() => refreshDatasets(false)}
          disabled={loadingDatasets}
          className="self-start sm:self-auto px-4 py-2 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded shadow-sm"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-ion ${loadingDatasets ? "animate-spin" : ""}`} />
          <span>REFRESH REGISTRY</span>
        </button>
      </AnimatedItem>

      {statusMsg && (
        <AnimatedItem>
          <div
            role="status"
            className={`p-4 border rounded-xl font-mono text-xs flex items-center gap-2.5 glass-panel ${
              statusMsg.type === "success"
                ? "border-teal/40 text-teal"
                : "border-rose/40 text-rose"
            }`}
          >
            {statusMsg.type === "success" ? (
              <CheckCircle className="w-4 h-4 min-w-4" />
            ) : (
              <AlertCircle className="w-4 h-4 min-w-4" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        </AnimatedItem>
      )}

      {/* Live Real Data + Upload + Synthetic Generator Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Fetch Live Real Public Data */}
        <AnimatedItem>
          <TiltCard maxTilt={3} className="p-6 sm:p-7 space-y-5 bg-surface/90 border-teal/35">
            <div className="flex items-center justify-between pb-3 border-b border-hairline font-mono text-[10px] tracking-[0.22em] uppercase text-teal">
              <span className="flex items-center gap-2">
                <Globe className="w-3.5 h-3.5" />
                <span>LIVE REAL DATA (HACKER NEWS)</span>
              </span>
              <span className="px-1.5 py-0.5 border border-teal/40 bg-teal/10 rounded text-[8px]">
                REAL
              </span>
            </div>

            <form onSubmit={handleIngestLive} className="space-y-4">
              <div>
                <label
                  htmlFor="live-name-input"
                  className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                >
                  Dataset Title
                </label>
                <input
                  id="live-name-input"
                  type="text"
                  value={liveName}
                  onChange={(e) => setLiveName(e.target.value)}
                  className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content focus:outline-none focus:border-teal"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="live-query-input"
                  className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                >
                  Topic Filter (Optional)
                </label>
                <input
                  id="live-query-input"
                  type="text"
                  placeholder="Blank = all tech, or e.g. AI, Rust, Security"
                  value={liveQuery}
                  onChange={(e) => setLiveQuery(e.target.value)}
                  className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content placeholder-content-muted/60 focus:outline-none focus:border-teal"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="live-days-range"
                    className="block font-mono text-[10px] tracking-[0.16em] uppercase text-content-muted mb-2"
                  >
                    Window: {liveDays}d
                  </label>
                  <input
                    id="live-days-range"
                    type="range"
                    min="7"
                    max="45"
                    step="7"
                    value={liveDays}
                    onChange={(e) => setLiveDays(Number(e.target.value))}
                    className="w-full accent-teal"
                  />
                </div>

                <div>
                  <label
                    htmlFor="live-posts-range"
                    className="block font-mono text-[10px] tracking-[0.16em] uppercase text-content-muted mb-2"
                  >
                    Max Posts: {liveMaxPosts}
                  </label>
                  <input
                    id="live-posts-range"
                    type="range"
                    min="120"
                    max="500"
                    step="40"
                    value={liveMaxPosts}
                    onChange={(e) => setLiveMaxPosts(Number(e.target.value))}
                    className="w-full accent-teal"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={ingestingLive}
                className="w-full py-2.5 bg-teal hover:bg-teal-light text-base font-mono font-bold text-[11px] tracking-[0.2em] uppercase transition-colors disabled:opacity-40 flex items-center justify-center gap-2 rounded shadow-sm"
              >
                {ingestingLive ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>FETCHING LIVE FEED...</span>
                  </>
                ) : (
                  <>
                    <Globe className="w-3.5 h-3.5" />
                    <span>INGEST LIVE REAL DATA</span>
                  </>
                )}
              </button>
            </form>
          </TiltCard>
        </AnimatedItem>

        {/* Upload Real Dataset */}
        <AnimatedItem>
          <TiltCard maxTilt={3} className="p-6 sm:p-8 space-y-5 bg-surface/90">
            <div className="flex items-center gap-2 pb-3 border-b border-hairline font-mono text-[10px] tracking-[0.26em] uppercase text-ion">
              <Upload className="w-3.5 h-3.5" />
              <span>UPLOAD REAL DATASET (.CSV / .JSON)</span>
            </div>

            <form onSubmit={handleFileUpload} className="space-y-4">
              <div>
                <label
                  htmlFor="dataset-file-input"
                  className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                >
                  Select File
                </label>
                <input
                  id="dataset-file-input"
                  type="file"
                  accept=".csv,.json"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="w-full text-xs font-mono text-content-muted file:mr-4 file:py-2 file:px-4 file:rounded file:border file:border-ion/50 file:bg-raised file:text-[10px] file:font-mono file:uppercase file:tracking-wider file:text-ion hover:file:bg-ion hover:file:text-base cursor-pointer"
                  required
                />
                <p className="font-mono text-[10px] text-content-muted/75 mt-2">
                  COLUMNS: post_id, user_id, text, likes, comments, shares
                </p>
              </div>

              <div>
                <label
                  htmlFor="dataset-label-input"
                  className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                >
                  Dataset Label (Optional)
                </label>
                <input
                  id="dataset-label-input"
                  type="text"
                  placeholder="e.g. Tech Discourse Export Q4"
                  value={uploadName}
                  onChange={(e) => setUploadName(e.target.value)}
                  className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content placeholder-content-muted/60 focus:outline-none focus:border-ion"
                />
              </div>

              <button
                type="submit"
                disabled={uploading || !uploadFile}
                className="w-full py-2.5 bg-ion hover:bg-ion-light text-base font-mono font-bold text-[11px] tracking-[0.22em] uppercase transition-colors disabled:opacity-40 flex items-center justify-center gap-2 rounded shadow-sm"
              >
                {uploading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>INDEXING & RUNNING ML...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>UPLOAD & ANALYZE</span>
                  </>
                )}
              </button>
            </form>
          </TiltCard>
        </AnimatedItem>

        {/* Synthetic Generator */}
        <AnimatedItem>
          <TiltCard maxTilt={3} className="p-6 sm:p-8 space-y-5 bg-surface/90">
            <div className="flex items-center gap-2 pb-3 border-b border-hairline font-mono text-[10px] tracking-[0.26em] uppercase text-rose">
              <Sparkles className="w-3.5 h-3.5" />
              <span>SYNTHESIZE BENCHMARK GRAPH</span>
            </div>

            <form onSubmit={handleGenerateSynthetic} className="space-y-4">
              <div>
                <label
                  htmlFor="synth-name-input"
                  className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
                >
                  Benchmark Name
                </label>
                <input
                  id="synth-name-input"
                  type="text"
                  value={synthName}
                  onChange={(e) => setSynthName(e.target.value)}
                  className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content focus:outline-none focus:border-rose"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="synth-posts-range"
                    className="block font-mono text-[10px] tracking-[0.18em] uppercase text-content-muted mb-2"
                  >
                    Posts: {numPosts}
                  </label>
                  <input
                    id="synth-posts-range"
                    type="range"
                    min="100"
                    max="1000"
                    step="50"
                    value={numPosts}
                    onChange={(e) => setNumPosts(Number(e.target.value))}
                    className="w-full accent-ion"
                  />
                </div>

                <div>
                  <label
                    htmlFor="synth-users-range"
                    className="block font-mono text-[10px] tracking-[0.18em] uppercase text-content-muted mb-2"
                  >
                    Users: {numUsers}
                  </label>
                  <input
                    id="synth-users-range"
                    type="range"
                    min="20"
                    max="150"
                    step="10"
                    value={numUsers}
                    onChange={(e) => setNumUsers(Number(e.target.value))}
                    className="w-full accent-rose"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="synth-outlier-range"
                  className="block font-mono text-[10px] tracking-[0.18em] uppercase text-content-muted mb-2"
                >
                  Outlier Ratio: {(outlierRatio * 100).toFixed(0)}%
                </label>
                <input
                  id="synth-outlier-range"
                  type="range"
                  min="0.02"
                  max="0.25"
                  step="0.01"
                  value={outlierRatio}
                  onChange={(e) => setOutlierRatio(Number(e.target.value))}
                  className="w-full accent-amber"
                />
              </div>

              <button
                type="submit"
                disabled={generating}
                className="w-full py-2.5 bg-rose hover:bg-rose-light text-base font-mono font-bold text-[11px] tracking-[0.22em] uppercase transition-colors disabled:opacity-40 flex items-center justify-center gap-2 rounded shadow-sm"
              >
                {generating ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>SYNTHESIZING GRAPH...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>GENERATE BENCHMARK</span>
                  </>
                )}
              </button>
            </form>
          </TiltCard>
        </AnimatedItem>
      </div>

      {/* Loaded Datasets Registry */}
      <AnimatedItem>
        <div className="glass-panel rounded-xl p-6 space-y-4">
          <h2 className="font-display text-sm tracking-[0.12em] uppercase text-content">
            DATASET REGISTRY
          </h2>

          {datasets.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-raised text-content-muted border-b border-hairline uppercase text-[10px] tracking-[0.16em]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Dataset</th>
                    <th className="py-3 px-4 font-medium">Origin</th>
                    <th className="py-3 px-4 font-medium">Posts</th>
                    <th className="py-3 px-4 font-medium">Users</th>
                    <th className="py-3 px-4 font-medium">Edges</th>
                    <th className="py-3 px-4 font-medium">Created</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-content-muted tabular-nums">
                  {datasets.map((d) => {
                    const isActive = d.id === selectedDatasetId;
                    return (
                      <tr
                        key={d.id}
                        onClick={() => setSelectedDatasetId(d.id)}
                        className={`cursor-pointer transition-colors ${
                          isActive ? "bg-raised/80 text-content" : "hover:bg-raised/40"
                        }`}
                      >
                        <td className="py-3.5 px-4 font-semibold text-content">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                isActive ? "bg-ion" : "bg-noise"
                              }`}
                            />
                            <span>{d.name}</span>
                          </div>
                          {d.description && (
                            <div className="text-[11px] text-content-muted font-sans truncate max-w-sm mt-0.5 pl-4">
                              {d.description}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 text-[9px] tracking-[0.18em] uppercase border rounded ${
                              d.is_synthetic
                                ? "border-rose/40 text-rose bg-rose/5"
                                : "border-ion/40 text-ion bg-ion/5"
                            }`}
                          >
                            {d.is_synthetic ? "SYNTHETIC" : "UPLOADED"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-content">{d.num_posts}</td>
                        <td className="py-3.5 px-4">{d.num_users}</td>
                        <td className="py-3.5 px-4">{d.num_relationships}</td>
                        <td className="py-3.5 px-4 text-content-muted">
                          {new Date(d.created_at).toLocaleDateString()}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(d.id);
                            }}
                            className="text-content-muted hover:text-rose transition-colors p-1 rounded"
                            title="Delete dataset"
                            aria-label={`Delete dataset ${d.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="NO DATASETS FOUND"
              message="Upload a CSV/JSON social corpus or synthesize a benchmark dataset above."
            />
          )}
        </div>
      </AnimatedItem>
    </PageTransition>
  );
}
