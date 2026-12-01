"use client";

import React from "react";
import { AlertCircle, Inbox, RefreshCw } from "lucide-react";

export function LoadingState({ label = "CALIBRATING ANALYTICAL TELEMETRY..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="h-full min-h-[360px] flex flex-col items-center justify-center space-y-4 py-20"
    >
      <div className="w-8 h-8 border-2 border-ion border-t-transparent rounded-full animate-spin" />
      <p className="font-mono text-xs tracking-[0.22em] uppercase text-content-muted text-center">
        {label}
      </p>
    </div>
  );
}

export function OfflineState({
  title = "API CONNECTION OFFLINE",
  message,
  onRetry,
}: {
  title?: string;
  message?: string | null;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="glass-panel rounded-xl p-8 border-rose/35 text-center max-w-xl mx-auto my-12"
    >
      <AlertCircle className="w-7 h-7 text-rose mx-auto mb-3" />
      <h2 className="font-display text-sm tracking-[0.15em] uppercase text-content">
        {title}
      </h2>
      <p className="text-xs text-content-muted mt-2 mb-6 leading-relaxed">
        {message || "The backend service is unreachable or returned an unexpected error."}
      </p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-5 py-2 border border-ion text-ion hover:bg-ion hover:text-base font-mono text-xs tracking-[0.2em] uppercase transition-colors rounded"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>RETRY CONNECTION</span>
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title = "NO DATA AVAILABLE",
  message = "Select or ingest a dataset to inspect analytical telemetry.",
  action,
}: {
  title?: string;
  message?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="glass-panel rounded-xl p-10 text-center max-w-xl mx-auto my-10">
      <Inbox className="w-7 h-7 text-content-muted mx-auto mb-3" />
      <h2 className="font-display text-sm tracking-[0.15em] uppercase text-content">
        {title}
      </h2>
      <p className="text-xs text-content-muted mt-2 mb-5 leading-relaxed">{message}</p>
      {action}
    </div>
  );
}
