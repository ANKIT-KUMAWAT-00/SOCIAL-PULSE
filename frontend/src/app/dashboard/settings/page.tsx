"use client";

import React, { useState, useEffect } from "react";
import { Settings, Activity, ShieldCheck, Save, RefreshCw, CheckCircle } from "lucide-react";
import { api, API_BASE } from "@/lib/api";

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
    service: string;
    timestamp: string;
    latencyMs: number;
  } | null>(null);
  const [checking, setChecking] = useState(false);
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
      const t0 = performance.now();
      const res = await api.getHealth();
      const latency = Math.round(performance.now() - t0);
      setHealth({ ...res, latencyMs: latency });
    } catch {
      setHealth(null);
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
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="pb-6 border-b border-white/15">
        <div className="font-mono text-[10px] tracking-[0.34em] text-[#56B4F9] uppercase mb-2">
          11 // SYSTEM CONFIGURATION
        </div>
        <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-white flex items-center gap-3">
          <Settings className="w-6 h-6 text-[#56B4F9]" />
          <span>SETTINGS & DIAGNOSTICS</span>
        </h1>
        <p className="text-xs text-zinc-400 mt-1.5 font-mono">
          ML ENGINE DEFAULTS, FASTAPI CONNECTION TELEMETRY & DATA PRIVACY CONTROLS
        </p>
      </div>

      {/* Live Backend Diagnostics */}
      <div className="border border-white/15 bg-[#050608] p-6 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="font-mono text-[10px] tracking-[0.26em] uppercase text-[#56B4F9] flex items-center gap-2">
            <Activity className="w-3.5 h-3.5" />
            <span>BACKEND HEALTH TELEMETRY</span>
          </div>
          <button
            onClick={checkBackendHealth}
            className="px-3 py-1.5 border border-white/15 hover:border-[#56B4F9] font-mono text-[10px] tracking-[0.2em] uppercase text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3 h-3 ${checking ? "animate-spin text-[#56B4F9]" : ""}`} />
            <span>PING API</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 border border-white/10 divide-y sm:divide-y-0 sm:divide-x divide-white/10 bg-black font-mono">
          <div className="p-4">
            <div className="text-[9px] tracking-[0.22em] text-zinc-500 uppercase">STATUS</div>
            <div
              className={`text-sm font-bold mt-1 ${
                health?.status === "healthy" ? "text-[#56B4F9]" : "text-[#FF2E93]"
              }`}
            >
              {health ? health.status.toUpperCase() : "UNREACHABLE"}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[9px] tracking-[0.22em] text-zinc-500 uppercase">LATENCY</div>
            <div className="text-sm font-bold text-white mt-1 tabular-nums">
              {health ? `${health.latencyMs} ms` : "—"}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[9px] tracking-[0.22em] text-zinc-500 uppercase">ENDPOINT</div>
            <div className="text-[11px] text-zinc-300 mt-1 truncate">{API_BASE}</div>
          </div>
        </div>
      </div>

      {/* ML Pipeline Defaults */}
      <form
        onSubmit={handleSave}
        className="border border-white/15 bg-[#050608] p-6 space-y-6"
      >
        <div className="font-mono text-[10px] tracking-[0.26em] uppercase text-[#FF2E93] pb-3 border-b border-white/10">
          DEFAULT UNSUPERVISED PIPELINE PREFERENCES
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div>
            <label className="block font-mono text-[10px] tracking-[0.2em] uppercase text-zinc-400 mb-2">
              Clustering Method
            </label>
            <select
              value={prefs.defaultAlgorithm}
              onChange={(e) => setPrefs({ ...prefs, defaultAlgorithm: e.target.value })}
              className="w-full bg-black border border-white/15 px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-[#56B4F9]"
            >
              <option value="hdbscan">HDBSCAN</option>
              <option value="kmeans">K-Means</option>
              <option value="dbscan">DBSCAN</option>
            </select>
          </div>

          <div>
            <label className="block font-mono text-[10px] tracking-[0.2em] uppercase text-zinc-400 mb-2">
              Vector Representation
            </label>
            <select
              value={prefs.defaultExtractor}
              onChange={(e) => setPrefs({ ...prefs, defaultExtractor: e.target.value })}
              className="w-full bg-black border border-white/15 px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-[#56B4F9]"
            >
              <option value="embeddings">Sentence Transformers</option>
              <option value="tfidf">TF-IDF Vectorizer</option>
            </select>
          </div>

          <div>
            <label className="block font-mono text-[10px] tracking-[0.2em] uppercase text-zinc-400 mb-2">
              Manifold Projection
            </label>
            <select
              value={prefs.defaultReducer}
              onChange={(e) => setPrefs({ ...prefs, defaultReducer: e.target.value })}
              className="w-full bg-black border border-white/15 px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-[#56B4F9]"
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
            className="w-4 h-4 accent-[#56B4F9]"
          />
          <span className="font-mono text-xs text-zinc-300">
            ENABLE 3D WEBGL FORCE & MANIFOLD RENDERING BY DEFAULT (2D SVG FALLBACK ALWAYS AVAILABLE)
          </span>
        </label>

        <div className="flex items-center justify-between pt-2">
          {savedToast ? (
            <span className="font-mono text-xs text-[#56B4F9] flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4" />
              PREFERENCES SAVED LOCALLY
            </span>
          ) : (
            <span />
          )}

          <button
            type="submit"
            className="px-6 py-2.5 bg-[#56B4F9] hover:bg-[#7CC8FF] text-black font-mono font-bold text-[11px] tracking-[0.22em] uppercase flex items-center gap-2 transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>SAVE PREFERENCES</span>
          </button>
        </div>
      </form>

      {/* Security & Data Governance */}
      <div className="border border-white/15 bg-[#050608] p-6 space-y-3">
        <div className="font-mono text-[10px] tracking-[0.26em] uppercase text-zinc-400 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#56B4F9]" />
          <span>PRIVACY & GOVERNANCE</span>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          All clustering, embedding generation, and graph computations execute locally on your
          configured FastAPI backend with zero reliance on paid external LLM APIs. Uploaded datasets
          can be permanently deleted with cascading removal from the Dataset Management workspace.
        </p>
      </div>
    </div>
  );
}
