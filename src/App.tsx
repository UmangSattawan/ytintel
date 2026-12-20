import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { Header, AppSection } from "./components/Header";
import { UrlInputBar } from "./components/UrlInputBar";
import { ChannelAnalyticsView } from "./components/ChannelAnalyticsView";
import { VideoTelegraphReport } from "./components/VideoTelegraphReport";
import { YouTubeApiExplorer } from "./components/YouTubeApiExplorer";
import { GithubCreatorCard } from "./components/GithubCreatorCard";
import { ToastContainer, ToastMessage } from "./components/Toast";
import { SkeletonLoader } from "./components/SkeletonLoader";
import { VideoExtractionResult, FullChannelAnalysisResult } from "./types";
import { getClientCache, setClientCache } from "./utils/clientCache";
import { ArrowLeft, ArrowRight } from "lucide-react";

const THEME_STORAGE_KEY = "ytintel_theme";
const RECENT_STORAGE_KEY = "ytintel_recent_v1";

interface RecentItem {
  id: string;
  title: string;
  type: "channel" | "video";
  timestamp: number;
}

function loadRecentFromStorage(): RecentItem[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export default function App() {
  // Editorial Light default, with persistent Dark toggle
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === "dark";
    } catch {
      return false;
    }
  });

  const [activeSection, setActiveSection] = useState<AppSection>("dossier");

  const [videoData, setVideoData] = useState<VideoExtractionResult | null>(null);
  const [channelData, setChannelData] = useState<FullChannelAnalysisResult | null>(null);
  const [channelCachedAt, setChannelCachedAt] = useState<number | string | undefined>(undefined);
  const [videoCachedAt, setVideoCachedAt] = useState<number | string | undefined>(undefined);

  const [viewMode, setViewMode] = useState<"video" | "channel">("channel");
  const [currentQuery, setCurrentQuery] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingChannel, setIsLoadingChannel] = useState(false);
  const [isLoadingMoreVideos, setIsLoadingMoreVideos] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Anti-spam cooldown applies ONLY to fresh upstream API requests (cache hits bypass cooldown)
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  // Global Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Recent lookups persisted in localStorage
  const [recentExtractions, setRecentExtractions] = useState<RecentItem[]>(loadRecentFromStorage);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentExtractions));
    } catch {
      // Ignore storage errors
    }
  }, [recentExtractions]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const interval = setInterval(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldownSeconds]);

  const scrollToTop = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const addToast = (
    title: string,
    description?: string,
    type: "success" | "error" | "info" = "info"
  ) => {
    const id = Date.now().toString() + Math.random().toString(36).substring(2, 6);
    setToasts((prev) => [...prev, { id, title, description, type }]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const pushRecent = (id: string, title: string, type: "channel" | "video") => {
    setRecentExtractions((prev) => {
      const filtered = prev.filter((item) => item.id.toLowerCase() !== id.toLowerCase());
      return [{ id, title, type, timestamp: Date.now() }, ...filtered].slice(0, 6);
    });
  };

  const handleResetHome = () => {
    setActiveSection("dossier");
    setVideoData(null);
    setChannelData(null);
    setChannelCachedAt(undefined);
    setVideoCachedAt(undefined);
    setError(null);
    setCurrentQuery("");
    scrollToTop();
  };

  const handleAnalyzeChannel = async (channelInput: string, forceRefresh = false) => {
    const trimmed = channelInput.trim();
    if (!trimmed) return;

    setActiveSection("dossier");
    setCurrentQuery(trimmed);

    const normalizedKey = `channel_${trimmed.toLowerCase()}`;

    // 1. Check persistent browser cache FIRST (0 network calls, 0 cooldown)
    if (!forceRefresh) {
      const cached = getClientCache<FullChannelAnalysisResult>(normalizedKey);
      if (cached) {
        setChannelData(cached.data);
        setChannelCachedAt(cached.savedAt);
        setViewMode("channel");
        setError(null);
        scrollToTop();
        addToast("Loaded from cache", cached.data.channel.title, "info");
        return;
      }
    }

    // 2. Enforce anti-spam cooldown only before fresh network call
    if (cooldownSeconds > 0) {
      addToast("Rate limit active", `Please wait ${cooldownSeconds}s before requesting fresh data.`, "info");
      return;
    }

    if (forceRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
      setIsLoadingChannel(true);
    }
    setError(null);
    setCooldownSeconds(0);

    try {
      const response = await fetch("/api/channel/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: trimmed, forceRefresh }),
      });

      const data = await response.json();
      if (!response.ok) {
        if (response.status === 429) {
          setCooldownSeconds(data.retryAfter || 6);
          throw new Error(data.error || "Rate limit reached. Please wait a few seconds.");
        }
        throw new Error(data.error || "Failed to extract channel dossier.");
      }

      const timestamp = data.cachedAt || Date.now();
      setChannelData(data);
      setChannelCachedAt(timestamp);
      setViewMode("channel");
      scrollToTop();

      // Store under query key, channel ID, and custom handle so future lookups always hit cache
      setClientCache(normalizedKey, data);
      setClientCache(`query_${trimmed.toLowerCase()}`, { type: "channel", data });
      if (data.channel?.id) {
        setClientCache(`channel_${data.channel.id.toLowerCase()}`, data);
        setClientCache(`query_${data.channel.id.toLowerCase()}`, { type: "channel", data });
      }
      if (data.channel?.customUrl) {
        setClientCache(`channel_${data.channel.customUrl.toLowerCase()}`, data);
        setClientCache(`query_${data.channel.customUrl.toLowerCase()}`, { type: "channel", data });
      }

      pushRecent(data.channel?.customUrl || data.channel?.id || trimmed, data.channel.title, "channel");

      addToast(
        data.fromCache ? "Loaded from server cache" : "Channel dossier ready",
        `${data.channel.title} · ${data.totalVideosCountFormatted} uploads`,
        data.fromCache ? "info" : "success"
      );
    } catch (err: any) {
      const errMsg = err?.message || "Failed to load channel intelligence.";
      setError(errMsg);
      addToast("Channel load failed", errMsg, "error");
    } finally {
      setIsLoading(false);
      setIsLoadingChannel(false);
      setIsRefreshing(false);
    }
  };

  const handleLoadMoreVideos = async () => {
    if (!channelData || !channelData.nextPageToken || isLoadingMoreVideos) return;
    setIsLoadingMoreVideos(true);

    try {
      const response = await fetch("/api/channel/more-videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: channelData.channel.id,
          uploadsPlaylistId: (channelData as any).uploadsPlaylistId,
          pageToken: channelData.nextPageToken,
          existingVideos: channelData.videos,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to load more videos.");
      }

      setChannelData((prev) => {
        if (!prev) return null;
        const updated: FullChannelAnalysisResult = {
          ...prev,
          loadedVideosCount: data.totalLoaded,
          videos: data.videos,
          nextPageToken: data.nextPageToken,
          schedule: data.schedule,
          gapAnalysis: data.gapAnalysis,
          durationAnalysis: data.durationAnalysis,
        };

        // Update browser cache with expanded timeline
        if (currentQuery) {
          setClientCache(`channel_${currentQuery.toLowerCase()}`, updated);
          setClientCache(`query_${currentQuery.toLowerCase()}`, { type: "channel", data: updated });
        }
        if (updated.channel?.id) {
          setClientCache(`channel_${updated.channel.id.toLowerCase()}`, updated);
        }
        return updated;
      });

      addToast("Timeline expanded", `Loaded ${data.newVideosCount} more videos (Total: ${data.totalLoaded})`, "success");
    } catch (err: any) {
      addToast("Load failed", err?.message || "Failed to load more videos.", "error");
    } finally {
      setIsLoadingMoreVideos(false);
    }
  };

  const handleExtract = async (urlOrId: string, forceRefresh = false) => {
    const trimmed = urlOrId.trim();
    if (!trimmed) return;

    setActiveSection("dossier");
    setCurrentQuery(trimmed);

    const queryKey = `query_${trimmed.toLowerCase()}`;

    // 1. Check persistent browser cache first (bypass cooldown completely)
    if (!forceRefresh) {
      const cachedQuery = getClientCache<{ type: "channel" | "video"; data: any }>(queryKey);
      if (cachedQuery) {
        if (cachedQuery.data.type === "channel") {
          setChannelData(cachedQuery.data.data);
          setChannelCachedAt(cachedQuery.savedAt);
          setViewMode("channel");
        } else {
          setVideoData(cachedQuery.data.data);
          setVideoCachedAt(cachedQuery.savedAt);
          setViewMode("video");
        }
        setError(null);
        scrollToTop();
        addToast("Loaded from cache", "Instant result loaded without calling API.", "info");
        return;
      }

      const cachedVideo = getClientCache<VideoExtractionResult>(`video_${trimmed.toLowerCase()}`);
      if (cachedVideo) {
        setVideoData(cachedVideo.data);
        setVideoCachedAt(cachedVideo.savedAt);
        setViewMode("video");
        setError(null);
        scrollToTop();
        addToast("Loaded from cache", cachedVideo.data.snippet.title, "info");
        return;
      }
    }

    // 2. Direct channel detection
    const isLikelyChannel =
      trimmed.startsWith("@") ||
      trimmed.includes("youtube.com/@") ||
      trimmed.includes("youtube.com/channel/") ||
      trimmed.includes("youtube.com/c/") ||
      trimmed.includes("youtube.com/user/") ||
      (/^UC[a-zA-Z0-9_-]{22}$/.test(trimmed) && !trimmed.includes("watch?v="));

    if (isLikelyChannel) {
      await handleAnalyzeChannel(trimmed, forceRefresh);
      return;
    }

    // 3. Enforce cooldown only on uncached upstream calls
    if (cooldownSeconds > 0) {
      addToast("Rate limit active", `Please wait ${cooldownSeconds}s before requesting fresh data.`, "info");
      return;
    }

    if (forceRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setError(null);
    setCooldownSeconds(0);

    try {
      const response = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed, forceRefresh }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 429) {
          setCooldownSeconds(data.retryAfter || 6);
          throw new Error(data.error || "Rate limit reached. Please wait a few seconds.");
        }
        throw new Error(data.error || data.message || "Failed to extract YouTube metadata.");
      }

      if (data.isChannel && data.channelData) {
        const timestamp = data.cachedAt || Date.now();
        setChannelData(data.channelData);
        setChannelCachedAt(timestamp);
        setViewMode("channel");
        scrollToTop();
        setClientCache(queryKey, { type: "channel", data: data.channelData });
        setClientCache(`channel_${trimmed.toLowerCase()}`, data.channelData);
        pushRecent(
          data.channelData.channel?.customUrl || data.channelData.channel?.id || trimmed,
          data.channelData.channel.title,
          "channel"
        );
        addToast("Channel dossier ready", data.channelData.channel.title, "success");
        return;
      }

      const timestamp = data.cachedAt || Date.now();
      setVideoData(data);
      setVideoCachedAt(timestamp);
      setViewMode("video");
      scrollToTop();

      setClientCache(queryKey, { type: "video", data });
      if (data.videoId) {
        setClientCache(`video_${data.videoId.toLowerCase()}`, data);
        setClientCache(`query_${data.videoId.toLowerCase()}`, { type: "video", data });
      }

      pushRecent(data.videoId, data.snippet.title, "video");
      addToast(
        data.fromCache ? "Loaded from server cache" : "Video dossier ready",
        data.snippet.title,
        data.fromCache ? "info" : "success"
      );
    } catch (err: any) {
      const errMsg = err?.message || "Failed to extract metadata.";
      setError(errMsg);
      addToast("Analysis failed", errMsg, "error");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const hasLoadedDossier = Boolean(channelData || videoData);

  return (
    <MotionConfig reducedMotion="user">
    <div className="h-full h-[100dvh] w-full bg-[var(--canvas)] text-[var(--ink)] flex flex-col overflow-hidden font-sans selection:bg-[#141413] selection:text-[#FAF9F6] dark:selection:bg-[#F4F3EF] dark:selection:text-[#0B0B0C]">
      {/* Fixed Material 3 App Bar + Mobile Bottom Nav */}
      <Header
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          scrollToTop();
        }}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onResetHome={handleResetHome}
      />

      {/* Native-Frozen Single Internal Scroll Viewport */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto overscroll-none"
      >
        <main className="mx-auto max-w-4xl px-4 sm:px-6 pt-6 sm:pt-10 pb-28 md:pb-16 space-y-7">
          <AnimatePresence mode="wait">
          {/* DOSSIER SECTION */}
          {activeSection === "dossier" && (
            <motion.div
              key="section-dossier"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="space-y-7"
            >
              <section className="space-y-4">
                <UrlInputBar
                  onExtract={(val) => handleExtract(val)}
                  isLoading={isLoading || isLoadingChannel}
                  error={error}
                  cooldownSeconds={cooldownSeconds}
                  compact={hasLoadedDossier}
                />

                {/* Material 3 Recent Lookup Chips */}
                {recentExtractions.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    <span className="shrink-0 text-xs font-medium text-[var(--muted)]">Recent:</span>
                    {recentExtractions.map((item) => (
                      <motion.button
                        key={item.id}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => handleExtract(item.id)}
                        className="shrink-0 rounded-full bg-[var(--surface)] border border-[var(--hairline)] px-3 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] truncate max-w-[190px] transition-colors cursor-pointer"
                        title={item.title}
                      >
                        {item.title}
                      </motion.button>
                    ))}
                  </div>
                )}
              </section>

              {/* Material 3 Segmented Switcher when both Channel & Video have been inspected */}
              {videoData && channelData && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-container-low)] p-1 border border-[var(--hairline)] text-xs sm:text-sm">
                    <button
                      type="button"
                      onClick={() => setViewMode("channel")}
                      className={`relative rounded-full px-4 py-1.5 font-medium transition-colors cursor-pointer ${
                        viewMode === "channel"
                          ? "bg-[var(--surface)] text-[var(--ink)] shadow-sm font-semibold"
                          : "text-[var(--muted)] hover:text-[var(--ink)]"
                      }`}
                    >
                      Channel · {channelData.channel.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("video")}
                      className={`relative rounded-full px-4 py-1.5 font-medium transition-colors cursor-pointer ${
                        viewMode === "video"
                          ? "bg-[var(--surface)] text-[var(--ink)] shadow-sm font-semibold"
                          : "text-[var(--muted)] hover:text-[var(--ink)]"
                      }`}
                    >
                      Video Dossier
                    </button>
                  </div>

                  {viewMode === "channel" && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setViewMode("video")}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-container-low)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-container)] transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="size-3.5" />
                      <span>Back to video</span>
                    </motion.button>
                  )}
                </div>
              )}

              {/* Loading Skeleton */}
              {(isLoading || isLoadingChannel) && <SkeletonLoader />}

              {/* Material 3 Tonal Feature Cards */}
              {!isLoading && !isLoadingChannel && !hasLoadedDossier && (
                <section className="pt-2 space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {[
                      {
                        num: "01",
                        title: "Upload Schedule in IST",
                        desc: "Resolves any @handle or URL automatically, then computes typical upload time in Indian Standard Time.",
                      },
                      {
                        num: "02",
                        title: "Consecutive Gap Graph",
                        desc: "Tracks day-by-day upload intervals across the timeline, highlighting cadence, hiatuses, and durations.",
                      },
                      {
                        num: "03",
                        title: "Live Creator Engine",
                        desc: "Fetches comments, playlists, captions, and SEO audits live from YouTube — zero API key and zero cache.",
                      },
                    ].map((card, i) => (
                      <motion.div
                        key={card.num}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, delay: Math.min(i, 4) * 0.04, ease: "easeOut" }}
                        className="rounded-3xl bg-[var(--surface-container-low)] border border-[var(--hairline)] p-5 space-y-2.5"
                      >
                        <span className="inline-flex items-center rounded-full bg-[var(--accent-container)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
                          {card.num}
                        </span>
                        <h2 className="font-display text-lg font-semibold text-[var(--ink)] text-balance">
                          {card.title}
                        </h2>
                        <p className="text-sm text-[var(--muted)] leading-relaxed text-pretty">
                          {card.desc}
                        </p>
                      </motion.div>
                    ))}
                  </div>

                  {/* Material 3 Tonal Action Strip */}
                  <div className="rounded-3xl bg-[var(--surface)] border border-[var(--hairline)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <p className="text-xs sm:text-sm text-[var(--muted)] text-pretty">
                      14 key-free YouTube modules — search, playlists, captions, live comments, regions, and trending.
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => {
                          setActiveSection("search");
                          scrollToTop();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-container-low)] hover:bg-[var(--surface-container)] border border-[var(--hairline)] px-4 py-2 text-xs font-semibold text-[var(--ink)] transition-colors cursor-pointer"
                      >
                        <span>Search</span>
                        <ArrowRight className="size-3.5" />
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => {
                          setActiveSection("endpoints");
                          scrollToTop();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-container)] px-4 py-2 text-xs font-semibold text-[var(--accent)] hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        <span>API Directory</span>
                        <ArrowRight className="size-3.5" />
                      </motion.button>
                    </div>
                  </div>
                </section>
              )}

              {/* Channel Dossier */}
              {!isLoading && !isLoadingChannel && viewMode === "channel" && channelData && (
                <ChannelAnalyticsView
                  channelData={channelData}
                  onSelectVideo={(vId) => handleExtract(vId)}
                  onSelectChannel={(chId) => handleAnalyzeChannel(chId)}
                  onLoadMoreVideos={handleLoadMoreVideos}
                  isLoadingMore={isLoadingMoreVideos}
                  onRefreshChannel={() =>
                    handleAnalyzeChannel(currentQuery || channelData.channel.id, true)
                  }
                  isRefreshing={isRefreshing}
                  cachedAt={channelCachedAt}
                />
              )}

              {/* Video Dossier */}
              {!isLoading && !isLoadingChannel && viewMode === "video" && videoData && (
                <VideoTelegraphReport
                  data={videoData}
                  onAnalyzeChannel={(chIdOrHandle) => handleAnalyzeChannel(chIdOrHandle)}
                  onRefreshVideo={() =>
                    handleExtract(currentQuery || videoData.videoId, true)
                  }
                  isRefreshing={isRefreshing}
                  cachedAt={videoCachedAt}
                />
              )}
            </motion.div>
          )}

          {/* SEARCH & API DIRECTORY SECTIONS */}
          {(activeSection === "search" || activeSection === "endpoints") && (
            <motion.div
              key={`section-${activeSection}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <YouTubeApiExplorer
                mode={activeSection}
                onOpenVideo={(videoId) => handleExtract(videoId)}
                onOpenChannel={(channelId) => handleAnalyzeChannel(channelId)}
                onNotify={addToast}
              />
            </motion.div>
          )}
          </AnimatePresence>

          {/* Minimal Editorial Footer + GitHub Creator Card */}
          <footer className="border-t border-[var(--hairline)] pt-8 pb-6 space-y-6 text-xs text-[var(--muted)]">
            <GithubCreatorCard />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-semibold text-[var(--ink)]">
                  YTIntel
                </span>
                <span aria-hidden="true">·</span>
                <span>Live Key-Free YouTube Intelligence</span>
              </div>

              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection("dossier");
                    scrollToTop();
                  }}
                  className="hover:text-[var(--ink)] transition-colors cursor-pointer"
                >
                  Dossier
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection("search");
                    scrollToTop();
                  }}
                  className="hover:text-[var(--ink)] transition-colors cursor-pointer"
                >
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection("endpoints");
                    scrollToTop();
                  }}
                  className="hover:text-[var(--ink)] transition-colors cursor-pointer"
                >
                  API Directory
                </button>
              </div>
            </div>
          </footer>
        </main>
      </div>

      {/* Global Toast Notification Container */}
      <ToastContainer toasts={toasts} onDismiss={removeToast} onClose={removeToast} />
    </div>
    </MotionConfig>
  );
}
