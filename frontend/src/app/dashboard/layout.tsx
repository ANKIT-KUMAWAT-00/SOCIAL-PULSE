"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
        className={`fixed lg:static inset-y-0 left-0 flex flex-col border-r border-hairline bg-surface/95 backdrop-blur-md transition-all duration-300 z-50 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${collapsed ? "lg:w-16" : "w-64"}`}
      >
        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-hairline">
          <Link href="/" className="flex items-center gap-2 overflow-hidden">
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
            className="lg:hidden w-6 h-6 text-content-muted hover:text-content flex items-center justify-center"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Global Dataset Selector Pill */}
        {!collapsed && (
          <div className="p-3 border-b border-hairline bg-base/50">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-mono text-[9px] tracking-[0.2em] uppercase text-content-muted flex items-center gap-1.5">
                <FolderOpen className="w-3 h-3 text-ion" />
                ACTIVE DATASET
              </span>
              <button
                onClick={() => refreshDatasets()}
                disabled={loadingDatasets}
                title="Refresh dataset list"
                aria-label="Refresh dataset list"
                className="text-content-muted hover:text-ion transition-colors p-0.5"
              >
                <RefreshCw
                  className={`w-3 h-3 ${loadingDatasets ? "animate-spin text-ion" : ""}`}
                />
              </button>
            </div>
            <select
              value={selectedDatasetId ?? ""}
              onChange={(e) => {
                const val = e.target.value ? Number(e.target.value) : null;
                setSelectedDatasetId(val);
              }}
              className="w-full bg-surface border border-hairline text-content text-xs font-mono px-2 py-1.5 rounded focus:outline-none focus:border-ion truncate"
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id} className="bg-surface text-content">
                  {ds.name} ({ds.num_posts}p)
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Navigation Items */}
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
                className={`flex items-center gap-3 px-3 py-2 border transition-all rounded ${
                  isActive
                    ? "border-ion/50 bg-raised text-content shadow-sm"
                    : "border-transparent text-content-muted hover:text-content hover:bg-surface-raised/40 hover:border-hairline"
                }`}
                title={collapsed ? item.label : undefined}
              >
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
                        isActive ? "text-rose" : "text-content-muted/60"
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

        {/* Engine Status Footer */}
        <div className="p-4 border-t border-hairline bg-surface">
          {!collapsed ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.2em] uppercase text-ion">
                <span className="w-1.5 h-1.5 rounded-full bg-teal animate-pulse" />
                <span>ENGINE ONLINE</span>
              </div>
              <div className="font-mono text-[9px] tracking-[0.16em] text-content-muted uppercase">
                FASTAPI • UMAP • LOUVAIN
              </div>
            </div>
          ) : (
            <div
              className="w-1.5 h-1.5 rounded-full bg-teal mx-auto"
              title="Backend Online"
            />
          )}
        </div>
      </aside>

      {/* Main Analytical Shell */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-base">
        {/* Top Bar */}
        <header className="h-16 border-b border-hairline bg-surface/80 backdrop-blur-md px-6 flex items-center justify-between z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 border border-hairline text-content-muted hover:text-content rounded"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <span className="font-mono text-[10px] tracking-[0.25em] uppercase text-content-muted hidden sm:inline">
              DATASET //
            </span>
            <span className="font-mono text-xs text-content truncate max-w-[200px] sm:max-w-xs font-medium">
              {selectedDataset?.name || "LOADING..."}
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

          {/* Right Quick Jump & Profile */}
          <div className="flex items-center gap-4">
            <form onSubmit={handleQuickJump} className="relative hidden sm:block">
              <Search className="w-3.5 h-3.5 text-content-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="JUMP TO VIEW..."
                value={quickJump}
                onChange={(e) => setQuickJump(e.target.value)}
                className="bg-raised border border-hairline pl-8 pr-3 py-1.5 font-mono text-[10px] tracking-[0.15em] text-content placeholder-content-muted/60 focus:outline-none focus:border-ion w-48 transition-colors rounded"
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

        {/* Main Scrollable Viewport */}
        <main className="flex-1 overflow-y-auto p-6 md:p-8 bg-base">{children}</main>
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
