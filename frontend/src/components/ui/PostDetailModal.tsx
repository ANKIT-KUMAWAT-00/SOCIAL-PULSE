"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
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
  Globe,
  Clock,
  Calendar,
} from "lucide-react";
import { api } from "@/lib/api";
import { ArticleBlock, PostDetail } from "@/types";

interface PostDetailModalProps {
  postId: string | null;
  datasetId?: number | null;
  onClose: () => void;
  onSelectPost?: (postId: string) => void;
}

function ArticleImageBlock({ src, alt, caption }: { src: string; alt: string; caption?: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;

  return (
    <figure className="my-5 rounded-xl overflow-hidden border border-hairline bg-base/80 shadow-soft-depth">
      <div className="flex items-center justify-center bg-black/30 p-2 sm:p-3">
        <img
          src={src}
          alt={alt || "Article visual"}
          loading="lazy"
          onError={() => setBroken(true)}
          className="max-h-[420px] w-auto max-w-full rounded-lg object-contain"
        />
      </div>
      {(caption || alt) && (
        <figcaption className="px-4 py-2 border-t border-hairline bg-surface/70 font-mono text-[11px] text-content-muted">
          {caption || alt}
        </figcaption>
      )}
    </figure>
  );
}

function renderArticleBlock(block: ArticleBlock, index: number) {
  switch (block.type) {
    case "heading":
      if (block.level === 2) {
        return (
          <h3
            key={index}
            className="pt-4 font-display text-lg sm:text-xl text-content tracking-tight border-t border-hairline/50 first:border-t-0 first:pt-0"
          >
            {block.text}
          </h3>
        );
      }
      return (
        <h4 key={index} className="pt-2 font-display text-base text-ion-light tracking-tight">
          {block.text}
        </h4>
      );

    case "paragraph":
      return (
        <p key={index} className="text-[15px] leading-[1.78] text-content/95">
          {block.segments.map((seg, si) =>
            seg.href ? (
              <a
                key={si}
                href={seg.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-ion underline decoration-ion/45 underline-offset-[3px] hover:text-ion-light hover:decoration-ion transition-colors"
              >
                {seg.text}
              </a>
            ) : (
              <React.Fragment key={si}>{seg.text}</React.Fragment>
            )
          )}
        </p>
      );

    case "quote":
      return (
        <blockquote
          key={index}
          className="border-l-2 border-amber/70 bg-raised/50 rounded-r-lg pl-4 pr-3 py-3 text-sm italic leading-relaxed text-content/85"
        >
          {block.text}
        </blockquote>
      );

    case "code":
      return (
        <pre
          key={index}
          className="p-3.5 rounded-xl bg-base border border-hairline font-mono text-xs text-teal overflow-x-auto leading-relaxed"
        >
          <code>{block.text}</code>
        </pre>
      );

    case "list":
      return (
        <ul key={index} className="space-y-1.5 pl-1">
          {block.items.map((item, li) => (
            <li key={li} className="flex items-start gap-2.5 text-[14px] leading-relaxed text-content/90">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-ion shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      );

    case "image":
      return (
        <ArticleImageBlock
          key={index}
          src={block.src}
          alt={block.alt}
          caption={block.caption}
        />
      );

    default:
      return null;
  }
}

export function PostDetailModal({
  postId,
  datasetId,
  onClose,
  onSelectPost,
}: PostDetailModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const bodyRef = useRef<HTMLDivElement>(null);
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
      bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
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

  const blocks = detail?.article_blocks ?? [];
  const headline = detail?.story_title || detail?.text || "";
  // Avoid repeating an identical first heading right below the hero headline
  const normalizedHeadline = headline.trim().toLowerCase();
  const visibleBlocks =
    blocks.length > 0 &&
    blocks[0].type === "heading" &&
    blocks[0].text.trim().toLowerCase() === normalizedHeadline
      ? blocks.slice(1)
      : blocks;

  const firstParagraphText = visibleBlocks
    .find((b): b is Extract<ArticleBlock, { type: "paragraph" }> => b.type === "paragraph")
    ?.segments.map((s) => s.text)
    .join("")
    .trim()
    .toLowerCase();

  const showLeadSummary =
    Boolean(detail?.description) &&
    detail!.description!.trim().toLowerCase() !== firstParagraphText;

  const hasInlineImages = visibleBlocks.some((b) => b.type === "image");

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
          className="fixed inset-0 z-50 bg-base/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        >
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] flex flex-col glass-panel-raised rounded-2xl overflow-hidden border border-hairline shadow-soft-depth"
          >
            {/* Header Bar */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-hairline bg-surface/95">
              <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] tracking-[0.22em] uppercase">
                <span className="flex items-center gap-2 text-ion">
                  <FileText className="w-4 h-4" />
                  <span>
                    {detail?.item_type === "comment"
                      ? "THREAD READER & CONTEXT"
                      : detail?.item_type === "story"
                      ? "SOCIAL PULSE // ARTICLE READER"
                      : "POST READER & TELEMETRY"}
                  </span>
                </span>
                {detail?.source_domain && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-raised border border-hairline text-teal tracking-wider lowercase">
                    <Globe className="w-3 h-3" />
                    {detail.source_domain}
                  </span>
                )}
                {(detail?.reading_time_min ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 text-content-muted tracking-wider">
                    <Clock className="w-3 h-3 text-amber" />
                    {detail?.reading_time_min} min read
                  </span>
                )}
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
            <div ref={bodyRef} className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6 bg-base/60">
              {loading ? (
                <div className="py-20 flex flex-col items-center justify-center space-y-3">
                  <div className="w-7 h-7 border-2 border-ion border-t-transparent rounded-full animate-spin" />
                  <span className="font-mono text-[10px] tracking-[0.24em] uppercase text-content-muted">
                    FETCHING FULL ARTICLE CONTENT & THREAD CONTEXT...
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
                  {/* Editorial Reader Sheet — Social Pulse Style */}
                  <article className="p-6 sm:p-8 bg-surface/95 border border-hairline rounded-2xl space-y-6">
                    {/* Topic / Community Telemetry Pill Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
                        <span
                          className="px-2.5 py-0.5 rounded border"
                          style={{
                            borderColor: `${detail.topic_color}55`,
                            color: detail.topic_color,
                            backgroundColor: `${detail.topic_color}12`,
                          }}
                        >
                          {detail.topic_name}
                        </span>
                        <span
                          className="px-2.5 py-0.5 rounded border"
                          style={{
                            borderColor: `${detail.community_color}55`,
                            color: detail.community_color,
                          }}
                        >
                          {detail.community_name}
                        </span>
                      </div>
                      {(detail.article_published || detail.timestamp) && (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-content-muted">
                          <Calendar className="w-3 h-3 text-ion" />
                          {detail.article_published || detail.timestamp}
                        </span>
                      )}
                    </div>

                    {/* Headline */}
                    <h2 className="font-display text-2xl sm:text-3xl text-content leading-tight tracking-tight">
                      {headline}
                    </h2>

                    {/* Byline + Source Links */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-hairline">
                      <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-content-muted">
                        <span className="inline-flex items-center gap-1.5 text-content">
                          <User className="w-3.5 h-3.5 text-ion" />
                          {detail.article_author ? (
                            <>
                              <span>{detail.article_author}</span>
                              <span className="text-content-muted">· posted by @{detail.author}</span>
                            </>
                          ) : (
                            <span>@{detail.author}</span>
                          )}
                        </span>
                        <span className="text-[10px] text-teal">
                          PR {detail.author_pagerank.toFixed(4)}
                        </span>
                      </div>

                      {(detail.source_url || detail.discussion_url) && (
                        <div className="flex flex-wrap items-center gap-2.5">
                          {detail.source_url && (
                            <a
                              href={detail.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-ion text-base font-mono font-semibold text-[10px] tracking-wider uppercase rounded-lg hover:bg-ion-light transition-colors"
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
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-hairline text-content-muted hover:text-content hover:border-ion font-mono text-[10px] tracking-wider uppercase rounded-lg transition-colors"
                            >
                              <span>HACKER NEWS</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Lead Summary Callout */}
                    {showLeadSummary && (
                      <div className="pl-4 border-l-2 border-ion bg-raised/45 py-3 pr-4 rounded-r-lg">
                        <p className="text-sm sm:text-[15px] text-content/90 leading-relaxed">
                          {detail.description}
                        </p>
                      </div>
                    )}

                    {/* Hero Cover Image (if article didn't already place an inline image in body) */}
                    {detail.hero_image && !hasInlineImages && (
                      <ArticleImageBlock
                        src={detail.hero_image}
                        alt={headline}
                      />
                    )}

                    {/* Full Extracted Editorial Prose + Inline Links + Embedded Figures */}
                    {visibleBlocks.length > 0 ? (
                      <div className="space-y-4">
                        {visibleBlocks.map((block, idx) => renderArticleBlock(block, idx))}
                      </div>
                    ) : (
                      /* Fallback for posts/comments without external HTML body */
                      <div className="space-y-4">
                        {detail.item_type === "comment" || detail.text !== headline ? (
                          <p className="text-[15px] leading-[1.78] text-content/95 whitespace-pre-line">
                            {detail.text}
                          </p>
                        ) : !showLeadSummary ? (
                          <p className="font-mono text-xs text-content-muted">
                            Full inline article text was unavailable from the external host. Use the source link above to read the original page directly.
                          </p>
                        ) : null}
                      </div>
                    )}

                    {/* Comment/Post snippet when viewing a comment inside a parent story */}
                    {detail.item_type === "comment" && detail.text && (
                      <div className="p-4 bg-raised/70 border border-ion/30 rounded-xl space-y-2">
                        <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-ion">
                          HIGHLIGHTED DISCUSSION COMMENT · @{detail.author}
                        </div>
                        <p className="text-sm text-content leading-relaxed whitespace-pre-line">
                          {detail.text}
                        </p>
                      </div>
                    )}

                    {/* Telemetry Engagement & Keywords Footer */}
                    <div className="pt-5 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-5 font-mono text-xs text-content-muted tabular-nums">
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

                      {detail.topic_keywords.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-ion mr-1" />
                          {detail.topic_keywords.slice(0, 5).map((kw, i) => (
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
                  </article>

                  {/* Live Discussion Replies */}
                  {detail.replies.length > 0 && (
                    <div className="p-5 bg-surface/80 border border-hairline rounded-2xl space-y-3">
                      <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.22em] uppercase text-content-muted">
                        <Users className="w-3.5 h-3.5 text-teal" />
                        <span>TOP DISCUSSION REPLIES ({detail.replies.length})</span>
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
                        RELATED STORIES & POSTS IN THIS CLUSTER
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {detail.related_posts.map((rp) => (
                          <button
                            key={rp.post_id}
                            type="button"
                            onClick={() => onSelectPost?.(rp.post_id)}
                            className="text-left p-3.5 bg-surface/85 border border-hairline hover:border-ion/50 rounded-xl space-y-1.5 transition-colors cursor-pointer"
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
