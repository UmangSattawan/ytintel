import React, { useState, useEffect } from "react";
import {
  FullChannelAnalysisResult,
  YouTubePlaylistSummary,
  YouTubeChannelSectionItem,
  YouTubeActivityItem,
  YouTubeSubscriptionItem,
} from "../types";
import { ChannelScheduleWidget } from "./ChannelScheduleWidget";
import { ChannelGapGraph } from "./ChannelGapGraph";
import {
  ExternalLink,
  Search,
  ArrowUpDown,
  Loader2,
  Copy,
  Check,
  RefreshCw,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { formatCompactNumber } from "../utils";
import { getClientCache, setClientCache, formatCacheAge } from "../utils/clientCache";

interface ChannelAnalyticsViewProps {
  channelData: FullChannelAnalysisResult;
  onSelectVideo: (videoId: string) => void;
  onSelectChannel?: (channelId: string) => void;
  onLoadMoreVideos?: () => Promise<void>;
  isLoadingMore?: boolean;
  onRefreshChannel?: () => void;
  isRefreshing?: boolean;
  cachedAt?: number | string;
}

type ExtendedTab = "playlists" | "sections" | "activities" | "subscriptions" | "comments";

export const ChannelAnalyticsView: React.FC<ChannelAnalyticsViewProps> = ({
  channelData,
  onSelectVideo,
  onSelectChannel,
  onLoadMoreVideos,
  isLoadingMore = false,
  onRefreshChannel,
  isRefreshing = false,
  cachedAt,
}) => {
  const {
    channel,
    schedule,
    gapAnalysis,
    durationAnalysis,
    videos,
    totalVideosCountFormatted,
    totalVideosCount,
  } = channelData;

  const [searchQuery, setSearchQuery] = useState("");
  const [sortOption, setSortOption] = useState<
    | "newest"
    | "oldest"
    | "longest_gap"
    | "shortest_gap"
    | "most_viewed"
    | "longest_duration"
    | "shortest_duration"
  >("newest");
  const [copiedTags, setCopiedTags] = useState(false);
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [showAllKeywords, setShowAllKeywords] = useState(false);

  // On-demand extended InnerTube channel modules (cached per channel)
  const [activeExtTab, setActiveExtTab] = useState<ExtendedTab | null>(null);
  const [extLoading, setExtLoading] = useState(false);
  const [extError, setExtError] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<YouTubePlaylistSummary[] | null>(null);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [playlistItemsMap, setPlaylistItemsMap] = useState<Record<string, any[]>>({});
  const [loadingPlaylistId, setLoadingPlaylistId] = useState<string | null>(null);
  const [sections, setSections] = useState<YouTubeChannelSectionItem[] | null>(null);
  const [activities, setActivities] = useState<YouTubeActivityItem[] | null>(null);
  const [subscriptions, setSubscriptions] = useState<{
    private?: boolean;
    message?: string;
    items: YouTubeSubscriptionItem[];
  } | null>(null);
  const [channelComments, setChannelComments] = useState<any[] | null>(null);

  // Reset extended panels when switching channels
  useEffect(() => {
    setActiveExtTab(null);
    setExtError(null);
    setPlaylists(null);
    setExpandedPlaylistId(null);
    setPlaylistItemsMap({});
    setSections(null);
    setActivities(null);
    setSubscriptions(null);
    setChannelComments(null);
    setShowAllKeywords(false);
  }, [channel.id]);

  const handleCopyTags = () => {
    if (!channel.tags || channel.tags.length === 0) return;
    navigator.clipboard.writeText(channel.tags.join(", "));
    setCopiedTags(true);
    setTimeout(() => setCopiedTags(false), 2000);
  };

  const loadExtendedResource = async (tab: ExtendedTab) => {
    setActiveExtTab(tab);
    setExtError(null);

    if (tab === "playlists" && playlists !== null) return;
    if (tab === "sections" && sections !== null) return;
    if (tab === "activities" && activities !== null) return;
    if (tab === "subscriptions" && subscriptions !== null) return;
    if (tab === "comments" && channelComments !== null) return;

    const cacheKey = `ext_${tab}_${channel.id}`;
    const cached = getClientCache(cacheKey);
    if (cached) {
      if (tab === "playlists") setPlaylists(cached.data);
      if (tab === "sections") setSections(cached.data);
      if (tab === "activities") setActivities(cached.data);
      if (tab === "subscriptions") setSubscriptions(cached.data);
      if (tab === "comments") setChannelComments(cached.data);
      return;
    }

    setExtLoading(true);
    try {
      const endpointMap: Record<ExtendedTab, string> = {
        playlists: `/api/yt/playlists?channelId=${encodeURIComponent(channel.id)}&maxResults=25`,
        sections: `/api/yt/channel-sections?channelId=${encodeURIComponent(channel.id)}`,
        activities: `/api/yt/activities?channelId=${encodeURIComponent(channel.id)}&maxResults=20`,
        subscriptions: `/api/yt/subscriptions?channelId=${encodeURIComponent(channel.id)}&maxResults=25`,
        comments: `/api/yt/comment-threads?channelId=${encodeURIComponent(channel.id)}&maxResults=15`,
      };

      const res = await fetch(endpointMap[tab]);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Could not load ${tab}`);

      if (tab === "playlists") {
        const items = json.items || [];
        setPlaylists(items);
        setClientCache(cacheKey, items);
      } else if (tab === "sections") {
        const items = json.items || [];
        setSections(items);
        setClientCache(cacheKey, items);
      } else if (tab === "activities") {
        const items = json.items || [];
        setActivities(items);
        setClientCache(cacheKey, items);
      } else if (tab === "subscriptions") {
        const payload = { private: json.private, message: json.message, items: json.items || [] };
        setSubscriptions(payload);
        setClientCache(cacheKey, payload);
      } else if (tab === "comments") {
        const items = json.items || [];
        setChannelComments(items);
        setClientCache(cacheKey, items);
      }
    } catch (err: any) {
      setExtError(err.message || "Failed to load channel resource.");
    } finally {
      setExtLoading(false);
    }
  };

  const togglePlaylistItems = async (playlistId: string) => {
    if (expandedPlaylistId === playlistId) {
      setExpandedPlaylistId(null);
      return;
    }
    setExpandedPlaylistId(playlistId);
    if (playlistItemsMap[playlistId]) return;

    const cacheKey = `pl_items_${playlistId}`;
    const cached = getClientCache(cacheKey);
    if (cached) {
      setPlaylistItemsMap((prev) => ({ ...prev, [playlistId]: cached.data }));
      return;
    }

    setLoadingPlaylistId(playlistId);
    try {
      const res = await fetch(
        `/api/yt/playlist-items?playlistId=${encodeURIComponent(playlistId)}&maxResults=25`
      );
      const json = await res.json();
      if (res.ok) {
        const items = json.items || [];
        setPlaylistItemsMap((prev) => ({ ...prev, [playlistId]: items }));
        setClientCache(cacheKey, items);
      }
    } catch {
      // Ignore individual playlist load error
    } finally {
      setLoadingPlaylistId(null);
    }
  };

  const avatarUrl =
    channel.thumbnails?.high?.url ||
    channel.thumbnails?.medium?.url ||
    channel.thumbnails?.default?.url;

  const filteredVideos = videos
    .filter((v) => {
      if (!searchQuery.trim()) return true;
      return v.title.toLowerCase().includes(searchQuery.toLowerCase().trim());
    })
    .sort((a, b) => {
      if (sortOption === "newest")
        return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
      if (sortOption === "oldest")
        return new Date(a.publishedAt).getTime() - new Date(b.publishedAt).getTime();
      if (sortOption === "longest_gap") return (b.daysSincePrev || 0) - (a.daysSincePrev || 0);
      if (sortOption === "shortest_gap") return (a.daysSincePrev || 0) - (b.daysSincePrev || 0);
      if (sortOption === "most_viewed") return b.viewCountNum - a.viewCountNum;
      if (sortOption === "longest_duration") return b.durationSeconds - a.durationSeconds;
      if (sortOption === "shortest_duration") return a.durationSeconds - b.durationSeconds;
      return 0;
    });

  const cacheAgeLabel = formatCacheAge(cachedAt || channelData.debugInfo?.cachedAt);

  return (
    <article className="space-y-12 animate-fadeIn pb-16">
      {/* Top Document Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6E4DD] dark:border-[#232328] text-xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[#62605B] dark:text-[#9A9891]">
          <span className="text-[#141413] dark:text-[#F4F3EF] font-medium">Channel Dossier</span>
          <span aria-hidden="true">·</span>
          <span>{channel.id}</span>
          {cacheAgeLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>Saved {cacheAgeLabel}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          {onRefreshChannel && (
            <button
              type="button"
              onClick={onRefreshChannel}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:border-[#141413]/40 dark:hover:border-[#F4F3EF]/40 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              <span>{isRefreshing ? "Refreshing" : "Refresh"}</span>
            </button>
          )}
          <a
            href={`https://www.youtube.com/channel/${channel.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D92D20] dark:text-[#EF4444] hover:underline whitespace-nowrap"
          >
            <span>YouTube</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* 01. Channel Overview */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={channel.title}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-[#E6E4DD] dark:border-[#232328] shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#EAE8E1] dark:bg-[#1E1E24] flex items-center justify-center font-display text-2xl font-semibold text-[#141413] dark:text-[#F4F3EF] shrink-0">
              {channel.title.charAt(0)}
            </div>
          )}

          <div className="space-y-1.5 min-w-0">
            <h1
              className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#141413] dark:text-[#F4F3EF] leading-tight"
              style={{ textWrap: "balance" }}
            >
              {channel.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-[#62605B] dark:text-[#9A9891]">
              {channel.customUrl && channel.customUrl !== "Not available" && (
                <span>{channel.customUrl}</span>
              )}
              {channel.country && channel.country !== "Not specified" && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{channel.country}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                Joined{" "}
                {new Date(channel.publishedAt).toLocaleDateString("en-US", {
                  year: "numeric",
                  month: "short",
                })}
              </span>
              {channel.status?.madeForKids !== undefined && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{channel.status.madeForKids ? "Made for Kids" : "General Audience"}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 4 Editorial KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328]">
          <div className="space-y-1 min-w-0">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Total Videos</span>
            <p className="font-mono text-xl sm:text-[26px] font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF] truncate">
              {totalVideosCountFormatted}
            </p>
            <p className="text-[11px] text-[#62605B] dark:text-[#9A9891]">Public uploads</p>
          </div>

          <div className="space-y-1 min-w-0 sm:border-l sm:border-[#E6E4DD] sm:dark:border-[#232328] sm:pl-5">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Subscribers</span>
            <p className="font-mono text-xl sm:text-[26px] font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF] truncate">
              {formatCompactNumber(channel.subscriberCount || channel.subscriberCountNum)}
            </p>
            <p className="text-[11px] text-[#62605B] dark:text-[#9A9891]">Public count</p>
          </div>

          <div className="space-y-1 min-w-0 sm:border-l sm:border-[#E6E4DD] sm:dark:border-[#232328] sm:pl-5">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Average Gap</span>
            <p className="font-mono text-xl sm:text-[26px] font-semibold tabular-nums text-[#D92D20] dark:text-[#EF4444]">
              {gapAnalysis.averageGapDays}
              <span className="text-xs font-normal text-[#62605B] dark:text-[#9A9891] ml-1">days</span>
            </p>
            <p className="text-[11px] text-[#62605B] dark:text-[#9A9891]">
              Median {gapAnalysis.medianGapDays}d
            </p>
          </div>

          <div className="space-y-1 min-w-0 sm:border-l sm:border-[#E6E4DD] sm:dark:border-[#232328] sm:pl-5">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Average Length</span>
            <p className="font-mono text-xl sm:text-[26px] font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF] truncate">
              {durationAnalysis.averageDurationFormatted}
            </p>
            <p className="text-[11px] text-[#62605B] dark:text-[#9A9891]">
              {durationAnalysis.totalDurationHours}h analyzed
            </p>
          </div>
        </div>

        {/* Channel Description + Topics + Collapsible Keywords */}
        {((channel.description && channel.description !== "Not available") ||
          (channel.topicCategories && channel.topicCategories.length > 0) ||
          (channel.tags && channel.tags.length > 0)) && (
          <div className="rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] divide-y divide-[#E6E4DD] dark:divide-[#232328] overflow-hidden">
            {channel.description && channel.description !== "Not available" && (
              <div className="p-5 sm:p-6 space-y-2">
                <p className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">About Channel</p>
                <p
                  className={`text-sm text-[#42403C] dark:text-[#C8C6BE] leading-relaxed break-words [overflow-wrap:anywhere] ${
                    showFullDesc ? "whitespace-pre-wrap" : "line-clamp-3"
                  }`}
                >
                  {channel.description}
                </p>
                {channel.description.length > 180 && (
                  <button
                    type="button"
                    onClick={() => setShowFullDesc(!showFullDesc)}
                    className="text-xs font-medium text-[#141413] dark:text-[#F4F3EF] underline underline-offset-4 hover:text-[#D92D20] cursor-pointer"
                  >
                    {showFullDesc ? "Collapse description" : "Read full description"}
                  </button>
                )}
              </div>
            )}

            {channel.topicCategories && channel.topicCategories.length > 0 && (
              <div className="px-5 py-4 sm:px-6 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-xs">
                <span className="font-mono text-[#62605B] dark:text-[#9A9891] shrink-0">Topics:</span>
                <span className="text-[#141413] dark:text-[#F4F3EF] break-words">
                  {channel.topicCategories.join(" · ")}
                </span>
              </div>
            )}

            {channel.tags && channel.tags.length > 0 && (
              <div className="p-5 sm:p-6 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">
                    Channel Keywords ({channel.tags.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyTags}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:opacity-75 transition-opacity cursor-pointer shrink-0"
                  >
                    {copiedTags ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedTags ? "Copied" : "Copy all"}</span>
                  </button>
                </div>
                <p className="text-xs sm:text-[13px] font-mono text-[#42403C] dark:text-[#B8B6AE] leading-relaxed select-text break-words">
                  {(showAllKeywords ? channel.tags : channel.tags.slice(0, 12)).join("  ·  ")}
                </p>
                {channel.tags.length > 12 && (
                  <button
                    type="button"
                    onClick={() => setShowAllKeywords((prev) => !prev)}
                    className="text-xs font-medium text-[#141413] dark:text-[#F4F3EF] underline underline-offset-4 hover:text-[#D92D20] cursor-pointer"
                  >
                    {showAllKeywords ? "Show fewer keywords" : `Show all ${channel.tags.length} keywords`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 02. Upload Schedule */}
      <section className="space-y-3">
        <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">02. Upload Schedule</p>
        <ChannelScheduleWidget schedule={schedule} videos={videos} channelTitle={channel.title} />
      </section>

      {/* 03. Upload Gaps & Inactivity */}
      <section className="space-y-3">
        <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">
          03. Upload Gaps & Inactivity
        </p>
        <ChannelGapGraph gapAnalysis={gapAnalysis} channelTitle={channel.title} />
      </section>

      {/* 04. Duration Breakdown */}
      <section className="space-y-4">
        <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">04. Duration Breakdown</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328]">
          <div className="space-y-1">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Longest Upload</span>
            <p
              className="text-sm font-semibold text-[#141413] dark:text-[#F4F3EF] truncate"
              title={durationAnalysis.longestDuration.title}
            >
              {durationAnalysis.longestDuration.title}
            </p>
            <p className="font-mono text-xs tabular-nums text-[#62605B] dark:text-[#9A9891]">
              {durationAnalysis.longestDuration.formatted}
            </p>
          </div>

          <div className="space-y-1 sm:border-l sm:border-[#E6E4DD] sm:dark:border-[#232328] sm:pl-6">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Shortest Clip</span>
            <p
              className="text-sm font-semibold text-[#141413] dark:text-[#F4F3EF] truncate"
              title={durationAnalysis.shortestDuration.title}
            >
              {durationAnalysis.shortestDuration.title}
            </p>
            <p className="font-mono text-xs tabular-nums text-[#62605B] dark:text-[#9A9891]">
              {durationAnalysis.shortestDuration.formatted}
            </p>
          </div>

          <div className="space-y-1 sm:border-l sm:border-[#E6E4DD] sm:dark:border-[#232328] sm:pl-6">
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Format Mix</span>
            <p className="font-mono text-xs tabular-nums text-[#141413] dark:text-[#F4F3EF]">
              Shorts (≤60s): <strong>{durationAnalysis.shortsCount}</strong> · Standard:{" "}
              <strong>{durationAnalysis.regularCount}</strong>
            </p>
            <p className="font-mono text-xs tabular-nums text-[#62605B] dark:text-[#9A9891]">
              Long-form (&gt;20m): {durationAnalysis.longFormCount}
            </p>
          </div>
        </div>
      </section>

      {/* 05. Complete Video Feed */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#E6E4DD] dark:border-[#232328]">
          <div className="space-y-1">
            <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">05. Upload Ledger</p>
            <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#141413] dark:text-[#F4F3EF]">
              Channel Videos{" "}
              <span className="font-mono text-sm font-normal text-[#62605B] dark:text-[#9A9891]">
                ({videos.length} of {totalVideosCountFormatted})
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#62605B] dark:text-[#9A9891] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter videos..."
                className="w-full min-h-[40px] bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#141413] dark:text-[#F4F3EF] placeholder-[#8A8881] focus:outline-none focus:border-[#141413] dark:focus:border-[#F4F3EF]"
              />
            </div>

            <div className="flex items-center gap-1.5 min-h-[40px] bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] rounded-lg px-3 py-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#62605B] dark:text-[#9A9891] shrink-0" />
              <select
                value={sortOption}
                onChange={(e: any) => setSortOption(e.target.value)}
                className="bg-transparent text-xs font-medium text-[#141413] dark:text-[#F4F3EF] focus:outline-none cursor-pointer"
              >
                <option value="newest" className="bg-white dark:bg-[#131316]">Newest first</option>
                <option value="oldest" className="bg-white dark:bg-[#131316]">Oldest first</option>
                <option value="longest_gap" className="bg-white dark:bg-[#131316]">Longest gap</option>
                <option value="shortest_gap" className="bg-white dark:bg-[#131316]">Shortest gap</option>
                <option value="most_viewed" className="bg-white dark:bg-[#131316]">Most viewed</option>
                <option value="longest_duration" className="bg-white dark:bg-[#131316]">Longest length</option>
                <option value="shortest_duration" className="bg-white dark:bg-[#131316]">Shortest length</option>
              </select>
            </div>
          </div>
        </div>

        {/* Hairline Video Ledger Rows */}
        <div className="divide-y divide-[#E6E4DD] dark:divide-[#232328] border-b border-[#E6E4DD] dark:border-[#232328]">
          {filteredVideos.map((vid, idx) => {
            const gapColor =
              vid.isHiatus || (vid.daysSincePrev !== null && vid.daysSincePrev >= 14)
                ? "text-[#D92D20] dark:text-[#EF4444] font-semibold"
                : vid.daysSincePrev !== null && vid.daysSincePrev >= 7
                ? "text-[#B45309] dark:text-[#F59E0B] font-medium"
                : "text-[#15803D] dark:text-[#4ADE80]";

            return (
              <div
                key={vid.id || idx}
                className="py-5 flex flex-col sm:flex-row items-start sm:items-center gap-4 group"
              >
                {/* Thumbnail */}
                <button
                  type="button"
                  onClick={() => onSelectVideo(vid.id)}
                  className="relative w-full sm:w-44 aspect-video rounded-xl overflow-hidden bg-[#EAE8E1] dark:bg-[#1E1E24] shrink-0 cursor-pointer text-left border border-[#E6E4DD] dark:border-[#232328]"
                >
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                  <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white font-mono text-[10px] tabular-nums">
                    {vid.durationHMS}
                  </span>
                </button>

                {/* Metadata */}
                <div className="flex-1 w-full min-w-0 space-y-2">
                  <button
                    type="button"
                    onClick={() => onSelectVideo(vid.id)}
                    className="text-left text-[15px] font-semibold text-[#141413] dark:text-[#F4F3EF] group-hover:text-[#D92D20] dark:group-hover:text-[#EF4444] transition-colors line-clamp-2 break-words cursor-pointer"
                  >
                    {vid.title}
                  </button>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums">
                    <span className={gapColor}>{vid.gapText}</span>
                    <span aria-hidden="true" className="text-[#C7C4BC] dark:text-[#3A3A42]">·</span>
                    <span className="text-[#62605B] dark:text-[#9A9891]">{vid.durationFormatted}</span>
                    <span aria-hidden="true" className="text-[#C7C4BC] dark:text-[#3A3A42]">·</span>
                    <span className="text-[#62605B] dark:text-[#9A9891]">
                      {vid.publishedDate}, {vid.publishedTimeIST}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-[#62605B] dark:text-[#9A9891]">
                      <span>{vid.viewCount} views</span>
                      {vid.likeCount !== "0" && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{vid.likeCount} likes</span>
                        </>
                      )}
                      {vid.commentCount !== "0" && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{vid.commentCount} comments</span>
                        </>
                      )}
                    </div>

                    {/* Clean aligned action row */}
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectVideo(vid.id)}
                        className="px-3.5 py-1.5 min-h-[34px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] hover:border-[#141413] dark:hover:border-[#F4F3EF] text-xs font-medium text-[#141413] dark:text-[#F4F3EF] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Inspect
                      </button>
                      <a
                        href={`https://www.youtube.com/watch?v=${vid.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF] transition-colors"
                        aria-label="Open on YouTube"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {filteredVideos.length === 0 && (
            <div className="py-10 text-center text-sm text-[#62605B] dark:text-[#9A9891]">
              No uploads matching “{searchQuery}”.
            </div>
          )}
        </div>

        {/* Load More Pagination */}
        {onLoadMoreVideos && videos.length < totalVideosCount && (
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              onClick={onLoadMoreVideos}
              disabled={isLoadingMore}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] hover:border-[#141413] dark:hover:border-[#F4F3EF] text-xs sm:text-sm font-medium text-[#141413] dark:text-[#F4F3EF] transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoadingMore ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading more uploads...</span>
                </>
              ) : (
                <span>
                  Load more videos ({videos.length} / {totalVideosCountFormatted})
                </span>
              )}
            </button>
          </div>
        )}
      </section>

      {/* 06. Extended Channel Data (Playlists, Sections, Activities, Subscriptions, Channel Comments) */}
      <section className="space-y-5 pt-2">
        <div className="space-y-1">
          <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">
            06. Extended InnerTube Resources
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#141413] dark:text-[#F4F3EF]">
            Playlists, Shelves, Activity & Subscriptions
          </h2>
          <p className="text-xs sm:text-sm text-[#62605B] dark:text-[#9A9891]">
            Fetched key-free on demand and cached for 30 minutes to keep requests snappy.
          </p>
        </div>

        {/* Single-Row Scrollable Resource Selector (never wraps unevenly) */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#F3F1EB] dark:bg-[#17171C] border border-[#E6E4DD] dark:border-[#232328] overflow-x-auto no-scrollbar">
          {(
            [
              { id: "playlists", label: "Playlists" },
              { id: "sections", label: "Shelves" },
              { id: "activities", label: "Activities" },
              { id: "subscriptions", label: "Subscriptions" },
              { id: "comments", label: "Comments" },
            ] as Array<{ id: ExtendedTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => loadExtendedResource(item.id)}
              className={`px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeExtTab === item.id
                  ? "bg-white dark:bg-[#26262E] text-[#141413] dark:text-[#F4F3EF] shadow-xs"
                  : "text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {extLoading && (
          <div className="py-10 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] flex items-center justify-center gap-2 text-xs font-mono text-[#62605B] dark:text-[#9A9891]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading {activeExtTab}...</span>
          </div>
        )}

        {extError && (
          <div className="px-4 py-3 rounded-xl border border-[#D92D20]/30 bg-[#FEF3F2] dark:bg-[#2A1215] text-xs text-[#B42318] dark:text-[#FCA5A5]">
            {extError}
          </div>
        )}

        {/* Playlists & Inline Playlist Items */}
        {!extLoading && activeExtTab === "playlists" && playlists && (
          <div className="rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] divide-y divide-[#E6E4DD] dark:divide-[#232328] px-4 sm:px-5">
            {playlists.length === 0 ? (
              <p className="py-6 text-sm text-[#62605B] dark:text-[#9A9891]">
                No public playlists found for this channel.
              </p>
            ) : (
              playlists.map((pl) => {
                const isOpen = expandedPlaylistId === pl.id;
                const items = playlistItemsMap[pl.id];
                return (
                  <div key={pl.id} className="py-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => togglePlaylistItems(pl.id)}
                        className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer group"
                      >
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-[#62605B] shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-[#62605B] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#141413] dark:text-[#F4F3EF] group-hover:text-[#D92D20] dark:group-hover:text-[#EF4444] truncate">
                            {pl.title}
                          </p>
                          <p className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] tabular-nums">
                            {pl.itemCount} videos · ID: {pl.id}
                          </p>
                        </div>
                      </button>

                      <a
                        href={`https://www.youtube.com/playlist?list=${pl.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-mono text-[#62605B] hover:text-[#141413] dark:text-[#9A9891] dark:hover:text-[#F4F3EF] shrink-0"
                      >
                        Open
                      </a>
                    </div>

                    {isOpen && (
                      <div className="pl-7 space-y-2">
                        {loadingPlaylistId === pl.id ? (
                          <p className="text-xs font-mono text-[#62605B] dark:text-[#9A9891]">
                            Loading playlist items...
                          </p>
                        ) : items && items.length > 0 ? (
                          items.map((item: any, idx: number) => (
                            <div
                              key={item.id || idx}
                              className="flex items-center justify-between gap-3 py-1.5 text-xs border-t border-[#E6E4DD]/60 dark:border-[#232328]/60"
                            >
                              <button
                                type="button"
                                onClick={() => item.videoId && onSelectVideo(item.videoId)}
                                className="text-left text-[#141413] dark:text-[#F4F3EF] hover:text-[#D92D20] dark:hover:text-[#EF4444] truncate cursor-pointer"
                              >
                                <span className="font-mono text-[#62605B] dark:text-[#9A9891] mr-2 tabular-nums">
                                  {(idx + 1).toString().padStart(2, "0")}.
                                </span>
                                {item.title}
                              </button>
                              <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] shrink-0">
                                {item.publishedAt
                                  ? new Date(item.publishedAt).toLocaleDateString("en-US", {
                                      month: "short",
                                      day: "numeric",
                                      year: "numeric",
                                    })
                                  : ""}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-[#62605B] dark:text-[#9A9891]">
                            No public videos in this playlist.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Channel Sections */}
        {!extLoading && activeExtTab === "sections" && sections && (
          <div className="rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] divide-y divide-[#E6E4DD] dark:divide-[#232328] px-4 sm:px-5">
            {sections.length === 0 ? (
              <p className="py-6 text-sm text-[#62605B] dark:text-[#9A9891]">
                No homepage shelves declared by this channel.
              </p>
            ) : (
              sections.map((sec) => (
                <div key={sec.id} className="py-4 flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-medium text-[#141413] dark:text-[#F4F3EF] break-words">
                      {sec.title || sec.type}
                    </p>
                    <p className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
                      Type: {sec.type} · Position #{sec.position + 1}
                    </p>
                  </div>
                  <div className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] shrink-0">
                    {sec.playlists.length > 0 && <span>{sec.playlists.length} playlists</span>}
                    {sec.channels.length > 0 && <span>{sec.channels.length} featured channels</span>}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Channel Activities */}
        {!extLoading && activeExtTab === "activities" && activities && (
          <div className="rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] divide-y divide-[#E6E4DD] dark:divide-[#232328] px-4 sm:px-5">
            {activities.length === 0 ? (
              <p className="py-6 text-sm text-[#62605B] dark:text-[#9A9891]">
                No recent public activities returned.
              </p>
            ) : (
              activities.map((act) => (
                <div key={act.id} className="py-4 flex items-baseline justify-between gap-4 text-xs">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => act.videoId && onSelectVideo(act.videoId)}
                      className={`text-left text-sm font-medium text-[#141413] dark:text-[#F4F3EF] line-clamp-1 block w-full ${
                        act.videoId ? "hover:text-[#D92D20] dark:hover:text-[#EF4444] cursor-pointer" : ""
                      }`}
                    >
                      {act.title || act.type}
                    </button>
                    <p className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] truncate">
                      Event: {act.type}
                      {act.videoId ? ` · Video ${act.videoId}` : ""}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] shrink-0 whitespace-nowrap">
                    {act.publishedAt
                      ? new Date(act.publishedAt).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })
                      : ""}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {/* Channel Subscriptions */}
        {!extLoading && activeExtTab === "subscriptions" && subscriptions && (
          <div className="rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] divide-y divide-[#E6E4DD] dark:divide-[#232328] px-4 sm:px-5">
            {subscriptions.private ? (
              <p className="py-6 text-sm text-[#62605B] dark:text-[#9A9891]">
                {subscriptions.message || "This channel keeps its subscriptions private."}
              </p>
            ) : subscriptions.items.length === 0 ? (
              <p className="py-6 text-sm text-[#62605B] dark:text-[#9A9891]">
                No public subscriptions found.
              </p>
            ) : (
              subscriptions.items.map((sub) => (
                <div key={sub.id} className="py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {sub.thumbnailUrl && (
                      <img
                        src={sub.thumbnailUrl}
                        alt={sub.title}
                        className="w-9 h-9 rounded-full object-cover border border-[#E6E4DD] dark:border-[#232328] shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#141413] dark:text-[#F4F3EF] truncate">
                        {sub.title}
                      </p>
                      <p className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] truncate">
                        {sub.channelId}
                        {sub.totalItemCount ? ` · ${sub.totalItemCount} videos` : ""}
                      </p>
                    </div>
                  </div>
                  {onSelectChannel && sub.channelId && (
                    <button
                      type="button"
                      onClick={() => onSelectChannel(sub.channelId)}
                      className="text-xs font-medium text-[#141413] dark:text-[#F4F3EF] underline underline-offset-4 hover:text-[#D92D20] cursor-pointer shrink-0"
                    >
                      Inspect
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* Recent Channel Comments — Clean Separated Comment Cards */}
        {!extLoading && activeExtTab === "comments" && channelComments && (
          <div className="space-y-3">
            {channelComments.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328]">
                <p className="text-sm text-[#62605B] dark:text-[#9A9891]">
                  No public comments returned for this channel.
                </p>
              </div>
            ) : (
              channelComments.map((c: any) => {
                const authorLabel = c.authorDisplayName || "Viewer";
                const initial = authorLabel.replace(/^@/, "").charAt(0).toUpperCase() || "V";
                return (
                  <div
                    key={c.id}
                    className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] space-y-2.5 overflow-hidden"
                  >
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
                            })}`
                          : ""}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#42403C] dark:text-[#C8C6BE] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                      {c.textOriginal}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>
    </article>
  );
};
