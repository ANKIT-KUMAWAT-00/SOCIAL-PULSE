"use client";

import React, { useState, useEffect } from "react";
import { Settings, Activity, ShieldCheck, Save, RefreshCw, CheckCircle } from "lucide-react";
import { api, API_BASE } from "@/lib/api";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";

interface PipelineSettings {
  defaultAlgorithm: string;
  defaultExtractor: string;
  defaultReducer: string;
  prefer3D: boolean;
}

const STORAGE_KEY = "socialpulse_settings_v1";

export default function SettingsPage() {
  const [health, setHealth] = useState<{
    status: string;
    service?: string;
    timestamp?: string;
    latencyMs: number;
  } | null>(null);
  const [checking, setChecking] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const [prefs, setPrefs] = useState<PipelineSettings>({
    defaultAlgorithm: "hdbscan",
    defaultExtractor: "embeddings",
    defaultReducer: "umap",
    prefer3D: true,
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setPrefs(JSON.parse(raw));
    } catch {
      // Ignore storage errors
    }
    checkBackendHealth();
  }, []);

  const checkBackendHealth = async () => {
    try {
      setChecking(true);
      setHealthError(null);
      const t0 = performance.now();
      const res = await api.getHealth();
      const latency = Math.round(performance.now() - t0);
      setHealth({ ...res, latencyMs: latency });
    } catch (err: any) {
      setHealth(null);
      setHealthError(err?.message || "Backend service unreachable.");
    } finally {
      setChecking(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <PageTransition className="space-y-8 max-w-4xl mx-auto">
      {/* Header */}
      <AnimatedItem className="pb-6 border-b border-hairline">
        <div className="font-mono text-[10px] tracking-[0.34em] text-ion uppercase mb-2">
          11 // SYSTEM CONFIGURATION
        </div>
        <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
          <Settings className="w-6 h-6 text-ion" />
          <span>SETTINGS & DIAGNOSTICS</span>
        </h1>
        <p className="text-xs text-content-muted mt-1.5 font-mono">
          ML ENGINE DEFAULTS, FASTAPI CONNECTION TELEMETRY & DATA PRIVACY CONTROLS
        </p>
      </AnimatedItem>

      {/* Live Backend Diagnostics */}
      <AnimatedItem>
        <div className="glass-panel rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <div className="font-mono text-[10px] tracking-[0.26em] uppercase text-ion flex items-center gap-2">
              <Activity className="w-3.5 h-3.5" />
              <span>BACKEND HEALTH TELEMETRY</span>
            </div>
            <button
              onClick={checkBackendHealth}
              disabled={checking}
              className="px-3 py-1.5 border border-hairline hover:border-ion font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted hover:text-content flex items-center gap-1.5 transition-colors rounded"
            >
              <RefreshCw className={`w-3 h-3 ${checking ? "animate-spin text-ion" : ""}`} />
              <span>PING API</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline bg-raised/70 rounded-lg font-mono">
            <div className="p-4">
              <div className="text-[9px] tracking-[0.22em] text-content-muted uppercase">STATUS</div>
              <div
                className={`text-sm font-bold mt-1 ${
                  health?.status === "healthy" ? "text-teal" : "text-rose"
                }`}
              >
                {checking ? "CHECKING..." : health ? health.status.toUpperCase() : "UNREACHABLE"}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[9px] tracking-[0.22em] text-content-muted uppercase">LATENCY</div>
              <div className="text-sm font-bold text-content mt-1 tabular-nums">
                {health ? `${health.latencyMs} ms` : "—"}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[9px] tracking-[0.22em] text-content-muted uppercase">ENDPOINT</div>
              <div className="text-[11px] text-content-muted mt-1 truncate">{API_BASE}</div>
            </div>
          </div>

          {healthError && (
            <div role="alert" className="text-xs font-mono text-rose flex items-center justify-between pt-1">
              <span>{healthError}</span>
              <button
                onClick={checkBackendHealth}
                className="underline hover:text-ion transition-colors"
              >
                Retry ping
              </button>
            </div>
          )}
        </div>
      </AnimatedItem>

      {/* ML Pipeline Defaults */}
      <AnimatedItem>
        <form
          onSubmit={handleSave}
          className="glass-panel rounded-xl p-6 space-y-6"
        >
          <div className="font-mono text-[10px] tracking-[0.26em] uppercase text-rose pb-3 border-b border-hairline">
            DEFAULT UNSUPERVISED PIPELINE PREFERENCES
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <label
                htmlFor="pref-algo"
                className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
              >
                Clustering Method
              </label>
              <select
                id="pref-algo"
                value={prefs.defaultAlgorithm}
                onChange={(e) => setPrefs({ ...prefs, defaultAlgorithm: e.target.value })}
                className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content focus:outline-none focus:border-ion"
              >
                <option value="hdbscan">HDBSCAN</option>
                <option value="kmeans">K-Means</option>
                <option value="dbscan">DBSCAN</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="pref-extractor"
                className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
              >
                Vector Representation
              </label>
              <select
                id="pref-extractor"
                value={prefs.defaultExtractor}
                onChange={(e) => setPrefs({ ...prefs, defaultExtractor: e.target.value })}
                className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content focus:outline-none focus:border-ion"
              >
                <option value="embeddings">Sentence Transformers</option>
                <option value="tfidf">TF-IDF Vectorizer</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="pref-reducer"
                className="block font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted mb-2"
              >
                Manifold Projection
              </label>
              <select
                id="pref-reducer"
                value={prefs.defaultReducer}
                onChange={(e) => setPrefs({ ...prefs, defaultReducer: e.target.value })}
                className="w-full bg-raised border border-hairline rounded px-3 py-2 font-mono text-xs text-content focus:outline-none focus:border-ion"
              >
                <option value="umap">UMAP</option>
                <option value="pca">PCA</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={prefs.prefer3D}
              onChange={(e) => setPrefs({ ...prefs, prefer3D: e.target.checked })}
              className="w-4 h-4 accent-ion"
            />
            <span className="font-mono text-xs text-content-muted">
              ENABLE 3D WEBGL FORCE & MANIFOLD RENDERING BY DEFAULT (2D SVG FALLBACK ALWAYS AVAILABLE)
            </span>
          </label>

          <div className="flex items-center justify-between pt-2">
            {savedToast ? (
              <span className="font-mono text-xs text-teal flex items-center gap-1.5">
                <CheckCircle className="w-4 h-4" />
                PREFERENCES SAVED LOCALLY
              </span>
            ) : (
              <span />
            )}

            <button
              type="submit"
              className="px-6 py-2.5 bg-ion hover:bg-ion-light text-base font-mono font-bold text-[11px] tracking-[0.22em] uppercase flex items-center gap-2 transition-colors rounded shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              <span>SAVE PREFERENCES</span>
            </button>
          </div>
        </form>
      </AnimatedItem>

      {/* Security & Data Governance */}
      <AnimatedItem>
        <div className="glass-panel rounded-xl p-6 space-y-3">
          <div className="font-mono text-[10px] tracking-[0.26em] uppercase text-content-muted flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-ion" />
            <span>PRIVACY & GOVERNANCE</span>
          </div>
          <p className="text-xs text-content-muted leading-relaxed">
            All clustering, embedding generation, and graph computations execute locally on your
            configured FastAPI backend with zero reliance on paid external LLM APIs. Uploaded datasets
            can be permanently deleted with cascading removal from the Dataset Management workspace.
          </p>
        </div>
      </AnimatedItem>
    </PageTransition>
  );
}
