"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, X, ArrowUpRight, Sparkles, Layers, Network } from "lucide-react";
import { TiltCard } from "@/components/ui/TiltCard";

const HeroSphere = dynamic(
  () => import("@/components/3d/HeroSphere").then((mod) => mod.HeroSphere),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center font-mono text-[10px] tracking-[0.35em] text-content-muted uppercase">
        CALIBRATING 3D TOPOLOGY...
      </div>
    ),
  }
);

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      setScrollY(window.scrollY);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div className="relative min-h-screen bg-base text-content overflow-x-hidden font-sans">
      {/* Architectural Navigation Top Bar */}
      <header className="relative z-40 border-b border-hairline bg-surface/90 backdrop-blur-md">
        <div className="max-w-[1400px] mx-auto px-6 sm:px-10 h-16 flex items-center justify-between">
          {/* Brand Mark & Menu Trigger */}
          <div className="flex items-center gap-5">
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Toggle navigation menu"
              className="w-8 h-8 flex flex-col justify-center gap-1.5 group focus:outline-none"
            >
              <span className="w-5 h-[1.5px] bg-content-muted group-hover:bg-ion transition-colors" />
              <span className="w-3.5 h-[1.5px] bg-content-muted/80 group-hover:w-5 group-hover:bg-rose transition-all" />
            </button>

            <Link
              href="/"
              className="font-mono text-[11px] tracking-[0.36em] text-content uppercase transition-colors"
            >
              SOCIAL<span className="text-ion">PULSE</span>
            </Link>
          </div>

          {/* Minimal Uppercase Links */}
          <nav className="hidden md:flex items-center gap-8 text-[10px] font-mono tracking-[0.28em] uppercase text-content-muted">
            <Link href="/dashboard" className="hover:text-ion transition-colors">
              OVERVIEW
            </Link>
            <Link href="#pipelines" className="hover:text-content transition-colors">
              PIPELINES
            </Link>
            <Link href="/dashboard/network" className="hover:text-teal transition-colors">
              3D NETWORK
            </Link>
            <Link href="/dashboard/matrix" className="hover:text-rose transition-colors">
              MATRIX
            </Link>
            <Link href="#team" className="hover:text-content transition-colors">
              TEAM
            </Link>
          </nav>
        </div>
      </header>

      {/* Slide-down Minimalist Navigation Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-base/95 backdrop-blur-md flex flex-col justify-between p-8 sm:p-14"
          >
            <div className="flex items-center justify-between border-b border-hairline pb-6">
              <span className="font-mono text-xs tracking-[0.36em] uppercase text-content-muted">
                NAVIGATION // SOCIALPULSE
              </span>
              <button
                onClick={() => setMenuOpen(false)}
                className="w-10 h-10 rounded-full border border-hairline hover:border-rose flex items-center justify-center text-content-muted hover:text-content transition-colors"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto w-full">
              {[
                { num: "01", label: "COMMAND OVERVIEW", href: "/dashboard", accent: "text-ion" },
                { num: "02", label: "TOPIC EXPLORER", href: "/dashboard/topics", accent: "text-rose" },
                { num: "03", label: "COMMUNITY GRAPH", href: "/dashboard/communities", accent: "text-teal" },
                { num: "04", label: "3D NETWORK CANVAS", href: "/dashboard/network", accent: "text-amber" },
                { num: "05", label: "AFFINITY MATRIX", href: "/dashboard/matrix", accent: "text-violet" },
                { num: "06", label: "ML EXPERIMENTS LAB", href: "/dashboard/experiments", accent: "text-lime" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="p-6 bg-surface border border-hairline hover:border-ion/50 transition-all rounded-xl group flex items-center justify-between"
                >
                  <div>
                    <div className="font-mono text-xs text-content-muted mb-1">{item.num}</div>
                    <div className="font-display text-sm tracking-wider uppercase text-content group-hover:text-ion transition-colors">
                      {item.label}
                    </div>
                  </div>
                  <ArrowUpRight className="w-5 h-5 text-content-muted group-hover:text-ion transition-colors" />
                </Link>
              ))}
            </div>

            <div className="font-mono text-[10px] tracking-[0.24em] text-content-muted text-center uppercase">
              SOCIALPULSE INTELLIGENCE SYSTEM
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hero Section with Scroll-Driven Camera & Sphere Parallax */}
      <section className="relative min-h-[92vh] flex items-center max-w-[1400px] mx-auto px-6 sm:px-10 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center w-full">
          {/* Left Hero Narrative */}
          <div className="lg:col-span-6 space-y-8 z-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface border border-hairline text-ion font-mono text-[10px] tracking-[0.22em] uppercase shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-teal animate-pulse" />
              <span>UNSUPERVISED GRAPH INTELLIGENCE</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl tracking-tight uppercase leading-[1.05] text-content">
              DISCOVER THE CONVERSATIONS. <br />
              <span className="text-ion">REVEAL THE COMMUNITIES.</span>
            </h1>

            <p className="text-sm sm:text-base text-content-muted leading-relaxed max-w-xl">
              SocialPulse unites semantic NLP embedding discovery with topological graph theory to map
              unstructured social discourse into actionable 3D community manifolds.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/dashboard"
                className="px-6 py-3.5 bg-ion text-base font-mono text-xs tracking-[0.2em] uppercase font-semibold flex items-center gap-2 rounded shadow-glass hover:bg-ion-light transition-colors"
              >
                <span>ENTER COMMAND CENTER</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/dashboard/network"
                className="px-6 py-3.5 bg-surface border border-hairline hover:border-ion text-content font-mono text-xs tracking-[0.2em] uppercase flex items-center gap-2 rounded transition-colors"
              >
                <span>EXPLORE 3D GRAPH</span>
              </Link>
            </div>

            {/* Quick Metrics Strip */}
            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-hairline font-mono">
              <div>
                <div className="text-[9px] tracking-wider text-content-muted uppercase">TOPICS DISCOVERED</div>
                <div className="text-xl font-bold text-content mt-0.5">5-8</div>
                <div className="text-[8px] text-content-muted/60">HDBSCAN LEAF</div>
              </div>
              <div>
                <div className="text-[9px] tracking-wider text-content-muted uppercase">GRAPH ACCURACY</div>
                <div className="text-xl font-bold text-teal mt-0.5">0.42+</div>
                <div className="text-[8px] text-content-muted/60">MODULARITY Q</div>
              </div>
              <div>
                <div className="text-[9px] tracking-wider text-content-muted uppercase">FRAME BUDGET</div>
                <div className="text-xl font-bold text-ion mt-0.5">60 FPS</div>
                <div className="text-[8px] text-content-muted/60">INSTANCED GL</div>
              </div>
            </div>
          </div>

          {/* Right Hero 3D Scene with Scroll-Driven Perspective Shift */}
          <div
            className="lg:col-span-6 h-[480px] sm:h-[600px] relative transition-transform duration-300"
            style={{
              transform: `translateY(${Math.min(scrollY * 0.15, 80)}px) scale(${Math.max(0.92, 1 - scrollY * 0.0003)})`,
            }}
          >
            <HeroSphere />
          </div>
        </div>
      </section>

      {/* Dual Pipeline Architecture Section */}
      <section id="pipelines" className="max-w-[1400px] mx-auto px-6 sm:px-10 py-24 border-t border-hairline">
        <div className="mb-14">
          <div className="font-mono text-[10px] tracking-[0.32em] text-ion uppercase mb-2">
            METHODOLOGY // TWO COMPLEMENTARY VECTORS
          </div>
          <h2 className="font-display text-2xl sm:text-3xl tracking-tight uppercase text-content">
            DUAL-PIPELINE ARCHITECTURE
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Pipeline A: Topic Discovery */}
          <TiltCard className="p-8 sm:p-10 space-y-6 bg-surface/90">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] tracking-[0.3em] text-ion uppercase flex items-center gap-2">
                <Layers className="w-4 h-4 text-ion" />
                PIPELINE A
              </span>
              <span className="font-mono text-[9px] text-content-muted px-2 py-0.5 border border-hairline rounded">
                SEMANTIC NLP
              </span>
            </div>

            <h3 className="font-display text-xl sm:text-2xl tracking-wide uppercase text-content">
              TOPIC DISCOVERY
            </h3>

            <p className="text-sm text-content-muted leading-relaxed">
              Transforms unstructured social post corpora into semantic vectors via SentenceTransformers / TF-IDF,
              projects high-dimensional manifolds with UMAP & PCA, and clusters topics using tuned HDBSCAN.
            </p>

            <ul className="space-y-3 pt-2 font-mono text-[11px] tracking-[0.14em] text-content-muted uppercase">
              <li className="flex items-center gap-3">
                <span className="w-1.5 h-1.5 rounded-full bg-ion" />
                <span className="text-content/90">SENTENCE-TRANSFORMERS 384-DIM EMBEDDINGS</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-1.5 h-1.5 rounded-full bg-ion" />
                <span className="text-content/90">UMAP NON-LINEAR 3D DIMENSIONALITY REDUCTION</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-1.5 h-1.5 rounded-full bg-ion" />
                <span className="text-content/90">TUNED HDBSCAN WITH LEAF SELECTION & AUTOMATIC K-MEANS FALLBACK</span>
              </li>
            </ul>
          </TiltCard>

          {/* Pipeline B: Community Discovery */}
          <TiltCard className="p-8 sm:p-10 space-y-6 bg-surface/90">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] tracking-[0.3em] text-rose uppercase flex items-center gap-2">
                <Network className="w-4 h-4 text-rose" />
                PIPELINE B
              </span>
              <span className="font-mono text-[9px] text-content-muted px-2 py-0.5 border border-hairline rounded">
                GRAPH THEORY
              </span>
            </div>

            <h3 className="font-display text-xl sm:text-2xl tracking-wide uppercase text-content">
              COMMUNITY DISCOVERY
            </h3>

            <p className="text-sm text-content-muted leading-relaxed">
              Constructs weighted interaction multigraphs, partitions dense user cohorts via Louvain modularity
              optimization, and evaluates influence using PageRank, Betweenness, and Degree centrality.
            </p>

            <ul className="space-y-3 pt-2 font-mono text-[11px] tracking-[0.14em] text-content-muted uppercase">
              <li className="flex items-center gap-3">
                <span className="w-1.5 h-1.5 rounded-full bg-rose" />
                <span className="text-content/90">NETWORKX WEIGHTED INTERACTION MULTIGRAPHS</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-1.5 h-1.5 rounded-full bg-rose" />
                <span className="text-content/90">LOUVAIN COMMUNITY MODULARITY OPTIMIZATION</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-1.5 h-1.5 rounded-full bg-rose" />
                <span className="text-content/90">PAGERANK CENTRALITY & TOPIC AFFINITY MATRIX</span>
              </li>
            </ul>
          </TiltCard>
        </div>
      </section>

      {/* Research Team Credentials Section */}
      <section id="team" className="max-w-[1400px] mx-auto px-6 sm:px-10 py-20 border-t border-hairline">
        <div className="mb-12 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="font-mono text-[10px] tracking-[0.36em] text-teal uppercase mb-2">
              PROJECT CREDENTIALS
            </div>
            <h2 className="font-display text-2xl sm:text-3xl tracking-tight uppercase text-content">
              RESEARCH TEAM
            </h2>
          </div>
          <div className="font-mono text-[10px] tracking-[0.24em] text-content-muted uppercase">
            SOCIALPULSE INTELLIGENCE PLATFORM
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              index: "01",
              name: "Konala Venkata Sri Sai Surya",
              reg: "12404306",
              color: "text-ion",
              bg: "bg-ion",
            },
            {
              index: "02",
              name: "Ankit Kumawat",
              reg: "12406586",
              color: "text-rose",
              bg: "bg-rose",
            },
            {
              index: "03",
              name: "Bhavya Nasa",
              reg: "12405762",
              color: "text-teal",
              bg: "bg-teal",
            },
          ].map((member) => (
            <TiltCard key={member.reg} className="p-8 space-y-4 bg-surface/90">
              <div className="flex items-center justify-between">
                <span className={`font-mono text-xs tracking-[0.25em] ${member.color}`}>
                  MEMBER {member.index}
                </span>
                <span className={`w-2 h-2 rounded-full ${member.bg}`} />
              </div>
              <h3 className="text-base font-semibold text-content tracking-tight">
                {member.name}
              </h3>
              <div className="font-mono text-xs tracking-[0.2em] text-content-muted uppercase pt-3 border-t border-hairline">
                REG NO: <span className="text-content font-medium">{member.reg}</span>
              </div>
            </TiltCard>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-hairline py-8 px-6 sm:px-10 bg-surface">
        <div className="max-w-[1400px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 font-mono text-[10px] tracking-[0.28em] uppercase text-content-muted">
          <div>SOCIALPULSE // RESEARCH PLATFORM</div>
          <div>DISCOVER THE CONVERSATIONS. REVEAL THE COMMUNITIES.</div>
        </div>
      </footer>
    </div>
  );
}
