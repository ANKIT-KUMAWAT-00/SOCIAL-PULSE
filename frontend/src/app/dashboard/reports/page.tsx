"use client";

import React, { useState, useEffect, useCallback } from "react";
import { FileBarChart, Download, Printer, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  OverviewMetrics,
  TopicCommunityMatrixData,
  MLExperiment,
} from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { CountUp } from "@/components/ui/CountUp";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";

export default function ReportsPage() {
  const { selectedDatasetId } = useDataset();
  const [overview, setOverview] = useState<OverviewMetrics | null>(null);
  const [matrix, setMatrix] = useState<TopicCommunityMatrixData | null>(null);
  const [experiments, setExperiments] = useState<MLExperiment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReportData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [ov, mx, exps] = await Promise.all([
        api.getOverviewMetrics(selectedDatasetId ?? undefined),
        api.getTopicCommunityMatrix(selectedDatasetId ?? undefined),
        api.getExperiments(selectedDatasetId ?? undefined),
      ]);
      setOverview(ov);
      setMatrix(mx);
      setExperiments(exps);
    } catch (err: any) {
      setError(err.message || "Failed to compile intelligence report.");
    } finally {
      setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadReportData();
  }, [loadReportData]);

  const exportMarkdown = () => {
    if (!overview || !matrix) return;
    const lines = [
      `# SocialPulse Intelligence Report`,
      `**Dataset:** ${overview.dataset_name} (${overview.is_synthetic ? "Synthetic Benchmark" : "Uploaded Real Data"})`,
      `**Generated:** ${new Date().toISOString()}`,
      ``,
      `## 1. Executive Summary`,
      `- **Total Posts Analyzed:** ${overview.total_posts}`,
      `- **Total Users Analyzed:** ${overview.total_users}`,
      `- **Network Edges:** ${overview.total_connections}`,
      `- **Discovered Topic Clusters:** ${overview.discovered_topics}`,
      `- **Discovered Communities:** ${overview.discovered_communities}`,
      `- **Noise / Outlier Ratio:** ${overview.noise_outlier_percentage}%`,
      `- **Graph Modularity (Q):** ${overview.modularity_score}`,
      ``,
      `## 2. Discovered Topic Clusters`,
      ...overview.topic_distribution.map(
        (t) => `- **${t.name}**: ${t.count} posts (${t.percentage}%)`
      ),
      ``,
      `## 3. Discovered Communities`,
      ...overview.community_distribution.map(
        (c) => `- **${c.name}**: ${c.count} members (internal density: ${c.density})`
      ),
      ``,
      `## 4. Topic-Community Cross-Sectional Insights`,
      ...matrix.insights.map((ins) => `- ${ins}`),
      ``,
      `## 5. Project Authors`,
      `1. Konala Venkata Sri Sai Surya (Reg: 12404306)`,
      `2. Ankit Kumawat (Reg: 12406586)`,
      `3. Bhavya Nasa (Reg: 12405762)`,
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `socialpulse-report-ds${overview.dataset_id || "latest"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJSON = () => {
    if (!overview || !matrix) return;
    const payload = {
      generated_at: new Date().toISOString(),
      overview,
      topic_community_matrix: matrix,
      experiments,
      team: [
        { name: "Konala Venkata Sri Sai Surya", reg_no: "12404306" },
        { name: "Ankit Kumawat", reg_no: "12406586" },
        { name: "Bhavya Nasa", reg_no: "12405762" },
      ],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `socialpulse-report-ds${overview.dataset_id || "latest"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return <LoadingState label="COMPILING STRUCTURED INTELLIGENCE REPORT..." />;
  }

  if (error || !overview || !matrix) {
    return (
      <OfflineState
        title="REPORT SERVICE OFFLINE"
        message={error || "Unable to compile report."}
        onRetry={loadReportData}
      />
    );
  }

  if (overview.total_posts === 0) {
    return (
      <EmptyState
        title="NO REPORT TELEMETRY"
        message="This dataset has no processed posts to compile into a report."
      />
    );
  }

  return (
    <PageTransition className="space-y-8 max-w-5xl mx-auto">
      {/* Header + Export Controls */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-rose uppercase mb-2">
            10 // EXECUTIVE BRIEFING
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <FileBarChart className="w-6 h-6 text-rose" />
            <span>ANALYTICAL REPORTS</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            EXPORT REPRODUCIBLE MARKDOWN & JSON BRIEFINGS DIRECTLY FROM LIVE BACKEND RESULTS
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={exportMarkdown}
            className="px-4 py-2 bg-ion hover:bg-ion-light text-base font-mono font-bold text-[10px] tracking-[0.2em] uppercase flex items-center gap-1.5 transition-colors rounded shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>EXPORT .MD</span>
          </button>
          <button
            onClick={exportJSON}
            className="px-4 py-2 border border-rose text-rose hover:bg-rose hover:text-base font-mono font-bold text-[10px] tracking-[0.2em] uppercase flex items-center gap-1.5 transition-colors rounded"
          >
            <Download className="w-3.5 h-3.5" />
            <span>EXPORT .JSON</span>
          </button>
          <button
            onClick={() => window.print()}
            className="px-4 py-2 border border-hairline text-content-muted hover:border-ion hover:text-content font-mono text-[10px] tracking-[0.2em] uppercase flex items-center gap-1.5 transition-colors rounded"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PRINT</span>
          </button>
        </div>
      </AnimatedItem>

      {/* Report Body */}
      <AnimatedItem>
        <div className="glass-panel rounded-xl p-6 sm:p-8 space-y-8">
          {/* Provenance Disclosure Banner */}
          <div className="p-4 bg-raised/70 border border-hairline rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 font-mono text-xs text-content">
              <CheckCircle2 className="w-4 h-4 text-teal" />
              <span>DATASET: {overview.dataset_name}</span>
            </div>
            <span
              className={`font-mono text-[10px] tracking-[0.22em] uppercase px-2.5 py-1 border rounded ${
                overview.is_synthetic
                  ? "border-rose/40 text-rose bg-rose/5"
                  : "border-ion/40 text-ion bg-ion/5"
              }`}
            >
              {overview.is_synthetic
                ? "SYNTHETIC TEST DATA — NOT REAL-WORLD OBSERVATIONS"
                : "USER-PROVIDED DATASET"}
            </span>
          </div>

          {/* Summary Metrics Table */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline bg-raised/70 rounded-lg overflow-hidden">
            <div className="p-4">
              <div className="font-mono text-[9px] tracking-[0.24em] text-content-muted">POSTS</div>
              <div className="font-mono text-xl font-bold text-content mt-1 tabular-nums">
                <CountUp value={overview.total_posts} />
              </div>
            </div>
            <div className="p-4">
              <div className="font-mono text-[9px] tracking-[0.24em] text-content-muted">USERS / EDGES</div>
              <div className="font-mono text-xl font-bold text-ion mt-1 tabular-nums">
                {overview.total_users} / {overview.total_connections}
              </div>
            </div>
            <div className="p-4">
              <div className="font-mono text-[9px] tracking-[0.24em] text-content-muted">
                TOPICS / COMMUNITIES
              </div>
              <div className="font-mono text-xl font-bold text-rose mt-1 tabular-nums">
                {overview.discovered_topics} / {overview.discovered_communities}
              </div>
            </div>
            <div className="p-4">
              <div className="font-mono text-[9px] tracking-[0.24em] text-content-muted">
                MODULARITY (Q)
              </div>
              <div className="font-mono text-xl font-bold text-teal mt-1 tabular-nums">
                <CountUp value={overview.modularity_score} decimals={3} />
              </div>
            </div>
          </div>

          {/* Findings */}
          <div className="space-y-4">
            <h2 className="font-display text-xs tracking-[0.16em] uppercase text-ion">
              CROSS-PIPELINE TOPIC-COMMUNITY FINDINGS
            </h2>
            <ul className="space-y-2.5">
              {matrix.insights.map((ins, i) => (
                <li
                  key={i}
                  className="p-3.5 bg-raised/70 border border-hairline rounded-lg text-xs text-content/90 flex items-start gap-2.5"
                >
                  <span className="font-mono text-rose">0{i + 1}</span>
                  <span>{ins}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Topic Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-hairline">
            <div className="space-y-3">
              <h3 className="font-mono text-[10px] tracking-[0.24em] uppercase text-content-muted">
                TOPIC DISTRIBUTION
              </h3>
              <div className="space-y-2">
                {overview.topic_distribution.map((t) => (
                  <div
                    key={t.id}
                    className="flex justify-between text-xs font-mono py-1.5 border-b border-hairline/50"
                  >
                    <span className="text-content/90 truncate pr-2">{t.name}</span>
                    <span className="text-ion tabular-nums whitespace-nowrap">
                      {t.count} ({t.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-mono text-[10px] tracking-[0.24em] uppercase text-content-muted">
                COMMUNITY PARTITIONS
              </h3>
              <div className="space-y-2">
                {overview.community_distribution.map((c) => (
                  <div
                    key={c.id}
                    className="flex justify-between text-xs font-mono py-1.5 border-b border-hairline/50"
                  >
                    <span className="text-content/90 truncate pr-2">{c.name}</span>
                    <span className="text-rose tabular-nums whitespace-nowrap">
                      {c.count} users (d={c.density})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </AnimatedItem>
    </PageTransition>
  );
}
