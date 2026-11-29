import React, { useState, useEffect } from "react";
import { YouTubeEndpointManifestItem, YouTubeSearchResultItem } from "../types";
import { Search, Loader2, ArrowRight, ExternalLink, RefreshCw } from "lucide-react";
import { getClientCache, setClientCache, clearClientCache } from "../utils/clientCache";

interface YouTubeApiExplorerProps {
  mode: "search" | "endpoints";
  onOpenVideo: (videoId: string) => void;
  onOpenChannel: (channelId: string) => void;
  onNotify: (title: string, description?: string, type?: "success" | "error" | "info") => void;
}

type DirectoryTool = "trending" | "categories" | "regions" | "languages";

export const YouTubeApiExplorer: React.FC<YouTubeApiExplorerProps> = ({
  mode,
  onOpenVideo,
  onOpenChannel,
  onNotify,
}) => {
  // Search state (search.list)
  const [query, setQuery] = useState("");
  const [searchType, setSearchType] = useState<"video,channel,playlist" | "video" | "channel" | "playlist">(
    "video,channel,playlist"
  );
  const [searchOrder, setSearchOrder] = useState<"relevance" | "date" | "viewCount">("relevance");
  const [searchResults, setSearchResults] = useState<YouTubeSearchResultItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  // Endpoints directory state
  const [manifest, setManifest] = useState<YouTubeEndpointManifestItem[]>([]);
  const [cacheStats, setCacheStats] = useState<any>(null);
  const [activeTool, setActiveTool] = useState<DirectoryTool | null>(null);
  const [regionCode, setRegionCode] = useState("IN");
  const [toolLoading, setToolLoading] = useState(false);
  const [toolData, setToolData] = useState<any>(null);
  const [toolError, setToolError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "endpoints") return;
    fetch("/api/yt/endpoints")
      .then((r) => r.json())
      .then((json) => {
        setManifest(json.endpoints || []);
        setCacheStats(json.cacheStats || null);
      })
      .catch(() => {});
  }, [mode]);

  const handleRunSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;

    setSearchError(null);
    setHasSearched(true);

    const cacheKey = `yt_search_${q.toLowerCase()}_${searchType}_${searchOrder}`;
    const cached = getClientCache<YouTubeSearchResultItem[]>(cacheKey);
    if (cached) {
      setSearchResults(cached.data);
      onNotify("Loaded from Cache", `Instant search results for "${q}"`, "info");
      return;
    }

    setSearchLoading(true);
    try {
      const qs = new URLSearchParams({
        q,
        type: searchType,
        order: searchOrder,
        maxResults: "15",
      });
      const res = await fetch(`/api/yt/search?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Search failed");
      const items = json.items || [];
      setSearchResults(items);
      setClientCache(cacheKey, items);
    } catch (err: any) {
      setSearchError(err.message || "Search failed.");
    } finally {
      setSearchLoading(false);
    }
  };

  const loadDirectoryTool = async (tool: DirectoryTool, region = regionCode) => {
    setActiveTool(tool);
    setToolError(null);

    const cacheKey = `dir_${tool}_${region}`;
    const cached = getClientCache(cacheKey);
    if (cached) {
      setToolData(cached.data);
      return;
    }

    setToolLoading(true);
    try {
      const urlMap: Record<DirectoryTool, string> = {
        trending: `/api/yt/videos?regionCode=${encodeURIComponent(region)}&maxResults=12`,
        categories: `/api/yt/video-categories?regionCode=${encodeURIComponent(region)}`,
        regions: `/api/yt/i18n-regions?hl=en_US`,
        languages: `/api/yt/i18n-languages?hl=en_US`,
      };
      const res = await fetch(urlMap[tool]);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Failed to load ${tool}`);
      const items = json.items || [];
      setToolData(items);
      setClientCache(cacheKey, items);
    } catch (err: any) {
      setToolError(err.message || "Request failed.");
    } finally {
      setToolLoading(false);
    }
  };

  const handleClearLocalCache = () => {
    clearClientCache();
    onNotify("Local Cache Cleared", "Next requests will fetch fresh data from the server.", "info");
  };

  if (mode === "search") {
    return (
      <section className="space-y-8 animate-fadeIn pb-16">
        <div className="space-y-2 max-w-2xl">
          <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">
            Key-Free InnerTube Search · Cached 30m
          </p>
          <h1
            className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#141413] dark:text-[#F4F3EF]"
            style={{ textWrap: "balance" }}
          >
            Search channels, videos, and playlists.
          </h1>
          <p className="text-sm text-[#62605B] dark:text-[#9A9891]">
            Select any result to open its complete dossier immediately.
          </p>
        </div>

        <form onSubmit={handleRunSearch} className="space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-1.5 rounded-xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] focus-within:border-[#141413] dark:focus-within:border-[#F4F3EF] transition-colors">
            <div className="flex flex-1 items-center px-2.5 min-w-0">
              <Search className="w-4 h-4 text-[#62605B] dark:text-[#9A9891] shrink-0 mr-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any creator, topic, or video title..."
                className="w-full bg-transparent py-2.5 text-sm text-[#141413] dark:text-[#F4F3EF] placeholder-[#8A8881] focus:outline-none min-w-0"
              />
            </div>

            <button
              type="submit"
              disabled={searchLoading || !query.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#141413] hover:bg-[#2A2A28] dark:bg-[#F4F3EF] dark:hover:bg-[#E2E0D8] text-white dark:text-[#141413] disabled:opacity-45 font-semibold text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {searchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
              <span>{searchLoading ? "Searching" : "Search"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 rounded-lg bg-[#F3F1EB] dark:bg-[#17171C] border border-[#E6E4DD] dark:border-[#232328]">
              {(
                [
                  { id: "video,channel,playlist", label: "All" },
                  { id: "channel", label: "Channels" },
                  { id: "video", label: "Videos" },
                  { id: "playlist", label: "Playlists" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSearchType(t.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    searchType === t.id
                      ? "bg-white dark:bg-[#26262E] text-[#141413] dark:text-[#F4F3EF] shadow-xs"
                      : "text-[#62605B] dark:text-[#9A9891]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <select
              value={searchOrder}
              onChange={(e: any) => setSearchOrder(e.target.value)}
              className="min-h-[36px] bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] rounded-lg px-3 py-1.5 text-xs font-medium text-[#141413] dark:text-[#F4F3EF] cursor-pointer"
            >
              <option value="relevance" className="bg-white dark:bg-[#131316]">Sort: Relevance</option>
              <option value="date" className="bg-white dark:bg-[#131316]">Sort: Newest</option>
              <option value="viewCount" className="bg-white dark:bg-[#131316]">Sort: Most Viewed</option>
            </select>
          </div>
        </form>

        {searchError && (
          <div className="px-4 py-3 rounded-lg border border-[#D92D20]/30 bg-[#FEF3F2] dark:bg-[#2A1215] text-xs text-[#B42318] dark:text-[#FCA5A5]">
            {searchError}
          </div>
        )}

        {hasSearched && !searchLoading && (
          <div className="divide-y divide-[#E6E4DD] dark:divide-[#232328] border-y border-[#E6E4DD] dark:border-[#232328]">
            {searchResults.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#62605B] dark:text-[#9A9891]">
                No results found.
              </p>
            ) : (
              searchResults.map((item) => (
                <div key={`${item.kind}_${item.id}`} className="py-4 flex flex-col sm:flex-row sm:items-center gap-4">
                  {item.thumbnailUrl && (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className={`object-cover border border-[#E6E4DD] dark:border-[#232328] shrink-0 ${
                        item.kind === "channel"
                          ? "w-14 h-14 rounded-full"
                          : "w-full sm:w-36 aspect-video rounded-lg"
                      }`}
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
                      {item.kind === "channel" ? "Channel" : item.kind === "playlist" ? "Playlist" : "Video"} ·{" "}
                      {item.channelTitle}
                    </p>
                    <h3 className="text-[15px] font-semibold text-[#141413] dark:text-[#F4F3EF] line-clamp-2">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-xs text-[#62605B] dark:text-[#9A9891] line-clamp-2">
                        {item.description}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 self-end sm:self-center">
                    {item.kind === "channel" ? (
                      <button
                        type="button"
                        onClick={() => onOpenChannel(item.id)}
                        className="px-4 py-2 min-h-[38px] rounded-lg bg-[#141413] dark:bg-[#F4F3EF] text-white dark:text-[#141413] text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Open Channel
                      </button>
                    ) : item.kind === "video" ? (
                      <button
                        type="button"
                        onClick={() => onOpenVideo(item.id)}
                        className="px-4 py-2 min-h-[38px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:border-[#141413] dark:hover:border-[#F4F3EF] cursor-pointer whitespace-nowrap"
                      >
                        Inspect Video
                      </button>
                    ) : (
                      <a
                        href={`https://www.youtube.com/playlist?list=${item.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] text-xs font-medium text-[#141413] dark:text-[#F4F3EF] whitespace-nowrap"
                      >
                        <span>Playlist</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </section>
    );
  }

  // API Directory Mode
  return (
    <section className="space-y-10 animate-fadeIn pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E6E4DD] dark:border-[#232328]">
        <div className="space-y-2 max-w-2xl">
          <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891]">
            Zero API Key Required · {manifest.length || 14} Endpoints
          </p>
          <h1
            className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#141413] dark:text-[#F4F3EF]"
            style={{ textWrap: "balance" }}
          >
            Key-Free InnerTube Directory
          </h1>
          <p className="text-sm text-[#62605B] dark:text-[#9A9891]">
            All 14 public YouTube &amp; YouTube Music intelligence modules powered by key-free InnerTube with persistent browser caching, 30m–24h server caching, and upstream-only rate limiting.
          </p>
        </div>

        <button
          type="button"
          onClick={handleClearLocalCache}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:border-[#141413] dark:hover:border-[#F4F3EF] transition-colors self-start sm:self-auto whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Clear Browser Cache</span>
        </button>
      </div>

      {/* Cache & Rate Limit Policy Summary */}
      {cacheStats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pb-8 border-b border-[#E6E4DD] dark:border-[#232328]">
          <div>
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Default Cache TTL</span>
            <p className="font-mono text-xl font-semibold tabular-nums mt-0.5">
              {cacheStats.defaultTtlMinutes} min
            </p>
          </div>
          <div>
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Reference Cache</span>
            <p className="font-mono text-xl font-semibold tabular-nums mt-0.5">
              {cacheStats.staticTtlHours} hours
            </p>
          </div>
          <div>
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Fresh Rate Limit</span>
            <p className="font-mono text-xl font-semibold tabular-nums mt-0.5">
              {cacheStats.maxFreshRequestsPerWindow} / {cacheStats.rateLimitWindowSeconds}s
            </p>
          </div>
          <div>
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Cached Keys</span>
            <p className="font-mono text-xl font-semibold tabular-nums mt-0.5">
              {cacheStats.activeCachedKeys}
            </p>
          </div>
        </div>
      )}

      {/* Interactive Reference Data Inspector (Trending, Categories, Regions, Languages) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-medium text-[#141413] dark:text-[#F4F3EF]">
            Live Endpoint Inspector
          </h2>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono text-[#62605B] dark:text-[#9A9891]">Region:</span>
            <select
              value={regionCode}
              onChange={(e) => {
                const next = e.target.value;
                setRegionCode(next);
                if (activeTool === "trending" || activeTool === "categories") {
                  loadDirectoryTool(activeTool, next);
                }
              }}
              className="min-h-[36px] bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] rounded-lg px-2.5 py-1 font-mono text-xs text-[#141413] dark:text-[#F4F3EF]"
            >
              <option value="IN" className="bg-white dark:bg-[#131316]">IN (India)</option>
              <option value="US" className="bg-white dark:bg-[#131316]">US (United States)</option>
              <option value="GB" className="bg-white dark:bg-[#131316]">GB (United Kingdom)</option>
              <option value="JP" className="bg-white dark:bg-[#131316]">JP (Japan)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#F3F1EB] dark:bg-[#17171C] border border-[#E6E4DD] dark:border-[#232328]">
          {(
            [
              { id: "trending", label: "Trending Videos" },
              { id: "categories", label: "Video Categories" },
              { id: "regions", label: "Regions (i18n)" },
              { id: "languages", label: "Languages (i18n)" },
            ] as Array<{ id: DirectoryTool; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => loadDirectoryTool(t.id)}
              className={`px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeTool === t.id
                  ? "bg-white dark:bg-[#26262E] text-[#141413] dark:text-[#F4F3EF] shadow-xs"
                  : "text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {toolLoading && (
          <div className="py-6 flex items-center gap-2 text-xs font-mono text-[#62605B] dark:text-[#9A9891]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading {activeTool}...</span>
          </div>
        )}

        {toolError && (
          <div className="px-4 py-3 rounded-lg border border-[#D92D20]/30 bg-[#FEF3F2] dark:bg-[#2A1215] text-xs text-[#B42318] dark:text-[#FCA5A5]">
            {toolError}
          </div>
        )}

        {!toolLoading && activeTool === "trending" && Array.isArray(toolData) && (
          <div className="divide-y divide-[#E6E4DD] dark:divide-[#232328] border-y border-[#E6E4DD] dark:border-[#232328]">
            {toolData.map((v: any, i: number) => (
              <div key={v.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => onOpenVideo(v.id)}
                  className="text-left min-w-0 flex-1 group cursor-pointer"
                >
                  <p className="text-sm font-medium text-[#141413] dark:text-[#F4F3EF] group-hover:text-[#D92D20] truncate">
                    <span className="font-mono text-[#62605B] dark:text-[#9A9891] mr-2 tabular-nums">
                      {(i + 1).toString().padStart(2, "0")}.
                    </span>
                    {v.title}
                  </p>
                  <p className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] pl-6 tabular-nums">
                    {v.channelTitle} · {v.duration} · {Number(v.viewCount || 0).toLocaleString()} views
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenVideo(v.id)}
                  className="text-xs font-medium text-[#141413] dark:text-[#F4F3EF] underline underline-offset-4 shrink-0 cursor-pointer"
                >
                  Inspect
                </button>
              </div>
            ))}
          </div>
        )}

        {!toolLoading && activeTool === "categories" && Array.isArray(toolData) && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2.5 py-4 border-y border-[#E6E4DD] dark:border-[#232328] text-xs">
            {toolData.map((cat: any) => (
              <div key={cat.id} className="flex items-baseline gap-2">
                <span className="font-mono text-[#62605B] dark:text-[#9A9891] tabular-nums w-6">
                  {cat.id}
                </span>
                <span className="text-[#141413] dark:text-[#F4F3EF]">{cat.title}</span>
              </div>
            ))}
          </div>
        )}

        {!toolLoading && (activeTool === "regions" || activeTool === "languages") && Array.isArray(toolData) && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 py-4 border-y border-[#E6E4DD] dark:border-[#232328] text-xs max-h-80 overflow-y-auto">
            {toolData.map((entry: any) => (
              <div key={entry.id} className="flex items-baseline gap-2">
                <span className="font-mono text-[#62605B] dark:text-[#9A9891] w-12 shrink-0">
                  {entry.gl || entry.hl}
                </span>
                <span className="text-[#141413] dark:text-[#F4F3EF] truncate">{entry.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Complete Table of All 14 Implemented Endpoints */}
      <div className="space-y-4">
        <h2 className="font-display text-2xl font-medium text-[#141413] dark:text-[#F4F3EF]">
          All 14 Implemented Endpoints
        </h2>
        <div className="divide-y divide-[#E6E4DD] dark:divide-[#232328] border-y border-[#E6E4DD] dark:border-[#232328]">
          {manifest.map((ep, idx) => (
            <div key={ep.id} className="py-4 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-baseline">
              <div className="md:col-span-4 space-y-0.5">
                <p className="font-mono text-xs font-semibold text-[#141413] dark:text-[#F4F3EF]">
                  <span className="text-[#62605B] dark:text-[#9A9891] mr-2 tabular-nums">
                    {(idx + 1).toString().padStart(2, "0")}.
                  </span>
                  {ep.resource}
                </p>
                <p className="font-mono text-[11px] text-[#D92D20] dark:text-[#EF4444]">
                  {ep.proxyRoute}
                </p>
              </div>

              <div className="md:col-span-6 space-y-1">
                <p className="text-xs sm:text-[13px] text-[#42403C] dark:text-[#C8C6BE] leading-relaxed">
                  {ep.description}
                </p>
                <p className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
                  Parts: {ep.parts}
                </p>
              </div>

              <div className="md:col-span-2 md:text-right font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] tabular-nums">
                Cache {ep.cacheTtlMinutes >= 60 ? `${ep.cacheTtlMinutes / 60}h` : `${ep.cacheTtlMinutes}m`}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
