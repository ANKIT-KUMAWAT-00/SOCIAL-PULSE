"use client";

import React from "react";
import { Award, BookOpen, Layers, Network } from "lucide-react";
import { TiltCard } from "@/components/ui/TiltCard";
import { PageTransition, AnimatedItem } from "@/components/ui/PageTransition";

export default function TeamPage() {
  const teamMembers = [
    {
      index: "01",
      name: "Konala Venkata Sri Sai Surya",
      regNo: "12404306",
      accent: "#4FA3E0",
    },
    {
      index: "02",
      name: "Ankit Kumawat",
      regNo: "12406586",
      accent: "#D96C75",
    },
    {
      index: "03",
      name: "Bhavya Nasa",
      regNo: "12405762",
      accent: "#4DB6A0",
    },
  ];

  return (
    <PageTransition className="space-y-10 max-w-5xl mx-auto">
      {/* Header */}
      <AnimatedItem className="pb-6 border-b border-hairline">
        <div className="font-mono text-[10px] tracking-[0.34em] text-ion uppercase mb-2">
          12 // CREDENTIALS & METHODOLOGY
        </div>
        <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] uppercase text-content flex items-center gap-3">
          <Award className="w-6 h-6 text-ion" />
          <span>PROJECT TEAM & DOCS</span>
        </h1>
        <p className="text-xs text-content-muted mt-1.5 font-mono">
          SOCIALPULSE — SOCIAL MEDIA TOPIC & COMMUNITY CLUSTERING
        </p>
      </AnimatedItem>

      {/* Team Roster Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {teamMembers.map((member) => (
          <AnimatedItem key={member.regNo}>
            <TiltCard maxTilt={5} className="p-8 space-y-4 bg-surface/90">
              <div className="flex items-center justify-between">
                <span
                  className="font-mono text-[10px] tracking-[0.28em]"
                  style={{ color: member.accent }}
                >
                  MEMBER {member.index}
                </span>
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: member.accent }} />
              </div>
              <h2 className="text-base font-semibold text-content">{member.name}</h2>
              <div className="font-mono text-xs tracking-[0.18em] text-content-muted pt-3 border-t border-hairline">
                REG NO: <span className="text-content font-medium">{member.regNo}</span>
              </div>
            </TiltCard>
          </AnimatedItem>
        ))}
      </div>

      {/* Project Statement */}
      <AnimatedItem>
        <div className="glass-panel rounded-xl p-6 sm:p-8 space-y-3">
          <div className="font-mono text-[10px] tracking-[0.28em] uppercase text-rose flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5" />
            <span>PROJECT IDENTIFICATION</span>
          </div>
          <p className="text-content text-sm font-medium">
            SocialPulse — Social Media Topic & Community Clustering
          </p>
          <p className="text-content-muted text-xs leading-relaxed">
            SocialPulse is an end-to-end unsupervised machine learning platform that analyzes
            unstructured social media posts and user interaction multigraphs to discover latent
            semantic discussion topics, user social communities, and their cross-sectional
            relationships without labeled training data.
          </p>
        </div>
      </AnimatedItem>

      {/* Mathematical Specifications */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <AnimatedItem>
          <TiltCard maxTilt={3} className="p-6 sm:p-8 space-y-4 bg-surface/90">
            <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content flex items-center gap-2">
              <Layers className="w-4 h-4 text-ion" />
              <span>PIPELINE A // TOPIC DISCOVERY</span>
            </h2>
            <p className="text-xs text-content-muted leading-relaxed">
              Dense vector embeddings generated via Sentence Transformers (or TF-IDF TruncatedSVD)
              are projected via UMAP and clustered via HDBSCAN/K-Means. Keywords are extracted via
              class-based TF-IDF (c-TF-IDF):
            </p>
            <div className="p-3.5 bg-raised font-mono text-xs text-ion border border-hairline rounded">
              W_(t,c) = tf_(t,c) * log(1 + A / tf_t)
            </div>
          </TiltCard>
        </AnimatedItem>

        <AnimatedItem>
          <TiltCard maxTilt={3} className="p-6 sm:p-8 space-y-4 bg-surface/90">
            <h2 className="font-display text-xs tracking-[0.14em] uppercase text-content flex items-center gap-2">
              <Network className="w-4 h-4 text-rose" />
              <span>PIPELINE B // COMMUNITY DETECTION</span>
            </h2>
            <p className="text-xs text-content-muted leading-relaxed">
              Interaction multigraph modeling represents users as nodes and social actions as
              weighted edges. Louvain partitioning maximizes network modularity Q:
            </p>
            <div className="p-3.5 bg-raised font-mono text-xs text-rose border border-hairline rounded">
              Q = 1/(2m) * sum_ij [ A_ij - (k_i * k_j)/(2m) ] * delta(c_i, c_j)
            </div>
          </TiltCard>
        </AnimatedItem>
      </div>
    </PageTransition>
  );
}
