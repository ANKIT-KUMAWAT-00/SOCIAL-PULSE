"use client";

import React, { useEffect, useState, useCallback } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  X,
  ExternalLink,
  Heart,
  MessageSquare,
  Share2,
  User,
  Layers,
  Users,
  FileText,
  RefreshCw,
} from "lucide-react";
import { api } from "@/lib/api";
import { PostDetail } from "@/types";

interface PostDetailModalProps {
  postId: string | null;
  datasetId?: number | null;
  onClose: () => void;
  onSelectPost?: (postId: string) => void;
}

export function PostDetailModal({
  postId,
  datasetId,
  onClose,
  onSelectPost,
}: PostDetailModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const [detail, setDetail] = useState<PostDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!postId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await api.getPostDetail(postId, datasetId ?? undefined);
      setDetail(res);
    } catch (err: any) {
      setError(err?.message || "Failed to load post description.");
    } finally {
      setLoading(false);
    }
  }, [postId, datasetId]);

  useEffect(() => {
    if (postId) {
      loadDetail();
    } else {
      setDetail(null);
      setError(null);
    }
  }, [postId, loadDetail]);

  useEffect(() => {
    if (!postId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [postId, onClose]);

  return (
    <AnimatePresence>
      {postId && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="News and Post Description"
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-base/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
        >
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[88vh] flex flex-col glass-panel-raised rounded-2xl overflow-hidden border border-hairline shadow-soft-depth"
          >
            {/* Header Bar */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-hairline bg-surface/95">
              <div className="flex items-center gap-2.5 font-mono text-[10px] tracking-[0.24em] uppercase text-ion">
                <FileText className="w-4 h-4" />
                <span>
                  {detail?.item_type === "comment"
                    ? "DISCUSSION THREAD & CONTEXT"
                    : detail?.item_type === "story"
                    ? "NEWS ARTICLE BRIEFING"
                    : "POST DESCRIPTION & TELEMETRY"}
                </span>
              </div>

              <button
                onClick={onClose}
                aria-label="Close description modal"
                className="p-1.5 rounded-lg border border-hairline text-content-muted hover:text-content hover:border-rose transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-base/50">
              {loading ? (
                <div className="py-16 flex flex-col items-center justify-center space-y-3">
                  <div className="w-7 h-7 border-2 border-ion border-t-transparent rounded-full animate-spin" />
                  <span className="font-mono text-[10px] tracking-[0.24em] uppercase text-content-muted">
                    FETCHING FULL DESCRIPTION & THREAD CONTEXT...
                  </span>
                </div>
              ) : error ? (
                <div className="p-6 text-center space-y-3 bg-surface border border-rose/30 rounded-xl">
                  <p className="font-mono text-xs text-rose">{error}</p>
                  <button
                    onClick={loadDetail}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 border border-ion text-ion hover:bg-ion hover:text-base font-mono text-[10px] uppercase rounded transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    RETRY
                  </button>
                </div>
              ) : detail ? (
                <>
                  {/* Story Headline Context (if this post is a reply/comment or a story) */}
                  {detail.story_title && (
                    <div className="p-4 bg-surface/90 border border-hairline rounded-xl space-y-2">
                      <div className="font-mono text-[9px] tracking-[0.22em] uppercase text-amber">
                        {detail.item_type === "comment" ? "PARENT NEWS STORY" : "HEADLINE"}
                      </div>
                      <h2 className="font-display text-base sm:text-lg text-content leading-snug">
                        {detail.story_title}
                      </h2>
                      {(detail.source_url || detail.discussion_url) && (
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          {detail.source_url && (
                            <a
                              href={detail.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1 bg-ion text-base font-mono font-semibold text-[10px] tracking-wider uppercase rounded hover:bg-ion-light transition-colors"
                            >
                              <span>OPEN ARTICLE SOURCE</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {detail.discussion_url && (
                            <a
                              href={detail.discussion_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1 border border-hairline text-content-muted hover:text-content hover:border-ion font-mono text-[10px] tracking-wider uppercase rounded transition-colors"
                            >
                              <span>VIEW ON HACKER NEWS</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Full Article Meta / Story Description */}
                  {detail.description && (
                    <div className="p-4 bg-raised/70 border border-ion/25 rounded-xl space-y-2">
                      <div className="font-mono text-[9px] tracking-[0.22em] uppercase text-ion">
                        ARTICLE / STORY DESCRIPTION
                      </div>
                      <p className="text-sm text-content leading-relaxed">
                        {detail.description}
                      </p>
                    </div>
                  )}

                  {/* Primary Post Content */}
                  <div className="p-5 bg-surface/90 border border-hairline rounded-xl space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <User className="w-3.5 h-3.5 text-ion" />
                        <span className="text-content font-semibold">@{detail.author}</span>
                        <span
                          className="px-2 py-0.5 text-[9px] border rounded uppercase"
                          style={{
                            borderColor: `${detail.community_color}55`,
                            color: detail.community_color,
                          }}
                        >
                          {detail.community_name}
                        </span>
                      </div>
                      {detail.timestamp && (
                        <span className="font-mono text-[10px] text-content-muted">
                          {detail.timestamp}
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-content leading-relaxed whitespace-pre-line">
                      {detail.text}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-hairline font-mono text-xs text-content-muted">
                      <div className="flex items-center gap-5 tabular-nums">
                        <span className="flex items-center gap-1.5">
                          <Heart className="w-3.5 h-3.5 text-rose" /> {detail.likes} likes
                        </span>
                        <span className="flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-ion" /> {detail.comments} comments
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Share2 className="w-3.5 h-3.5 text-teal" /> {detail.shares} shares
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <Users className="w-3.5 h-3.5 text-teal" />
                        <span>Author PageRank: {detail.author_pagerank.toFixed(4)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Topic Classification & Keywords */}
                  <div className="p-4 bg-surface/80 border border-hairline rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.2em] uppercase text-content-muted">
                      <span className="flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-ion" />
                        DISCOVERED TOPIC CLUSTER
                      </span>
                      <span className="text-content font-semibold">{detail.topic_name}</span>
                    </div>
                    {detail.topic_keywords.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {detail.topic_keywords.map((kw, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 text-[10px] font-mono bg-raised text-ion border border-ion/30 rounded"
                          >
                            #{kw}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Live Discussion Replies */}
                  {detail.replies.length > 0 && (
                    <div className="space-y-3">
                      <div className="font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted">
                        TOP REPLIES IN THIS THREAD ({detail.replies.length})
                      </div>
                      <div className="space-y-2.5">
                        {detail.replies.map((rep) => (
                          <div
                            key={rep.id}
                            className="p-3.5 bg-raised/60 border border-hairline rounded-lg space-y-1.5"
                          >
                            <div className="flex justify-between font-mono text-[10px] text-content-muted">
                              <span className="text-teal font-semibold">@{rep.author}</span>
                              <span>{rep.date}</span>
                            </div>
                            <p className="text-xs text-content/90 leading-relaxed">{rep.text}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Related Posts in Same Cluster */}
                  {detail.related_posts.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted">
                        RELATED POSTS IN SAME TOPIC CLUSTER
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {detail.related_posts.map((rp) => (
                          <button
                            key={rp.post_id}
                            type="button"
                            onClick={() => onSelectPost?.(rp.post_id)}
                            className="text-left p-3 bg-raised/50 border border-hairline hover:border-ion/50 rounded-lg space-y-1 transition-colors"
                          >
                            <div className="flex justify-between font-mono text-[10px] text-content-muted">
                              <span className="text-ion">@{rp.author}</span>
                              <span>{rp.likes} likes</span>
                            </div>
                            <p className="text-xs text-content/90 line-clamp-2">{rp.text}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
