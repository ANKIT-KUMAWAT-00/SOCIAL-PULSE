"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Grid3X3, RefreshCw, Box, Table } from "lucide-react";
import { api } from "@/lib/api";
import { TopicCommunityMatrixData } from "@/types";
import { useDataset } from "@/context/DatasetContext";
import { MatrixBars3D } from "@/components/3d/MatrixBars3D";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";
import { LoadingState, OfflineState, EmptyState } from "@/components/ui/StatePanel";

export default function MatrixPage() {
  const { selectedDatasetId, liveVersion } = useDataset();
  const [data, setData] = useState<TopicCommunityMatrixData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"3d" | "table">("3d");
  const [hoveredCell, setHoveredCell] = useState<{
    commName: string;
    topicName: string;
    affinity: number;
  } | null>(null);
  const silentRef = useRef(false);

  const loadMatrix = useCallback(async () => {
    const silent = silentRef.current;
    silentRef.current = false;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const res = await api.getTopicCommunityMatrix(selectedDatasetId ?? undefined);
      setData(res);
    } catch (err: any) {
      setError(err.message || "Failed to load relationship matrix.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedDatasetId]);

  useEffect(() => {
    loadMatrix();
  }, [loadMatrix]);

  useEffect(() => {
    if (liveVersion > 0) {
      silentRef.current = true;
      loadMatrix();
    }
  }, [liveVersion, loadMatrix]);

  if (loading) {
    return <LoadingState label="SYNTHESIZING TOPIC-COMMUNITY AFFINITY MATRIX..." />;
  }

  if (error || !data) {
    return <OfflineState title="CROSS-ANALYSIS OFFLINE" message={error} onRetry={loadMatrix} />;
  }

  if (data.topics.length === 0 || data.communities.length === 0) {
    return (
      <EmptyState
        title="INSUFFICIENT MATRIX DATA"
        message="Run both Topic Discovery and Community Detection on a dataset to build the affinity matrix."
      />
    );
  }

  return (
    <PageTransition className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <AnimatedItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-hairline">
        <div>
          <div className="font-mono text-[10px] tracking-[0.34em] text-rose uppercase mb-2">
            06 // CROSS-PIPELINE SYNTHESIS
          </div>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
            <Grid3X3 className="w-6 h-6 text-rose" />
            <span>TOPIC-COMMUNITY AFFINITY MATRIX</span>
          </h1>
          <p className="text-xs text-content-muted mt-1.5 font-mono">
            PROBABILITY DISTRIBUTION P(TOPIC | COMMUNITY) FROM USER POST-TO-GRAPH MAPPING
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* View Toggle */}
          <div className="flex items-center p-1 bg-surface border border-hairline rounded">
            <button
              onClick={() => setViewMode("3d")}
              className={`px-3 py-1 font-mono text-[10px] tracking-wider uppercase rounded flex items-center gap-1.5 transition-colors ${
                viewMode === "3d" ? "bg-raised border border-ion text-content" : "text-content-muted hover:text-content"
              }`}
            >
              <Box className="w-3.5 h-3.5 text-ion" />
              <span>3D BARS</span>
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`px-3 py-1 font-mono text-[10px] tracking-wider uppercase rounded flex items-center gap-1.5 transition-colors ${
                viewMode === "table" ? "bg-raised border border-ion text-content" : "text-content-muted hover:text-content"
              }`}
            >
              <Table className="w-3.5 h-3.5 text-teal" />
              <span>HEATMAP</span>
            </button>
          </div>

          <button
            onClick={loadMatrix}
            className="px-4 py-2 bg-surface border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted hover:text-content flex items-center gap-2 transition-colors rounded shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5 text-ion" />
            <span>RECALCULATE</span>
          </button>
        </div>
      </AnimatedItem>

      {/* Automated Cross-Sectional Inferences */}
      <AnimatedItem>
        <div className="border border-hairline bg-surface/90 rounded-xl p-6 space-y-4 shadow-glass">
          <div className="font-mono text-[10px] tracking-[0.28em] uppercase text-ion">
            AUTOMATED CROSS-SECTIONAL INFERENCES (CORRELATIONAL OBSERVATIONS)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.insights.map((insight, idx) => (
              <div
                key={idx}
                className="p-3.5 bg-raised/70 border border-hairline rounded-lg text-xs text-content-muted flex items-start gap-2.5 leading-relaxed"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-rose mt-1.5 min-w-1.5" />
                <span className="text-content/90">{insight}</span>
              </div>
            ))}
          </div>
        </div>
      </AnimatedItem>

      {/* Matrix Visualization */}
      <AnimatedItem>
        {viewMode === "3d" ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content">
                3D AFFINITY FIELD
              </h2>
              {hoveredCell && (
                <div className="px-3 py-1 bg-surface border border-ion rounded text-xs font-mono text-content">
                  <strong className="text-teal">{hoveredCell.commName}</strong> →{" "}
                  <strong className="text-rose">{hoveredCell.topicName}</strong>:{" "}
                  <span className="font-bold text-ion">{(hoveredCell.affinity * 100).toFixed(1)}%</span>
                </div>
              )}
            </div>
            <MatrixBars3D
              topics={data.topics}
              communities={data.communities}
              matrix={data.matrix}
              onHoverCell={setHoveredCell}
            />
          </div>
        ) : (
          /* Heatmap Table */
          <div className="border border-hairline bg-surface/90 rounded-xl p-6 space-y-6 shadow-glass">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-hairline">
              <div>
                <h2 className="font-display text-sm tracking-[0.12em] uppercase text-content">
                  AFFINITY HEATMAP
                </h2>
                <p className="font-mono text-[11px] text-content-muted mt-1">
                  Row-normalized share across discovered topics per community (sum = 100%).
                </p>
              </div>
              {hoveredCell && (
                <div className="px-3 py-1.5 bg-raised border border-ion/50 rounded text-xs font-mono text-content">
                  <strong className="text-teal">{hoveredCell.commName}</strong> →{" "}
                  <strong className="text-rose">{hoveredCell.topicName}</strong>:{" "}
                  <span className="font-bold text-ion">{(hoveredCell.affinity * 100).toFixed(1)}%</span>
                </div>
              )}
            </div>

            <div className="overflow-x-auto pb-2">
              <table className="w-full text-left text-xs font-mono border-collapse">
                <thead>
                  <tr>
                    <th className="py-3 px-4 bg-raised text-content-muted border border-hairline w-56 uppercase text-[10px] tracking-[0.16em]">
                      Community \ Topic
                    </th>
                    {data.topics.map((t) => (
                      <th
                        key={t.id}
                        className="py-3 px-4 bg-raised text-content border border-hairline text-center min-w-[130px]"
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
                          <span className="truncate">{t.name.split(":")[0]}</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {data.communities.map((c, cIdx) => (
                    <tr key={c.id}>
                      <td className="py-3 px-4 bg-surface text-content font-semibold border border-hairline">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                          <span className="truncate">{c.name}</span>
                        </div>
                      </td>
                      {data.matrix[cIdx]?.map((val, tIdx) => {
                        const topic = data.topics[tIdx];
                        const intensity = Math.min(1.0, val * 1.85);
                        const isHigh = val >= 0.35;

                        return (
                          <td
                            key={tIdx}
                            onMouseEnter={() =>
                              setHoveredCell({
                                commName: c.name,
                                topicName: topic.name,
                                affinity: val,
                              })
                            }
                            onMouseLeave={() => setHoveredCell(null)}
                            className="py-3 px-4 border border-hairline text-center transition-colors cursor-crosshair font-semibold"
                            style={{
                              backgroundColor: isHigh
                                ? `rgba(217, 108, 117, ${Math.min(0.75, intensity * 0.7)})`
                                : `rgba(79, 163, 224, ${intensity * 0.5})`,
                              color: isHigh ? "#ffffff" : "rgba(232, 238, 246, 0.85)",
                            }}
                          >
                            {(val * 100).toFixed(1)}%
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Scale Legend */}
            <div className="flex items-center justify-end gap-3 text-[10px] font-mono tracking-[0.18em] uppercase text-content-muted">
              <span>0%</span>
              <div className="w-36 h-2 rounded bg-gradient-to-r from-base via-ion/50 to-rose" />
              <span>100%</span>
            </div>
          </div>
        )}
      </AnimatedItem>
    </PageTransition>
  );
}
