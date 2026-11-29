import React, { useState, useEffect } from "react";
import { VideoExtractionResult, YouTubeCaptionTrack } from "../types";
import {
  Play,
  Copy,
  Check,
  ExternalLink,
  Share2,
  RefreshCw,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { formatCompactNumber } from "../utils";
import { getClientCache, setClientCache, formatCacheAge } from "../utils/clientCache";

interface VideoTelegraphReportProps {
  data: VideoExtractionResult;
  onAnalyzeChannel: (channelIdOrHandle: string) => void;
  onRefreshVideo: () => void;
  isRefreshing?: boolean;
  cachedAt?: number | string;
}

export const VideoTelegraphReport: React.FC<VideoTelegraphReportProps> = ({
  data,
  onAnalyzeChannel,
  onRefreshVideo,
  isRefreshing = false,
  cachedAt,
}) => {
  const [copiedTags, setCopiedTags] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showEmbed, setShowEmbed] = useState(false);
  const [showFullDesc, setShowFullDesc] = useState(false);

  // On-demand captions.list and comments.list replies
  const [captions, setCaptions] = useState<YouTubeCaptionTrack[] | null>(null);
  const [loadingCaptions, setLoadingCaptions] = useState(false);
  const [repliesMap, setRepliesMap] = useState<Record<string, any[]>>({});
  const [loadingRepliesId, setLoadingRepliesId] = useState<string | null>(null);

  const { snippet, contentDetails, statistics, calculatedMetrics, channel, status, commentsData } = data;

  useEffect(() => {
    setShowEmbed(false);
    setCaptions(null);
    setRepliesMap({});
  }, [data.videoId]);

  const handleCopyTags = () => {
    if (!snippet.tags || snippet.tags.length === 0) return;
    navigator.clipboard.writeText(snippet.tags.join(", "));
    setCopiedTags(true);
    setTimeout(() => setCopiedTags(false), 2000);
  };

  const handleCopyShare = () => {
    navigator.clipboard.writeText(data.originalUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleLoadCaptions = async () => {
    if (captions !== null || loadingCaptions) return;
    const cacheKey = `vid_captions_${data.videoId}`;
    const cached = getClientCache<YouTubeCaptionTrack[]>(cacheKey);
    if (cached) {
      setCaptions(cached.data);
      return;
    }
    setLoadingCaptions(true);
    try {
      const res = await fetch(`/api/yt/captions?videoId=${encodeURIComponent(data.videoId)}`);
      const json = await res.json();
      if (res.ok) {
        const items = json.items || [];
        setCaptions(items);
        setClientCache(cacheKey, items);
      } else {
        setCaptions([]);
      }
    } catch {
      setCaptions([]);
    } finally {
      setLoadingCaptions(false);
    }
  };

  const handleLoadReplies = async (parentId: string) => {
    if (repliesMap[parentId] || loadingRepliesId === parentId) return;
    const cacheKey = `comment_replies_${parentId}`;
    const cached = getClientCache<any[]>(cacheKey);
    if (cached) {
      setRepliesMap((prev) => ({ ...prev, [parentId]: cached.data }));
      return;
    }
    setLoadingRepliesId(parentId);
    try {
      const res = await fetch(
        `/api/yt/comments?parentId=${encodeURIComponent(parentId)}&videoId=${encodeURIComponent(data.videoId)}&maxResults=15`
      );
      const json = await res.json();
      if (res.ok) {
        const items = json.items || [];
        setRepliesMap((prev) => ({ ...prev, [parentId]: items }));
        setClientCache(cacheKey, items);
      }
    } finally {
      setLoadingRepliesId(null);
    }
  };

  // Convert publish time to IST
  const pubDate = new Date(snippet.publishedAt);
  const istOffsetMs = 5.5 * 3600 * 1000;
  const istTime = new Date(pubDate.getTime() + istOffsetMs);
  const istHour = istTime.getUTCHours();
  const istMinutes = istTime.getUTCMinutes();
  const period = istHour >= 12 ? "PM" : "AM";
  const h12 = istHour % 12 === 0 ? 12 : istHour % 12;
  const istFormatted = `${h12.toString().padStart(2, "0")}:${istMinutes.toString().padStart(2, "0")} ${period} IST`;

  const cacheAgeLabel = formatCacheAge(cachedAt || (data.debugInfo as any)?.cachedAt);

  return (
    <article className="space-y-12 animate-fadeIn pb-16">
      {/* Top Document Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6E4DD] dark:border-[#232328] text-xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[#62605B] dark:text-[#9A9891]">
          <span className="text-[#141413] dark:text-[#F4F3EF] font-medium">Video Dossier</span>
          <span aria-hidden="true">·</span>
          <span>{data.videoId}</span>
          {cacheAgeLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>Saved {cacheAgeLabel}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyShare}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:border-[#141413]/40 dark:hover:border-[#F4F3EF]/40 transition-colors cursor-pointer"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Share2 className="w-3.5 h-3.5" />}
            <span>{copiedLink ? "Copied" : "Copy Link"}</span>
          </button>

          <button
            type="button"
            onClick={onRefreshVideo}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:border-[#141413]/40 dark:hover:border-[#F4F3EF]/40 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            <span>{isRefreshing ? "Refreshing" : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* 01. Headline & Media */}
      <section className="space-y-5">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-[#62605B] dark:text-[#9A9891]">
            <span>{snippet.categoryName}</span>
            <span aria-hidden="true">·</span>
            <span>{contentDetails.durationFormatted}</span>
            <span aria-hidden="true">·</span>
            <span>{contentDetails.definition.toUpperCase()}</span>
            <span aria-hidden="true">·</span>
            <span>
              {snippet.publishedDate}, {istFormatted}
            </span>
          </div>

          <h1
            className="font-display text-2xl sm:text-4xl font-medium tracking-tight text-[#141413] dark:text-[#F4F3EF] leading-[1.15]"
            style={{ textWrap: "balance" }}
          >
            {snippet.title}
          </h1>
        </div>

        {/* Media Preview */}
        <div className="relative aspect-video rounded-2xl overflow-hidden bg-[#141413] border border-[#E6E4DD] dark:border-[#232328]">
          {showEmbed ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${data.videoId}?autoplay=1`}
              title={snippet.title}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <div className="relative w-full h-full group">
              <img
                src={
                  data.thumbnails.find((t) => t.key === "maxres")?.url ||
                  data.thumbnails.find((t) => t.key === "high")?.url ||
                  `https://img.youtube.com/vi/${data.videoId}/hqdefault.jpg`
                }
                alt={snippet.title}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setShowEmbed(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-full bg-white text-[#141413] font-semibold text-sm shadow-lg hover:scale-[1.03] transition-transform cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play Preview</span>
                </button>
              </div>
              <div className="absolute bottom-3.5 left-4 right-4 flex items-center justify-between text-xs font-mono text-white/90">
                <span>{contentDetails.durationHMS}</span>
                <a
                  href={data.originalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <span>Watch on YouTube</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 02. Core Performance Metrics */}
      <section className="space-y-3">
        <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">02. Performance</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328]">
          <div className="space-y-1 min-w-0">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Total Views</span>
            <p className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF] truncate">
              {statistics.viewCount}
            </p>
            <p className="font-mono text-[11px] tabular-nums text-[#62605B] dark:text-[#9A9891]">
              ~{Math.round(calculatedMetrics.viewsPerDay).toLocaleString()} / day
            </p>
          </div>

          <div className="space-y-1 min-w-0 sm:border-l sm:border-[#E6E4DD] sm:dark:border-[#232328] sm:pl-5">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Likes</span>
            <p className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF] truncate">
              {statistics.likeCount || "Hidden"}
            </p>
            <p className="font-mono text-[11px] tabular-nums text-[#62605B] dark:text-[#9A9891]">
              {calculatedMetrics.likeToViewPercentage}% ratio
            </p>
          </div>

          <div className="space-y-1 min-w-0 sm:border-l sm:border-[#E6E4DD] sm:dark:border-[#232328] sm:pl-5">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Comments</span>
            <p className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF] truncate">
              {statistics.commentCount || "0"}
            </p>
            <p className="font-mono text-[11px] tabular-nums text-[#62605B] dark:text-[#9A9891]">
              {calculatedMetrics.commentsPer1kViews} / 1k views
            </p>
          </div>

          <div className="space-y-1 min-w-0 sm:border-l sm:border-[#E6E4DD] sm:dark:border-[#232328] sm:pl-5">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Engagement</span>
            <p className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#D92D20] dark:text-[#EF4444] truncate">
              {calculatedMetrics.engagementRate}%
            </p>
            <p className="font-mono text-[11px] tabular-nums text-[#62605B] dark:text-[#9A9891]">
              {calculatedMetrics.daysSincePublished} days live
            </p>
          </div>
        </div>
      </section>

      {/* 03. Creator Channel Profile */}
      {channel && (
        <section className="space-y-4">
          <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">03. Creator Channel</p>
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                {channel.thumbnails?.medium?.url || channel.thumbnails?.default?.url ? (
                  <img
                    src={channel.thumbnails.medium?.url || channel.thumbnails.default?.url}
                    alt={channel.title}
                    className="w-14 h-14 rounded-xl object-cover border border-[#E6E4DD] dark:border-[#232328] shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-[#EAE8E1] dark:bg-[#1E1E24] flex items-center justify-center font-display text-xl font-semibold shrink-0">
                    {channel.title.charAt(0)}
                  </div>
                )}

                <div className="min-w-0">
                  <h2 className="font-display text-xl font-medium text-[#141413] dark:text-[#F4F3EF] truncate">
                    {channel.title}
                  </h2>
                  <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891] tabular-nums">
                    {formatCompactNumber(channel.subscriberCount || channel.subscriberCountNum)} subscribers ·{" "}
                    {channel.videoCount} videos
                    {channel.country && channel.country !== "Not available" ? ` · ${channel.country}` : ""}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onAnalyzeChannel(
                    channel.customUrl && channel.customUrl !== "Not available"
                      ? channel.customUrl
                      : channel.id
                  )
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#141413] hover:bg-[#2A2A28] dark:bg-[#F4F3EF] dark:hover:bg-[#E2E0D8] text-white dark:text-[#141413] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open Channel Schedule & Gaps</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {channel.tags && channel.tags.length > 0 && (
              <div className="pt-4 border-t border-[#E6E4DD] dark:border-[#232328] space-y-1">
                <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
                  Channel Keywords
                </span>
                <p className="font-mono text-xs text-[#42403C] dark:text-[#B8B6AE] leading-relaxed">
                  {channel.tags.slice(0, 16).join("  ·  ")}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 04. Tags, Captions & Technical Details */}
      <section className="space-y-3">
        <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">
          04. Tags, Subtitles & Technical Specifications
        </p>

        <div className="rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] divide-y divide-[#E6E4DD] dark:divide-[#232328]">
          {/* Video Tags */}
          <div className="p-5 sm:p-6 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F4F3EF]">
                Video Tags ({snippet.tagsCount})
              </h3>
              {snippet.tagsCount > 0 && (
                <button
                  type="button"
                  onClick={handleCopyTags}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:opacity-75 cursor-pointer shrink-0"
                >
                  {copiedTags ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedTags ? "Copied" : "Copy tags"}</span>
                </button>
              )}
            </div>
            {snippet.tags && snippet.tags.length > 0 ? (
              <p className="font-mono text-xs sm:text-[13px] text-[#42403C] dark:text-[#B8B6AE] leading-relaxed select-text break-words">
                {snippet.tags.join("  ·  ")}
              </p>
            ) : (
              <p className="text-sm text-[#62605B] dark:text-[#9A9891]">No public tags declared.</p>
            )}
          </div>

          {/* Captions Track Inspector (captions.list) */}
          <div className="p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F4F3EF]">
                  Caption & Subtitle Tracks
                </h3>
                <p className="text-xs text-[#62605B] dark:text-[#9A9891]">
                  Inspect available subtitle &amp; closed-caption tracks
                </p>
              </div>
              {captions === null && (
                <button
                  type="button"
                  onClick={handleLoadCaptions}
                  disabled={loadingCaptions}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-[#FAF9F6] dark:bg-[#0B0B0C] text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:border-[#141413] dark:hover:border-[#F4F3EF] transition-colors cursor-pointer shrink-0"
                >
                  {loadingCaptions ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>{loadingCaptions ? "Checking..." : "Check Tracks"}</span>
                </button>
              )}
            </div>

            {captions !== null && (
              captions.length === 0 ? (
                <p className="text-xs text-[#62605B] dark:text-[#9A9891]">
                  No public caption tracks listed for this video.
                </p>
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-2 font-mono text-xs text-[#141413] dark:text-[#F4F3EF]">
                  {captions.map((c) => (
                    <span key={c.id}>
                      {c.language.toUpperCase()}
                      {c.name ? ` (${c.name})` : ""} · {c.trackKind === "ASR" ? "Auto" : "Manual"}
                    </span>
                  ))}
                </div>
              )
            )}
          </div>

          {/* Technical Definition List */}
          <dl className="p-5 sm:p-6 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-5 text-xs">
            <div className="min-w-0">
              <dt className="font-mono text-[#62605B] dark:text-[#9A9891]">Duration (ISO)</dt>
              <dd className="font-mono font-medium text-[#141413] dark:text-[#F4F3EF] mt-1 break-words">
                {contentDetails.durationRaw} ({contentDetails.durationHMS})
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[#62605B] dark:text-[#9A9891]">Resolution & Projection</dt>
              <dd className="font-mono font-medium text-[#141413] dark:text-[#F4F3EF] mt-1 break-words">
                {contentDetails.definition.toUpperCase()} · {contentDetails.dimension.toUpperCase()} ·{" "}
                {contentDetails.projection}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[#62605B] dark:text-[#9A9891]">Privacy & License</dt>
              <dd className="font-mono font-medium text-[#141413] dark:text-[#F4F3EF] mt-1 break-words">
                {status.privacyStatus} · {status.license}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[#62605B] dark:text-[#9A9891]">Captions Available</dt>
              <dd className="font-mono font-medium text-[#141413] dark:text-[#F4F3EF] mt-1">
                {contentDetails.caption === "true" ? "Yes" : "No"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[#62605B] dark:text-[#9A9891]">Embeddable</dt>
              <dd className="font-mono font-medium text-[#141413] dark:text-[#F4F3EF] mt-1">
                {status.embeddable ? "Allowed" : "Restricted"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[#62605B] dark:text-[#9A9891]">Audio Language</dt>
              <dd className="font-mono font-medium text-[#141413] dark:text-[#F4F3EF] mt-1 break-words">
                {snippet.defaultAudioLanguage || snippet.defaultLanguage || "Unspecified"}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* 05. Description */}
      <section className="space-y-3">
        <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">05. Description</p>
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] overflow-hidden">
          <div className="text-sm text-[#42403C] dark:text-[#C8C6BE] whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed select-text">
            <p className={showFullDesc ? "" : "line-clamp-6"}>
              {snippet.description || "No description provided."}
            </p>
          </div>
          {snippet.description && snippet.description.length > 280 && (
            <button
              type="button"
              onClick={() => setShowFullDesc(!showFullDesc)}
              className="mt-3 text-xs font-medium text-[#141413] dark:text-[#F4F3EF] underline underline-offset-4 hover:text-[#D92D20] dark:hover:text-[#EF4444] transition-colors cursor-pointer"
            >
              {showFullDesc ? "Show less" : "Read full description"}
            </button>
          )}
        </div>
      </section>

      {/* 06. Top Comments & Replies (commentThreads.list + comments.list) */}
      {commentsData && !commentsData.disabled && commentsData.items.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="space-y-0.5">
              <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">
                06. Top Comments
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-medium tracking-tight text-[#141413] dark:text-[#F4F3EF]">
                Audience Discussion{" "}
                <span className="font-mono text-xs font-normal text-[#62605B] dark:text-[#9A9891]">
                  ({commentsData.items.length} loaded)
                </span>
              </h2>
            </div>
          </div>

          <div className="space-y-3">
            {commentsData.items.slice(0, 10).map((c) => {
              const loadedReplies = repliesMap[c.id];
              const authorLabel = c.authorDisplayName || "Viewer";
              const initial = authorLabel.replace(/^@/, "").charAt(0).toUpperCase() || "V";

              return (
                <div
                  key={c.id}
                  className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] space-y-3 overflow-hidden"
                >
                  {/* Clean non-overlapping header */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-7 h-7 rounded-full bg-[#F3F1EB] dark:bg-[#1E1E24] border border-[#E6E4DD] dark:border-[#2A2A32] flex items-center justify-center font-mono text-[11px] font-semibold text-[#141413] dark:text-[#F4F3EF] shrink-0"
                      >
                        {initial}
                      </span>
                      <span className="font-mono text-xs font-medium text-[#141413] dark:text-[#F4F3EF] truncate">
                        {authorLabel}
                      </span>
                    </div>

                    <span className="font-mono text-[11px] tabular-nums text-[#62605B] dark:text-[#9A9891] shrink-0 whitespace-nowrap">
                      {c.likeCount} likes
                      {c.publishedAt
                        ? ` · ${new Date(c.publishedAt).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}`
                        : ""}
                    </span>
                  </div>

                  {/* Comment body — strict word breaking */}
                  <p className="text-xs sm:text-sm text-[#42403C] dark:text-[#C8C6BE] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    {c.textOriginal || c.textDisplay.replace(/<[^>]+>/g, "")}
                  </p>

                  {/* Replies action */}
                  {c.totalReplyCount > 0 && !loadedReplies && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => handleLoadReplies(c.id)}
                        disabled={loadingRepliesId === c.id}
                        className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[#141413] dark:text-[#F4F3EF] underline decoration-[#E6E4DD] dark:decoration-[#33333C] underline-offset-4 hover:decoration-[#D92D20] hover:text-[#D92D20] dark:hover:text-[#EF4444] transition-colors cursor-pointer"
                      >
                        {loadingRepliesId === c.id ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Loading replies...</span>
                          </>
                        ) : (
                          <span>
                            View {c.totalReplyCount} repl{c.totalReplyCount === 1 ? "y" : "ies"}
                          </span>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Inset nested replies block — never mixes with next comment */}
                  {loadedReplies && loadedReplies.length > 0 && (
                    <div className="mt-2 p-3.5 rounded-lg bg-[#FAF9F6] dark:bg-[#0D0D10] border border-[#E6E4DD] dark:border-[#232328] divide-y divide-[#E6E4DD] dark:divide-[#232328]">
                      {loadedReplies.map((r: any) => (
                        <div key={r.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
                            <span className="font-medium text-[#141413] dark:text-[#F4F3EF] truncate">
                              {r.authorDisplayName}
                            </span>
                            <span className="tabular-nums shrink-0">{r.likeCount} likes</span>
                          </div>
                          <p className="text-[#42403C] dark:text-[#C8C6BE] whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                            {r.textOriginal}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </article>
  );
};
