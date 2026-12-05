"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from "framer-motion";
import {
  LayoutDashboard,
  Layers,
  Users,
  Network,
  Grid3X3,
  TrendingUp,
  FlaskConical,
  Database,
  Award,
  GitCompare,
  FileText,
  Settings,
  ChevronLeft,
  ChevronRight,
  Search,
  RefreshCw,
  FolderOpen,
  Menu,
  X,
} from "lucide-react";
import { DatasetProvider, useDataset } from "@/context/DatasetContext";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", code: "01", icon: LayoutDashboard },
  { href: "/dashboard/topics", label: "Topic Explorer", code: "02", icon: Layers },
  { href: "/dashboard/communities", label: "Community Explorer", code: "03", icon: Users },
  { href: "/dashboard/network", label: "Network Graph", code: "04", icon: Network },
  { href: "/dashboard/cluster-analysis", label: "Cluster Analysis", code: "05", icon: GitCompare },
  { href: "/dashboard/matrix", label: "Affinity Matrix", code: "06", icon: Grid3X3 },
  { href: "/dashboard/trending", label: "Trending Topics", code: "07", icon: TrendingUp },
  { href: "/dashboard/datasets", label: "Dataset Management", code: "08", icon: Database },
  { href: "/dashboard/experiments", label: "ML Experiments", code: "09", icon: FlaskConical },
  { href: "/dashboard/reports", label: "Reports", code: "10", icon: FileText },
  { href: "/dashboard/settings", label: "Settings", code: "11", icon: Settings },
  { href: "/dashboard/team", label: "Team & Docs", code: "12", icon: Award },
];

function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const shouldReduceMotion = useReducedMotion();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickJump, setQuickJump] = useState("");
  const {
    datasets,
    selectedDatasetId,
    selectedDataset,
    setSelectedDatasetId,
    refreshDatasets,
    loadingDatasets,
    datasetError,
    liveStatus,
    syncingNow,
    triggerSyncNow,
  } = useDataset();

  const handleQuickJump = (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickJump.trim().toLowerCase();
    if (!q) return;
    const match = NAV_ITEMS.find(
      (item) =>
        item.label.toLowerCase().includes(q) || item.href.toLowerCase().includes(q)
    );
    if (match) {
      router.push(match.href);
      setQuickJump("");
    }
  };

  return (
    <div className="flex h-screen bg-base text-content overflow-hidden font-sans">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-base/80 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Architectural Sidebar */}
      <aside
        aria-label="Dashboard Navigation"
        className={`fixed lg:static inset-y-0 left-0 flex flex-col border-r border-hairline bg-surface/95 backdrop-blur-md transition-all duration-300 z-50 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${collapsed ? "lg:w-16" : "w-64"}`}
      >
        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-hairline">
          <Link href="/" className="flex items-center gap-2 overflow-hidden rounded">
            {!collapsed ? (
              <div className="leading-none">
                <div className="font-display font-bold text-xs tracking-[0.2em]">
                  <span className="text-ion">SOCIAL</span>
                  <span className="text-rose">PULSE</span>
                </div>
                <span className="block font-mono text-[8px] text-content-muted uppercase tracking-[0.34em] mt-1">
                  INTELLIGENCE
                </span>
              </div>
            ) : (
              <div className="font-display font-bold text-xs tracking-widest mx-auto">
                <span className="text-ion">S</span>
                <span className="text-rose">P</span>
              </div>
            )}
          </Link>

          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:flex w-6 h-6 border border-hairline hover:border-ion text-content-muted hover:text-content items-center justify-center transition-colors rounded"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden w-6 h-6 text-content-muted hover:text-content flex items-center justify-center rounded"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Global Dataset Selector Pill */}
        {!collapsed && (
          <div className="p-3 border-b border-hairline bg-base/50">
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="global-dataset-select"
                className="font-mono text-[9px] tracking-[0.2em] uppercase text-content-muted flex items-center gap-1.5"
              >
                <FolderOpen className="w-3 h-3 text-ion" />
                ACTIVE DATASET
              </label>
              <button
                onClick={() => refreshDatasets()}
                disabled={loadingDatasets}
                title="Refresh dataset list"
                aria-label="Refresh dataset list"
                className="text-content-muted hover:text-ion transition-colors p-0.5 rounded"
              >
                <RefreshCw
                  className={`w-3 h-3 ${loadingDatasets ? "animate-spin text-ion" : ""}`}
                />
              </button>
            </div>
            <select
              id="global-dataset-select"
              value={selectedDatasetId ?? ""}
              onChange={(e) => {
                const val = e.target.value ? Number(e.target.value) : null;
                setSelectedDatasetId(val);
              }}
              className="w-full bg-surface border border-hairline text-content text-xs font-mono px-2 py-1.5 rounded focus:outline-none focus:border-ion truncate"
            >
              {datasets.length === 0 ? (
                <option value="" className="bg-surface text-content-muted">
                  {loadingDatasets ? "Loading..." : datasetError ? "API Offline" : "No datasets"}
                </option>
              ) : (
                datasets.map((ds) => (
                  <option key={ds.id} value={ds.id} className="bg-surface text-content">
                    {ds.name} ({ds.num_posts}p)
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        {/* Navigation Items with Shared-Layout Active Indicator */}
        <LayoutGroup id="dashboard-sidebar-nav">
          <nav className="flex-1 overflow-y-auto p-2 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex items-center gap-3 px-3 py-2 border transition-colors rounded ${
                    isActive
                      ? "border-ion/50 text-content"
                      : "border-transparent text-content-muted hover:text-content hover:bg-raised/40 hover:border-hairline"
                  }`}
                  title={collapsed ? item.label : undefined}
                >
                  {isActive && (
                    <motion.div
                      layoutId={shouldReduceMotion ? undefined : "activeNavBg"}
                      transition={{ type: "spring", stiffness: 360, damping: 32 }}
                      className="absolute inset-0 bg-raised rounded -z-10 shadow-sm"
                    />
                  )}
                  <Icon
                    className={`w-4 h-4 min-w-4 ${
                      isActive ? "text-ion" : "text-content-muted"
                    }`}
                  />
                  {!collapsed && (
                    <div className="flex items-center justify-between w-full">
                      <span className="font-mono text-[11px] tracking-[0.12em] uppercase">
                        {item.label}
                      </span>
                      <span
                        className={`font-mono text-[9px] ${
                          isActive ? "text-rose" : "text-content-muted/70"
                        }`}
                      >
                        {item.code}
                      </span>
                    </div>
                  )}
                </Link>
              );
            })}
          </nav>
        </LayoutGroup>

        {/* Engine Status Footer */}
        <div className="p-4 border-t border-hairline bg-surface">
          {!collapsed ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.2em] uppercase text-ion">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    datasetError ? "bg-rose" : "bg-teal animate-pulse"
                  }`}
                />
                <span>{datasetError ? "ENGINE OFFLINE" : "ENGINE ONLINE"}</span>
              </div>
              <div className="font-mono text-[9px] tracking-[0.16em] text-content-muted uppercase">
                FASTAPI • UMAP • LOUVAIN
              </div>
            </div>
          ) : (
            <div
              className={`w-1.5 h-1.5 rounded-full mx-auto ${
                datasetError ? "bg-rose" : "bg-teal"
              }`}
              title={datasetError ? "Backend Offline" : "Backend Online"}
            />
          )}
        </div>
      </aside>

      {/* Main Analytical Shell */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-base">
        {/* Top Bar */}
        <header className="h-16 border-b border-hairline bg-surface/80 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 border border-hairline text-content-muted hover:text-content rounded"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <span className="font-mono text-[10px] tracking-[0.25em] uppercase text-content-muted hidden sm:inline">
              DATASET //
            </span>
            <span className="font-mono text-xs text-content truncate max-w-[160px] sm:max-w-xs font-medium">
              {selectedDataset?.name || (loadingDatasets ? "LOADING..." : datasetError ? "API OFFLINE" : "NO DATASET")}
            </span>
            {selectedDataset && (
              <span
                className={`hidden md:inline-block font-mono text-[9px] tracking-[0.2em] uppercase px-2 py-0.5 border rounded ${
                  selectedDataset.is_synthetic
                    ? "border-rose/40 text-rose bg-rose/5"
                    : "border-ion/40 text-ion bg-ion/5"
                }`}
              >
                {selectedDataset.is_synthetic ? "SYNTHETIC" : "REAL DATA"}
              </span>
            )}
          </div>

          {/* Right Live Sync, Quick Jump & Profile */}
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 border border-hairline bg-raised/70 rounded-lg font-mono text-[10px]">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  syncingNow || liveStatus?.status === "syncing"
                    ? "bg-amber animate-ping"
                    : datasetError
                    ? "bg-rose"
                    : "bg-teal animate-pulse"
                }`}
              />
              <span className="text-teal uppercase tracking-[0.16em]">
                {syncingNow || liveStatus?.status === "syncing"
                  ? "SYNCING YC..."
                  : "YC LIVE SYNC"}
              </span>
              {liveStatus?.last_new_posts ? (
                <span className="text-ion">+{liveStatus.last_new_posts} new</span>
              ) : null}
              <button
                type="button"
                onClick={() => triggerSyncNow()}
                disabled={syncingNow || liveStatus?.status === "syncing"}
                title={
                  liveStatus?.last_synced_at
                    ? `Last synced: ${new Date(liveStatus.last_synced_at).toLocaleTimeString()}`
                    : "Sync latest Y Combinator stories now"
                }
                className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-ion/40 text-ion hover:bg-ion hover:text-base disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-2.5 h-2.5 ${
                    syncingNow || liveStatus?.status === "syncing" ? "animate-spin" : ""
                  }`}
                />
                <span>SYNC</span>
              </button>
            </div>

            <form onSubmit={handleQuickJump} className="relative hidden sm:block">
              <Search className="w-3.5 h-3.5 text-content-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Quick jump to dashboard view"
                placeholder="JUMP TO VIEW..."
                value={quickJump}
                onChange={(e) => setQuickJump(e.target.value)}
                className="bg-raised border border-hairline pl-8 pr-3 py-1.5 font-mono text-[10px] tracking-[0.15em] text-content placeholder-content-muted/70 focus:outline-none focus:border-ion w-48 transition-colors rounded"
              />
            </form>

            <div className="flex items-center gap-3 pl-4 border-l border-hairline">
              <div className="w-7 h-7 border border-ion/60 rounded flex items-center justify-center font-mono text-[10px] font-bold text-ion bg-ion/10">
                SP
              </div>
              <div className="hidden md:block leading-tight">
                <div className="font-mono text-[10px] tracking-[0.15em] uppercase text-content">
                  SURYA / ANKIT / BHAVYA
                </div>
                <div className="font-mono text-[9px] tracking-[0.2em] text-content-muted uppercase">
                  RESEARCH TEAM
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Main Scrollable Viewport with Shared Route Transitions */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 bg-base">
          <AnimatePresence mode="wait">
            <motion.div
              key={pathname}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="h-full"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DatasetProvider>
      <DashboardShell>{children}</DashboardShell>
    </DatasetProvider>
  );
}
