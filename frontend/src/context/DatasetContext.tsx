"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { api, API_BASE } from "@/lib/api";
import { Dataset, LiveSyncStatus } from "@/types";

interface DatasetContextValue {
  datasets: Dataset[];
  selectedDatasetId: number | null;
  selectedDataset: Dataset | undefined;
  setSelectedDatasetId: (id: number | null) => void;
  refreshDatasets: (selectLatest?: boolean, silent?: boolean) => Promise<void>;
  loadingDatasets: boolean;
  datasetError: string | null;
  liveStatus: LiveSyncStatus | null;
  liveVersion: number;
  syncingNow: boolean;
  triggerSyncNow: () => Promise<void>;
}

const DatasetContext = createContext<DatasetContextValue | undefined>(undefined);

export function DatasetProvider({ children }: { children: React.ReactNode }) {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<number | null>(null);
  const [loadingDatasets, setLoadingDatasets] = useState(true);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveSyncStatus | null>(null);
  const [liveVersion, setLiveVersion] = useState(0);
  const [syncingNow, setSyncingNow] = useState(false);

  const lastSeenBackendVersionRef = useRef<number | null>(null);

  const refreshDatasets = useCallback(async (selectLatest = false, silent = false) => {
    try {
      if (!silent) setLoadingDatasets(true);
      setDatasetError(null);
      const data = await api.getDatasets();
      setDatasets(data);
      if (data.length > 0) {
        setSelectedDatasetId((prev) => {
          if (selectLatest) return data[0].id;
          if (prev !== null && data.some((d) => d.id === prev)) return prev;
          return data[0].id;
        });
      } else {
        setSelectedDatasetId(null);
      }
    } catch (err: any) {
      console.error("Failed to load datasets:", err);
      setDatasetError(err?.message || "Unable to reach backend dataset service.");
    } finally {
      if (!silent) setLoadingDatasets(false);
    }
  }, []);

  const applySyncSnapshot = useCallback(
    (snap: LiveSyncStatus) => {
      setLiveStatus(snap);
      const prevVer = lastSeenBackendVersionRef.current;
      if (prevVer === null) {
        lastSeenBackendVersionRef.current = snap.version;
        return;
      }
      if (snap.version > prevVer) {
        lastSeenBackendVersionRef.current = snap.version;
        setLiveVersion((v) => v + 1);
        refreshDatasets(false, true);
      }
    },
    [refreshDatasets]
  );

  const triggerSyncNow = useCallback(async () => {
    try {
      setSyncingNow(true);
      const activeIsReal =
        datasets.find((d) => d.id === selectedDatasetId)?.is_synthetic === false;
      const snap = await api.syncNow(activeIsReal && selectedDatasetId ? selectedDatasetId : undefined);
      applySyncSnapshot(snap);
    } catch (err) {
      console.error("Manual live sync failed:", err);
    } finally {
      setSyncingNow(false);
    }
  }, [datasets, selectedDatasetId, applySyncSnapshot]);

  useEffect(() => {
    refreshDatasets();
  }, [refreshDatasets]);

  // Subscribe to backend SSE stream + periodic status check for instant YC live reflection
  useEffect(() => {
    let closed = false;
    let es: EventSource | null = null;

    api
      .getLiveStatus()
      .then((snap) => {
        if (!closed) applySyncSnapshot(snap);
      })
      .catch(() => {});

    if (typeof EventSource !== "undefined") {
      try {
        es = new EventSource(`${API_BASE}/datasets/live-stream`);
        es.onmessage = (ev) => {
          if (closed || !ev.data) return;
          try {
            const snap = JSON.parse(ev.data) as LiveSyncStatus;
            applySyncSnapshot(snap);
          } catch {
            // ignore keepalive/malformed frames
          }
        };
      } catch {
        // fallback polling below covers non-SSE environments
      }
    }

    const pollId = setInterval(() => {
      if (closed) return;
      api
        .getLiveStatus()
        .then((snap) => {
          if (!closed) applySyncSnapshot(snap);
        })
        .catch(() => {});
    }, 20000);

    return () => {
      closed = true;
      clearInterval(pollId);
      if (es) es.close();
    };
  }, [applySyncSnapshot]);

  const selectedDataset = datasets.find((d) => d.id === selectedDatasetId);

  return (
    <DatasetContext.Provider
      value={{
        datasets,
        selectedDatasetId,
        selectedDataset,
        setSelectedDatasetId,
        refreshDatasets,
        loadingDatasets,
        datasetError,
        liveStatus,
        liveVersion,
        syncingNow,
        triggerSyncNow,
      }}
    >
      {children}
    </DatasetContext.Provider>
  );
}

export function useDataset() {
  const ctx = useContext(DatasetContext);
  if (!ctx) {
    throw new Error("useDataset must be used within a DatasetProvider");
  }
  return ctx;
}
