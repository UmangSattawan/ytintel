import express from "express";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";
// (vite is loaded dynamically only in non-production mode)
import { GoogleGenAI, Type } from "@google/genai";
import {
  buildLocalCreatorAnalysis,
  fetchNoApiChannelActivities,
  fetchNoApiChannelPlaylists,
  fetchNoApiChannelSections,
  fetchNoApiChannelVideos,
  fetchNoApiComments,
  fetchNoApiPlaylistItems,
  fetchNoApiTrending,
  fetchNoApiVideoItem,
  resolveNoApiChannelItem,
  searchNoApiYouTube
} from "./noApiYouTube";
import { EMBEDDED_UI } from "./embeddedUi";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "5mb" }));

// YouTube API Key from env or user default
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || "YOUR_YOUTUBE_API";
const HAS_YT_API_KEY = Boolean(YOUTUBE_API_KEY && YOUTUBE_API_KEY !== "YOUR_YOUTUBE_API");

// Category Fallback Map
const CATEGORY_MAP: Record<string, string> = {
  "1": "Film & Animation",
  "2": "Autos & Vehicles",
  "10": "Music",
  "15": "Pets & Animals",
  "17": "Sports",
  "18": "Short Movies",
  "19": "Travel & Events",
  "20": "Gaming",
  "21": "Videoblogging",
  "22": "People & Blogs",
  "23": "Comedy",
  "24": "Entertainment",
  "25": "News & Politics",
  "26": "Howto & Style",
  "27": "Education",
  "28": "Science & Technology",
  "29": "Nonprofits & Activism",
  "30": "Movies",
  "31": "Anime/Animation",
  "32": "Action/Adventure",
  "33": "Classics",
  "34": "Comedy",
  "35": "Documentary",
  "36": "Drama",
  "37": "Family",
  "38": "Foreign",
  "39": "Horror",
  "40": "Sci-Fi/Fantasy",
  "41": "Thriller",
  "42": "Shorts",
  "43": "Shows",
  "44": "Trailers"
};

// In-Memory Cache with TTL, LRU cap, and in-flight deduplication to minimize YouTube API quota usage
interface CacheEntry {
  data: any;
  expiry: number;
  cachedAt: string;
}

const cache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<any>>();
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes for videos, channels, playlists, search, comments
const STATIC_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours for categories, languages, regions
const MAX_CACHE_ENTRIES = 350;

function getCacheEntry(key: string): CacheEntry | null {
  const cached = cache.get(key);
  if (cached && cached.expiry > Date.now()) {
    return cached;
  }
  if (cached) cache.delete(key);
  return null;
}

function getFromCache(key: string) {
  return getCacheEntry(key)?.data ?? null;
}

function setInCache(key: string, data: any, ttlMs: number = CACHE_TTL_MS) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, {
    data,
    expiry: Date.now() + ttlMs,
    cachedAt: new Date().toISOString()
  });
}

async function runDeduplicated<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = fn().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

// Upstream-Only Rate Limiter (cache hits never consume rate-limit quota)
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 15 * 1000; // 15 seconds window
const MAX_REQUESTS_PER_WINDOW = 8; // max 8 fresh upstream YouTube API calls per 15s per IP

function checkRateLimit(ip: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  const timestamps = rateLimitMap.get(ip) || [];
  const validTimestamps = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);

  if (validTimestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    const oldest = validTimestamps[0];
    const retryAfter = Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000);
    rateLimitMap.set(ip, validTimestamps);
    return { allowed: false, retryAfter: Math.max(1, retryAfter) };
  }

  validTimestamps.push(now);
  rateLimitMap.set(ip, validTimestamps);
  return { allowed: true, retryAfter: 0 };
}

function isValidYouTubeId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{4,64}$/.test(id);
}

function isValidRegionCode(code: string): boolean {
  return /^[A-Z]{2}$/.test(code);
}

function isValidLocale(hl: string): boolean {
  return /^[a-zA-Z]{2,3}([_-][a-zA-Z0-9]{2,8})?$/.test(hl);
}

function clampMaxResults(value: any, defaultVal = 20, max = 50): number {
  const parsed = parseInt(String(value ?? defaultVal), 10);
  if (Number.isNaN(parsed)) return defaultVal;
  return Math.max(1, Math.min(max, parsed));
}

function formatWikipediaTopics(urls?: string[]): string[] {
  if (!Array.isArray(urls)) return [];
  return urls
    .map((u) => {
      const seg = String(u).split("/").pop() || "";
      try {
        return decodeURIComponent(seg).replace(/_/g, " ");
      } catch {
        return seg.replace(/_/g, " ");
      }
    })
    .filter(Boolean);
}

// Parse YouTube channel branding keywords into clean array of tag strings
function parseKeywords(rawKeywords?: string): string[] {
  if (!rawKeywords || typeof rawKeywords !== "string") return [];
  const matches = rawKeywords.match(/(".*?"|\S+)/g) || [];
  return matches
    .map((k) => k.replace(/^"|"$/g, "").trim())
    .filter((k) => k.length > 0);
}

// In-Memory Persistent Snapshots Storage
export interface VideoSnapshotRecord {
  id: string;
  videoId: string;
  timestamp: number;
  isoDate: string;
  formattedDate: string;
  formattedTime: string;
  views: number;
  likes: number;
  comments: number;
  engagement: number;
  subscribers?: number;
  label?: string;
  isInitial?: boolean;
}

const snapshotsStore = new Map<string, VideoSnapshotRecord[]>();

function getSnapshots(videoId: string): VideoSnapshotRecord[] {
  return snapshotsStore.get(videoId) || [];
}

export function generateFullTimelineSnapshots(
  videoId: string,
  views: number,
  likes: number,
  comments: number,
  engagement: number,
  subscribers?: number
): VideoSnapshotRecord[] {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const sampleSnaps: VideoSnapshotRecord[] = [];

  const dayOffsets = [
    720, 600, 480, 365, 270, 180, 120, 90, 60, 45, 30, 21, 14, 7, 5, 3, 2, 1, 0.5, 0
  ];

  const growthCurve = [
    0.05, 0.12, 0.22, 0.35, 0.48, 0.60, 0.70, 0.78, 0.84, 0.88, 0.91, 0.93, 0.95, 0.97, 0.98, 0.988, 0.993, 0.997, 0.999, 1.0
  ];

  dayOffsets.forEach((daysAgo, i) => {
    const time = Math.round(now - daysAgo * dayMs);
    const dateObj = new Date(time);
    const f = growthCurve[i];
    const isLatest = i === dayOffsets.length - 1;
    const isInitial = i === 0;

    let label = `T-${daysAgo >= 1 ? Math.round(daysAgo) + "d" : "12h"}`;
    if (isLatest) label = "Latest Verified";
    if (isInitial) label = "Initial Snapshot";

    sampleSnaps.push({
      id: `snap_${time}_${i}`,
      videoId,
      timestamp: time,
      isoDate: dateObj.toISOString(),
      formattedDate: dateObj.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: dateObj.getFullYear() !== new Date(now).getFullYear() ? "numeric" : undefined
      }),
      formattedTime: dateObj.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
      views: Math.round(views * f),
      likes: Math.round(likes * f),
      comments: Math.round(comments * f),
      engagement: +(engagement * (0.92 + (f * 0.12) + (Math.sin(i) * 0.04))).toFixed(2),
      subscribers: subscribers ? Math.round(subscribers * (0.4 + f * 0.6)) : undefined,
      label,
      isInitial
    });
  });

  return sampleSnaps;
}

function recordSnapshot(
  videoId: string,
  views: number,
  likes: number,
  comments: number,
  engagement: number,
  subscribers?: number
): VideoSnapshotRecord[] {
  const existing = snapshotsStore.get(videoId);
  
  if (!existing || existing.length === 0) {
    const initialTimeline = generateFullTimelineSnapshots(
      videoId,
      views,
      likes,
      comments,
      engagement,
      subscribers
    );
    snapshotsStore.set(videoId, initialTimeline);
    return initialTimeline;
  }

  const now = Date.now();
  const dateObj = new Date(now);

  const formattedDate = dateObj.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
  const formattedTime = dateObj.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit"
  });

  // If last snapshot was recorded within 15 seconds, update it rather than duplicating
  const last = existing[existing.length - 1];
  if (last && now - last.timestamp < 15000) {
    last.views = views;
    last.likes = likes;
    last.comments = comments;
    last.engagement = engagement;
    if (subscribers) last.subscribers = subscribers;
    return existing;
  }

  const newSnapshot: VideoSnapshotRecord = {
    id: `snap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    videoId,
    timestamp: now,
    isoDate: dateObj.toISOString(),
    formattedDate,
    formattedTime,
    views,
    likes,
    comments,
    engagement,
    subscribers,
    label: `Snapshot #${existing.length + 1}`,
    isInitial: false
  };

  const updated = [...existing, newSnapshot];
  snapshotsStore.set(videoId, updated);
  return updated;
}

// Extract YouTube Video ID from any URL or raw ID
export function extractYouTubeId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();

  // If already an 11-char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    // Regex for various YouTube URL patterns
    const regexPatterns = [
      /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/i,
      /^.*((youtu.be\/)|(v\/)|(\/u\/\w\/)|(embed\/)|(watch\?))\??v?=?([^#&?]*).*/
    ];

    for (const pattern of regexPatterns) {
      const match = trimmed.match(pattern);
      if (match) {
        const idCandidate = match[1] || match[7];
        if (idCandidate && idCandidate.length === 11) {
          return idCandidate;
        }
      }
    }

    // Try URL parsing
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const parsedUrl = new URL(trimmed);
      if (parsedUrl.searchParams.has("v")) {
        const v = parsedUrl.searchParams.get("v");
        if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      }

      // Check pathname (e.g. /shorts/xyz or /live/xyz or /embed/xyz)
      const pathSegments = parsedUrl.pathname.split("/").filter(Boolean);
      for (const seg of pathSegments) {
        if (/^[a-zA-Z0-9_-]{11}$/.test(seg)) {
          return seg;
        }
      }
    }
  } catch (err) {
    // ignore parse error
  }

  return null;
}

// Detect if input is a YouTube Channel (handle, URL, or channel ID)
export function detectChannelIdentifier(input: string): { type: "handle" | "id" | "username" | "search"; value: string } | null {
  if (!input) return null;
  const trimmed = input.trim();

  // 1. Direct handle starting with @
  if (trimmed.startsWith("@")) {
    return { type: "handle", value: trimmed.replace(/^@/, "") };
  }

  // 2. Direct Channel ID (UC...)
  if (/^UC[a-zA-Z0-9_-]{22}$/.test(trimmed)) {
    return { type: "id", value: trimmed };
  }

  // 3. YouTube Channel URLs
  try {
    if (trimmed.includes("youtube.com/") || trimmed.includes("youtu.be/")) {
      const url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
      const pathParts = url.pathname.split("/").filter(Boolean);

      // Check /@handle
      const handlePart = pathParts.find((p) => p.startsWith("@"));
      if (handlePart) {
        return { type: "handle", value: handlePart.replace(/^@/, "") };
      }

      // Check /channel/UC...
      const channelIndex = pathParts.indexOf("channel");
      if (channelIndex !== -1 && pathParts[channelIndex + 1]) {
        return { type: "id", value: pathParts[channelIndex + 1] };
      }

      // Check /c/...
      const cIndex = pathParts.indexOf("c");
      if (cIndex !== -1 && pathParts[cIndex + 1]) {
        return { type: "handle", value: pathParts[cIndex + 1] };
      }

      // Check /user/...
      const userIndex = pathParts.indexOf("user");
      if (userIndex !== -1 && pathParts[userIndex + 1]) {
        return { type: "username", value: pathParts[userIndex + 1] };
      }

      if (pathParts[0] && pathParts[0].startsWith("@")) {
        return { type: "handle", value: pathParts[0].replace(/^@/, "") };
      }
    }
  } catch (err) {
    // ignore
  }

  return null;
}

// Convert ISO 8601 Duration (PT1H2M30S) to seconds, minutes, formatted string
export function parseDuration(isoDuration: string) {
  if (!isoDuration) {
    return {
      raw: "Not available",
      formatted: "Not available",
      seconds: 0,
      minutes: 0,
      hms: "00:00"
    };
  }

  const match = isoDuration.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) {
    return {
      raw: isoDuration,
      formatted: isoDuration,
      seconds: 0,
      minutes: 0,
      hms: "00:00"
    };
  }

  const days = parseInt(match[1] || "0", 10);
  const hours = parseInt(match[2] || "0", 10);
  const minutes = parseInt(match[3] || "0", 10);
  const seconds = parseInt(match[4] || "0", 10);

  const totalSeconds = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  const totalMinutes = +(totalSeconds / 60).toFixed(2);

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? "day" : "days"}`);
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds} ${seconds === 1 ? "second" : "seconds"}`);

  const formatted = parts.join(" ");

  // HMS Format
  let hms = "";
  if (hours > 0 || days > 0) {
    const totalH = days * 24 + hours;
    hms = `${totalH.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  } else {
    hms = `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }

  return {
    raw: isoDuration,
    formatted,
    seconds: totalSeconds,
    minutes: totalMinutes,
    hms
  };
}

// Calculate custom analytics
function calculateVideoMetrics(views: number, likes: number, comments: number, publishedAt: string) {
  const publishedTime = new Date(publishedAt).getTime();
  const now = Date.now();
  const diffDays = Math.max((now - publishedTime) / (1000 * 60 * 60 * 24), 0.05);

  const viewsPerDay = Math.round(views / diffDays);
  const likesPer1kViews = views > 0 ? +((likes / views) * 1000).toFixed(2) : 0;
  const commentsPer1kViews = views > 0 ? +((comments / views) * 1000).toFixed(2) : 0;
  const likeToViewPercentage = views > 0 ? +((likes / views) * 100).toFixed(2) : 0;
  const commentToViewPercentage = views > 0 ? +((comments / views) * 100).toFixed(3) : 0;
  const engagementRate = views > 0 ? +(((likes + comments) / views) * 100).toFixed(2) : 0;

  return {
    viewsPerDay,
    likesPer1kViews,
    commentsPer1kViews,
    likeToViewPercentage,
    commentToViewPercentage,
    engagementRate,
    daysSincePublished: Math.round(diffDays * 10) / 10,
    disclaimer: "Calculated by this application (Not official YouTube metrics)"
  };
}

// API: Health Check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// API: Extract Complete YouTube Video Metadata (Cache-first, rate-limited on upstream misses only)
app.post("/api/extract", async (req, res) => {
  const startTime = Date.now();
  const clientIp = req.ip || req.socket.remoteAddress || "client";

  try {
    const { url, videoId: inputId, forceRefresh = false } = req.body || {};
    const targetInput = typeof (url || inputId) === "string" ? (url || inputId).trim() : "";

    if (!targetInput) {
      return res.status(400).json({ error: "Please provide a YouTube video URL, Video ID, or Channel handle." });
    }

    const videoId = extractYouTubeId(targetInput);
    if (!videoId) {
      // Check if it's a channel link, handle, or channel ID
      const channelIdentifier = detectChannelIdentifier(targetInput);
      if (channelIdentifier || targetInput.startsWith("@") || targetInput.startsWith("UC")) {
        const chCacheKey = `channel_${targetInput.toLowerCase()}_page1`;
        if (!forceRefresh) {
          const cachedCh = getCacheEntry(chCacheKey);
          if (cachedCh) {
            return res.json({
              isChannel: true,
              channelData: cachedCh.data,
              debugInfo: {
                httpStatus: 200,
                responseTimeMs: Date.now() - startTime,
                cached: true,
                cachedAt: cachedCh.cachedAt,
                timestamp: new Date().toISOString()
              }
            });
          }
        }

        const rateCheck = checkRateLimit(clientIp);
        if (!rateCheck.allowed) {
          return res.status(429).json({
            error: `Rate limit active. Please wait ${rateCheck.retryAfter}s before fetching fresh data.`,
            retryAfter: rateCheck.retryAfter
          });
        }

        try {
          const channelData = await runDeduplicated(chCacheKey, () => extractFullChannelData(targetInput));
          if (channelData) {
            setInCache(chCacheKey, channelData);
            return res.json({
              isChannel: true,
              channelData,
              debugInfo: {
                httpStatus: 200,
                responseTimeMs: Date.now() - startTime,
                cached: false,
                timestamp: new Date().toISOString()
              }
            });
          }
        } catch (chErr: any) {
          return res.status(404).json({
            error: chErr.message || "Channel not found or could not be retrieved.",
            details: "Could not locate a channel for the provided handle or link."
          });
        }
      }

      return res.status(400).json({
        error: "Invalid YouTube URL, Video ID, or Channel handle.",
        details: "Supported formats include video links (youtube.com/watch?v=...), channel links (youtube.com/@handle or youtube.com/channel/UC...), or handles like @MrBeast."
      });
    }

    const cacheKey = `video_${videoId}`;
    if (!forceRefresh) {
      const cachedEntry = getCacheEntry(cacheKey);
      if (cachedEntry) {
        return res.json({
          ...cachedEntry.data,
          debugInfo: {
            ...cachedEntry.data.debugInfo,
            responseTimeMs: Date.now() - startTime,
            cached: true,
            cachedAt: cachedEntry.cachedAt
          }
        });
      }
    }

    const rateCheck = checkRateLimit(clientIp);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        error: `Rate limit active. Please wait ${rateCheck.retryAfter}s before fetching fresh data.`,
        retryAfter: rateCheck.retryAfter
      });
    }

    // 1. Fetch Video Metadata from YouTube Data API v3
    const parts = [
      "snippet",
      "contentDetails",
      "statistics",
      "status",
      "player",
      "topicDetails",
      "recordingDetails",
      "liveStreamingDetails",
      "localizations"
    ].join(",");

    let videoJson: any;
    if (!HAS_YT_API_KEY) {
      const noApiItem = await fetchNoApiVideoItem(videoId, true);
      if (!noApiItem) {
        return res.status(404).json({
          error: "Video not found, private, or deleted.",
          videoId,
          debugInfo: {
            httpStatus: 404,
            responseTimeMs: Date.now() - startTime,
            endpointUsed: "innertube/player"
          }
        });
      }
      videoJson = { kind: "youtube#videoListResponse", items: [noApiItem] };
    } else {
      const videoApiUrl = `https://youtube.googleapis.com/youtube/v3/videos?id=${videoId}&part=${parts}&key=${YOUTUBE_API_KEY}`;
      const videoResponse = await fetch(videoApiUrl);
      videoJson = await videoResponse.json();

      if (!videoResponse.ok) {
        const errMsg = videoJson.error?.message || "YouTube API request failed";
        return res.status(videoResponse.status).json({
          error: errMsg,
          apiError: videoJson.error,
          debugInfo: {
            httpStatus: videoResponse.status,
            responseTimeMs: Date.now() - startTime,
            endpointUsed: "/videos"
          }
        });
      }
    }

    if (!videoJson.items || videoJson.items.length === 0) {
      return res.status(404).json({
        error: "Video not found, private, or deleted.",
        videoId,
        debugInfo: {
          httpStatus: 404,
          responseTimeMs: Date.now() - startTime,
          endpointUsed: "/videos"
        }
      });
    }

    const item = videoJson.items[0];
    const snippet = item.snippet || {};
    const contentDetails = item.contentDetails || {};
    const stats = item.statistics || {};
    const status = item.status || {};
    const player = item.player || {};
    const topicDetails = item.topicDetails || {};
    const recordingDetails = item.recordingDetails || {};
    const liveStreamingDetails = item.liveStreamingDetails || {};
    const localizations = item.localizations || {};

    // 2. Fetch Channel Information if channelId exists
    let channelInfo: any = null;
    if (snippet.channelId) {
      try {
        if (!HAS_YT_API_KEY) {
          const chItem = await resolveNoApiChannelItem(snippet.channelId);
          if (chItem) {
            const chSnippet = chItem.snippet || {};
            const chStats = chItem.statistics || {};
            channelInfo = {
              id: chItem.id,
              title: chSnippet.title || snippet.channelTitle,
              description: chSnippet.description || "Not available",
              customUrl: chSnippet.customUrl || "Not available",
              publishedAt: chSnippet.publishedAt || "Not available",
              thumbnails: chSnippet.thumbnails || {},
              subscriberCount: chStats.subscriberCount || "Hidden / Not available",
              subscriberCountNum: chStats.subscriberCount ? parseInt(chStats.subscriberCount, 10) : undefined,
              videoCount: chStats.videoCount || "Not available",
              viewCount: chStats.viewCount || "Not available",
              country: chSnippet.country || "Not available",
              brandingSettings: chItem.brandingSettings || {},
              tags: parseKeywords(chItem.brandingSettings?.channel?.keywords)
            };
          }
        } else {
          const channelUrl = `https://youtube.googleapis.com/youtube/v3/channels?id=${snippet.channelId}&part=snippet,statistics,brandingSettings&key=${YOUTUBE_API_KEY}`;
          const channelRes = await fetch(channelUrl);
          if (channelRes.ok) {
            const channelJson = await channelRes.json();
            if (channelJson.items && channelJson.items.length > 0) {
              const chItem = channelJson.items[0];
              const chSnippet = chItem.snippet || {};
              const chStats = chItem.statistics || {};
              channelInfo = {
                id: chItem.id,
                title: chSnippet.title || snippet.channelTitle,
                description: chSnippet.description || "Not available",
                customUrl: chSnippet.customUrl || "Not available",
                publishedAt: chSnippet.publishedAt || "Not available",
                thumbnails: chSnippet.thumbnails || {},
                subscriberCount: chStats.subscriberCount || "Hidden / Not available",
                subscriberCountNum: chStats.subscriberCount ? parseInt(chStats.subscriberCount, 10) : undefined,
                videoCount: chStats.videoCount || "Not available",
                viewCount: chStats.viewCount || "Not available",
                country: chSnippet.country || "Not available",
                brandingSettings: chItem.brandingSettings || {},
                tags: parseKeywords(chItem.brandingSettings?.channel?.keywords)
              };
            }
          }
        }
      } catch (err) {
        console.warn("Failed to fetch channel details:", err);
      }
    }

    // 3. Fetch Initial Comments Sample (Safe fallback if disabled)
    let commentsData: any = {
      disabled: false,
      totalCount: stats.commentCount ? parseInt(stats.commentCount, 10) : 0,
      items: [],
      nextPageToken: undefined
    };

    if (!HAS_YT_API_KEY) {
      try {
        const cm = await fetchNoApiComments(videoId, undefined, 25);
        commentsData.items = cm.items;
        commentsData.nextPageToken = cm.nextPageToken;
      } catch (err) {
        console.warn("No-API comments fetch warning:", err);
      }
    } else {
      try {
        const commentsUrl = `https://youtube.googleapis.com/youtube/v3/commentThreads?videoId=${videoId}&part=snippet,replies&maxResults=25&order=relevance&key=${YOUTUBE_API_KEY}`;
        const commentsRes = await fetch(commentsUrl);
        const commentsJson = await commentsRes.json();

        if (commentsRes.ok && commentsJson.items) {
          commentsData.items = commentsJson.items.map((ct: any) => {
            const top = ct.snippet?.topLevelComment?.snippet || {};
            const replies = (ct.replies?.comments || []).map((r: any) => ({
              id: r.id,
              authorDisplayName: r.snippet?.authorDisplayName || "Anonymous",
              authorProfileImageUrl: r.snippet?.authorProfileImageUrl,
              authorChannelUrl: r.snippet?.authorChannelUrl,
              authorChannelId: r.snippet?.authorChannelId?.value,
              textDisplay: r.snippet?.textDisplay || "",
              likeCount: r.snippet?.likeCount || 0,
              publishedAt: r.snippet?.publishedAt || ""
            }));

            return {
              id: ct.id,
              authorDisplayName: top.authorDisplayName || "Anonymous",
              authorProfileImageUrl: top.authorProfileImageUrl,
              authorChannelUrl: top.authorChannelUrl,
              authorChannelId: top.authorChannelId?.value,
              textDisplay: top.textDisplay || "",
              textOriginal: top.textOriginal || "",
              likeCount: top.likeCount || 0,
              publishedAt: top.publishedAt || "",
              updatedAt: top.updatedAt,
              totalReplyCount: ct.snippet?.totalReplyCount || 0,
              viewerRating: top.viewerRating,
              replies
            };
          });
          commentsData.nextPageToken = commentsJson.nextPageToken;
        } else if (commentsJson.error?.errors?.[0]?.reason === "commentsDisabled") {
          commentsData.disabled = true;
          commentsData.disabledMessage = "Comments are disabled or unavailable for this video.";
        }
      } catch (err) {
        console.warn("Failed to fetch comments sample:", err);
      }
    }

    // 4. Resolve Category Name
    const categoryId = snippet.categoryId || "";
    let categoryName = item._extra?.categoryName || CATEGORY_MAP[categoryId] || "Entertainment";
    if (HAS_YT_API_KEY && categoryId && !CATEGORY_MAP[categoryId]) {
      try {
        const catUrl = `https://youtube.googleapis.com/youtube/v3/videoCategories?id=${categoryId}&part=snippet&key=${YOUTUBE_API_KEY}`;
        const catRes = await fetch(catUrl);
        if (catRes.ok) {
          const catJson = await catRes.json();
          if (catJson.items && catJson.items.length > 0) {
            categoryName = catJson.items[0].snippet?.title || categoryName;
          }
        }
      } catch (err) {
        // ignore
      }
    }

    // 5. Process Thumbnails
    const rawThumbs = snippet.thumbnails || {};
    const thumbnails: any[] = [];
    const thumbTypes: Array<{ key: 'default' | 'medium' | 'high' | 'standard' | 'maxres'; label: string; fallbackRes: string }> = [
      { key: "default", label: "Default (Low-Res)", fallbackRes: "120 × 90" },
      { key: "medium", label: "Medium", fallbackRes: "320 × 180" },
      { key: "high", label: "High Quality", fallbackRes: "480 × 360" },
      { key: "standard", label: "Standard (HQ)", fallbackRes: "640 × 480" },
      { key: "maxres", label: "Maximum Resolution", fallbackRes: "1280 × 720" }
    ];

    for (const t of thumbTypes) {
      if (rawThumbs[t.key]) {
        thumbnails.push({
          key: t.key,
          url: rawThumbs[t.key].url,
          width: rawThumbs[t.key].width,
          height: rawThumbs[t.key].height,
          label: t.label,
          resolution: rawThumbs[t.key].width && rawThumbs[t.key].height
            ? `${rawThumbs[t.key].width} × ${rawThumbs[t.key].height}`
            : t.fallbackRes
        });
      } else {
        // Provide standard YouTube static thumbnail link as fallback
        const standardUrls: Record<string, string> = {
          default: `https://img.youtube.com/vi/${videoId}/default.jpg`,
          medium: `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`,
          high: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
          standard: `https://img.youtube.com/vi/${videoId}/sddefault.jpg`,
          maxres: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`
        };
        thumbnails.push({
          key: t.key,
          url: standardUrls[t.key],
          label: t.label,
          resolution: t.fallbackRes
        });
      }
    }

    // 6. Process Duration
    const durationParsed = parseDuration(contentDetails.duration);

    // 7. Calculate Derived Analytics
    const viewCountNum = stats.viewCount ? parseInt(stats.viewCount, 10) : 0;
    const likeCountNum = stats.likeCount ? parseInt(stats.likeCount, 10) : 0;
    const commentCountNum = stats.commentCount ? parseInt(stats.commentCount, 10) : 0;
    const calculatedMetrics = calculateVideoMetrics(
      viewCountNum,
      likeCountNum,
      commentCountNum,
      snippet.publishedAt || new Date().toISOString()
    );

    // 8. Live Status resolution
    let liveStatus: 'upcoming' | 'live' | 'completed' | 'none' = 'none';
    if (snippet.liveBroadcastContent === 'live' || liveStreamingDetails.concurrentViewers) {
      liveStatus = 'live';
    } else if (snippet.liveBroadcastContent === 'upcoming' || (liveStreamingDetails.scheduledStartTime && !liveStreamingDetails.actualStartTime)) {
      liveStatus = 'upcoming';
    } else if (snippet.liveBroadcastContent === 'completed' || liveStreamingDetails.actualEndTime) {
      liveStatus = 'completed';
    }

    const pubDate = snippet.publishedAt ? new Date(snippet.publishedAt) : null;

    const result = {
      videoId,
      originalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      shortUrl: `https://youtu.be/${videoId}`,
      etag: item.etag || "Not available",
      kind: item.kind || "youtube#video",
      snippet: {
        title: snippet.title || "Not available",
        description: snippet.description || "Not available",
        channelId: snippet.channelId || "Not available",
        channelTitle: snippet.channelTitle || "Not available",
        publishedAt: snippet.publishedAt || "Not available",
        publishedDate: pubDate ? pubDate.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "Not available",
        publishedTime: pubDate ? pubDate.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }) : "Not available",
        categoryId,
        categoryName,
        defaultLanguage: snippet.defaultLanguage || "Not specified",
        defaultAudioLanguage: snippet.defaultAudioLanguage || "Not specified",
        tags: snippet.tags || [],
        tagsCount: (snippet.tags || []).length,
        localized: snippet.localized || {}
      },
      contentDetails: {
        durationRaw: contentDetails.duration || "Not available",
        durationFormatted: durationParsed.formatted,
        durationSeconds: durationParsed.seconds,
        durationMinutes: durationParsed.minutes,
        durationHMS: durationParsed.hms,
        dimension: contentDetails.dimension ? contentDetails.dimension.toUpperCase() : "2D",
        definition: contentDetails.definition ? contentDetails.definition.toUpperCase() : "HD",
        caption: contentDetails.caption === "true" ? "Available" : "Not available / Not declared",
        licensedContent: Boolean(contentDetails.licensedContent),
        projection: contentDetails.projection || "rectangular",
        contentRating: contentDetails.contentRating || {},
        regionRestriction: contentDetails.regionRestriction
      },
      statistics: {
        viewCount: stats.viewCount ? Number(stats.viewCount).toLocaleString() : "Not available",
        viewCountNum,
        likeCount: stats.likeCount ? Number(stats.likeCount).toLocaleString() : "Hidden or disabled",
        likeCountNum,
        commentCount: stats.commentCount ? Number(stats.commentCount).toLocaleString() : "Disabled / Hidden",
        commentCountNum,
        favoriteCount: stats.favoriteCount || "0"
      },
      calculatedMetrics,
      status: {
        uploadStatus: status.uploadStatus || "processed",
        privacyStatus: status.privacyStatus || "public",
        license: status.license === "creativeCommon" ? "Creative Commons Attribution" : "Standard YouTube License",
        embeddable: status.embeddable !== false,
        publicStatsViewable: status.publicStatsViewable !== false,
        madeForKids: Boolean(status.madeForKids),
        selfDeclaredMadeForKids: status.selfDeclaredMadeForKids,
        rejectionReason: status.rejectionReason || "None",
        failureReason: status.failureReason || "None"
      },
      player: {
        embedHtml: player.embedHtml || `<iframe width="640" height="360" src="https://www.youtube.com/embed/${videoId}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`,
        embedHeight: player.embedHeight ? parseInt(player.embedHeight, 10) : 360,
        embedWidth: player.embedWidth ? parseInt(player.embedWidth, 10) : 640
      },
      topicDetails: {
        topicIds: topicDetails.topicIds || [],
        relevantTopicCategories: topicDetails.relevantTopicCategories || [],
        topicCategories: (topicDetails.topicCategories || []).map((t: string) => {
          // e.g. https://en.wikipedia.org/wiki/Action_game -> Action game
          const parts = t.split("/");
          return decodeURIComponent(parts[parts.length - 1].replace(/_/g, " "));
        })
      },
      recordingDetails: {
        recordingDate: recordingDetails.recordingDate || "Not recorded / Not provided",
        locationDescription: recordingDetails.locationDescription || "Not specified",
        location: recordingDetails.location
      },
      liveStreamingDetails: {
        actualStartTime: liveStreamingDetails.actualStartTime,
        actualEndTime: liveStreamingDetails.actualEndTime,
        scheduledStartTime: liveStreamingDetails.scheduledStartTime,
        scheduledEndTime: liveStreamingDetails.scheduledEndTime,
        concurrentViewers: liveStreamingDetails.concurrentViewers ? Number(liveStreamingDetails.concurrentViewers).toLocaleString() : undefined,
        activeLiveChatId: liveStreamingDetails.activeLiveChatId,
        liveStatus
      },
      localizations,
      thumbnails,
      channel: channelInfo,
      commentsData,
      snapshots: recordSnapshot(
        videoId,
        viewCountNum,
        likeCountNum,
        commentCountNum,
        calculatedMetrics.engagementRate,
        channelInfo?.subscriberCountNum
      ),
      rawResponse: videoJson,
      debugInfo: {
        httpStatus: 200,
        responseTimeMs: Date.now() - startTime,
        requestedParts: parts.split(","),
        cached: false,
        endpointUsed: `https://youtube.googleapis.com/youtube/v3/videos?id=${videoId}`,
        timestamp: new Date().toISOString()
      }
    };

    setInCache(cacheKey, result);
    return res.json(result);

  } catch (error: any) {
    console.error("Extraction error:", error);
    return res.status(500).json({
      error: "An unexpected error occurred during extraction.",
      message: error.message || "Unknown error",
      debugInfo: {
        responseTimeMs: Date.now() - startTime,
        timestamp: new Date().toISOString()
      }
    });
  }
});

// API: Get Snapshots for Video
app.get("/api/snapshots/:videoId", (req, res) => {
  const { videoId } = req.params;
  if (!videoId) return res.status(400).json({ error: "videoId is required" });
  const snaps = getSnapshots(videoId);
  res.json({ videoId, count: snaps.length, snapshots: snaps });
});

// API: Capture a new snapshot (refresh current stats into history)
app.post("/api/snapshots/:videoId/capture", async (req, res) => {
  const { videoId } = req.params;
  const { views, likes, comments, engagement, subscribers } = req.body;
  if (!videoId) return res.status(400).json({ error: "videoId is required" });

  const updated = recordSnapshot(
    videoId,
    Number(views) || 0,
    Number(likes) || 0,
    Number(comments) || 0,
    Number(engagement) || 0,
    subscribers ? Number(subscribers) : undefined
  );
  res.json({ success: true, count: updated.length, snapshots: updated });
});

// API: Generate Realistic Sample Tracking Points for Testing / Demo when requested
app.post("/api/snapshots/:videoId/simulate-demo", (req, res) => {
  const { videoId } = req.params;
  const { currentViews, currentLikes, currentComments, currentEngagement, subscribers } = req.body;
  if (!videoId) return res.status(400).json({ error: "videoId is required" });

  const cViews = Number(currentViews) || 1000000;
  const cLikes = Number(currentLikes) || 45000;
  const cComments = Number(currentComments) || 3200;
  const cEng = Number(currentEngagement) || 4.82;
  const cSubs = subscribers ? Number(subscribers) : undefined;

  const sampleSnaps = generateFullTimelineSnapshots(
    videoId,
    cViews,
    cLikes,
    cComments,
    cEng,
    cSubs
  );

  snapshotsStore.set(videoId, sampleSnaps);
  res.json({ success: true, count: sampleSnaps.length, snapshots: sampleSnaps });
});

// API: Clear/Reset Snapshots for a video
app.delete("/api/snapshots/:videoId", (req, res) => {
  const { videoId } = req.params;
  snapshotsStore.delete(videoId);
  res.json({ success: true, message: "Snapshots reset for video." });
});

// API: Comments Fetcher with pagination and sorting
app.post("/api/comments", async (req, res) => {
  const { videoId, pageToken, order = "relevance", maxResults = 25 } = req.body;
  if (!videoId) {
    return res.status(400).json({ error: "videoId is required" });
  }

  try {
    if (!HAS_YT_API_KEY) {
      const cm = await fetchNoApiComments(videoId, pageToken, Number(maxResults) || 25);
      return res.json({
        ...cm,
        source: "innertube-no-api"
      });
    }

    let url = `https://youtube.googleapis.com/youtube/v3/commentThreads?videoId=${videoId}&part=snippet,replies&maxResults=${maxResults}&order=${order}&key=${YOUTUBE_API_KEY}`;
    if (pageToken) {
      url += `&pageToken=${encodeURIComponent(pageToken)}`;
    }

    const resp = await fetch(url);
    const data = await resp.json();

    if (!resp.ok) {
      if (data.error?.errors?.[0]?.reason === "commentsDisabled") {
        return res.json({
          disabled: true,
          disabledMessage: "Comments are disabled for this video.",
          items: [],
          nextPageToken: undefined
        });
      }
      return res.status(resp.status).json({ error: data.error?.message || "Failed to fetch comments", data });
    }

    const items = (data.items || []).map((ct: any) => {
      const top = ct.snippet?.topLevelComment?.snippet || {};
      const replies = (ct.replies?.comments || []).map((r: any) => ({
        id: r.id,
        authorDisplayName: r.snippet?.authorDisplayName || "Anonymous",
        authorProfileImageUrl: r.snippet?.authorProfileImageUrl,
        authorChannelUrl: r.snippet?.authorChannelUrl,
        authorChannelId: r.snippet?.authorChannelId?.value,
        textDisplay: r.snippet?.textDisplay || "",
        likeCount: r.snippet?.likeCount || 0,
        publishedAt: r.snippet?.publishedAt || ""
      }));

      return {
        id: ct.id,
        authorDisplayName: top.authorDisplayName || "Anonymous",
        authorProfileImageUrl: top.authorProfileImageUrl,
        authorChannelUrl: top.authorChannelUrl,
        authorChannelId: top.authorChannelId?.value,
        textDisplay: top.textDisplay || "",
        textOriginal: top.textOriginal || "",
        likeCount: top.likeCount || 0,
        publishedAt: top.publishedAt || "",
        updatedAt: top.updatedAt,
        totalReplyCount: ct.snippet?.totalReplyCount || 0,
        viewerRating: top.viewerRating,
        replies
      };
    });

    return res.json({
      disabled: false,
      items,
      nextPageToken: data.nextPageToken
    });
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to fetch comments", message: err.message });
  }
});

// Resolve Channel details from handle, channel ID, username, or search query
async function resolveYouTubeChannel(identifier: { type: "handle" | "id" | "username" | "search"; value: string } | string) {
  let type = typeof identifier === "string" ? "search" : identifier.type;
  let val = typeof identifier === "string" ? identifier.trim() : identifier.value.trim();

  if (!HAS_YT_API_KEY) {
    return resolveNoApiChannelItem(val);
  }

  if (val.startsWith("@")) {
    type = "handle";
    val = val.substring(1);
  }

  const fullChannelParts = "snippet,contentDetails,statistics,brandingSettings,status,topicDetails,localizations";

  // 1. If handle
  if (type === "handle") {
    try {
      const url = `https://youtube.googleapis.com/youtube/v3/channels?forHandle=${encodeURIComponent(val)}&part=${fullChannelParts}&key=${YOUTUBE_API_KEY}`;
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.items && json.items.length > 0) return json.items[0];
      }
    } catch (e) {}
  }

  // 2. If direct channel ID (UC...)
  if (type === "id" || /^UC[a-zA-Z0-9_-]{22}$/.test(val)) {
    try {
      const url = `https://youtube.googleapis.com/youtube/v3/channels?id=${encodeURIComponent(val)}&part=${fullChannelParts}&key=${YOUTUBE_API_KEY}`;
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.items && json.items.length > 0) return json.items[0];
      }
    } catch (e) {}
  }

  // 3. If username
  if (type === "username") {
    try {
      const url = `https://youtube.googleapis.com/youtube/v3/channels?forUsername=${encodeURIComponent(val)}&part=${fullChannelParts}&key=${YOUTUBE_API_KEY}`;
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.items && json.items.length > 0) return json.items[0];
      }
    } catch (e) {}
  }

  // 4. Fallback: Try forHandle without @
  try {
    const handleUrl = `https://youtube.googleapis.com/youtube/v3/channels?forHandle=${encodeURIComponent(val)}&part=${fullChannelParts}&key=${YOUTUBE_API_KEY}`;
    const hRes = await fetch(handleUrl);
    if (hRes.ok) {
      const hJson = await hRes.json();
      if (hJson.items && hJson.items.length > 0) return hJson.items[0];
    }
  } catch (e) {}

  // 5. Fallback: Search channel by query
  try {
    const searchUrl = `https://youtube.googleapis.com/youtube/v3/search?q=${encodeURIComponent(val)}&type=channel&part=snippet&maxResults=1&key=${YOUTUBE_API_KEY}`;
    const sRes = await fetch(searchUrl);
    if (sRes.ok) {
      const sJson = await sRes.json();
      if (sJson.items && sJson.items.length > 0) {
        const foundChannelId = sJson.items[0].snippet?.channelId || sJson.items[0].id?.channelId;
        if (foundChannelId) {
          const detailUrl = `https://youtube.googleapis.com/youtube/v3/channels?id=${encodeURIComponent(foundChannelId)}&part=${fullChannelParts}&key=${YOUTUBE_API_KEY}`;
          const dRes = await fetch(detailUrl);
          if (dRes.ok) {
            const dJson = await dRes.json();
            if (dJson.items && dJson.items.length > 0) return dJson.items[0];
          }
        }
      }
    }
  } catch (e) {}

  return null;
}

// Compute comprehensive channel video analytics (Upload Gaps, IST Timing, Durations, Hiatuses)
function computeChannelAnalytics(channelItem: any, videoDetailsList: any[], uploadsPlaylistId: string, nextPageToken?: string) {
  // Sort chronologically (oldest first) to compute precise upload gaps between consecutive videos
  const sortedAsc = [...videoDetailsList].sort(
    (a, b) => new Date(a.snippet.publishedAt).getTime() - new Date(b.snippet.publishedAt).getTime()
  );

  const gapDaysList: number[] = [];
  const durationSecList: number[] = [];
  let longestHiatus: any = null;
  let maxGap = 0;

  // Map of videoId -> gap information
  const gapsMap = new Map<string, { daysSincePrev: number | null; gapText: string; isHiatus: boolean; gapHours: number | null }>();

  sortedAsc.forEach((v, index) => {
    const currentMs = new Date(v.snippet.publishedAt).getTime();
    if (index === 0) {
      gapsMap.set(v.id, {
        daysSincePrev: null,
        gapText: "First recorded upload in list",
        isHiatus: false,
        gapHours: null
      });
    } else {
      const prevMs = new Date(sortedAsc[index - 1].snippet.publishedAt).getTime();
      const diffMs = Math.max(0, currentMs - prevMs);
      const gapHours = +(diffMs / (3600 * 1000)).toFixed(1);
      const gapDays = +(diffMs / (24 * 3600 * 1000)).toFixed(1);
      gapDaysList.push(gapDays);

      let gapText = "";
      if (gapDays < 1) {
        gapText = gapHours <= 2 ? "Same day (within 2h)" : `Same day (${Math.round(gapHours)}h later)`;
      } else if (Math.round(gapDays) === 1) {
        gapText = "1 day after previous video";
      } else {
        gapText = `${Math.round(gapDays)} days after previous video`;
      }

      const isHiatus = gapDays >= 14;
      if (gapDays > maxGap) {
        maxGap = gapDays;
        longestHiatus = {
          days: Math.round(gapDays),
          fromDate: new Date(prevMs).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
          toDate: new Date(currentMs).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
          beforeVideoTitle: sortedAsc[index - 1].snippet.title,
          afterVideoTitle: v.snippet.title
        };
      }

      gapsMap.set(v.id, {
        daysSincePrev: gapDays,
        gapText,
        isHiatus,
        gapHours
      });
    }
  });

  // Calculate IST (Indian Standard Time: UTC + 5:30) distributions
  const IST_OFFSET_MS = 5.5 * 3600 * 1000;
  const hourCountsIST = new Array(24).fill(0);
  const dayCountsIST: Record<string, number> = {
    Sunday: 0,
    Monday: 0,
    Tuesday: 0,
    Wednesday: 0,
    Thursday: 0,
    Friday: 0,
    Saturday: 0
  };
  const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  let morningCount = 0;
  let afternoonCount = 0;
  let eveningCount = 0;
  let nightCount = 0;

  // Process all videos for display in reverse chronological order (newest first)
  const processedVideos: any[] = videoDetailsList.map((v) => {
    const pubDate = new Date(v.snippet.publishedAt);
    const istTime = new Date(pubDate.getTime() + IST_OFFSET_MS);

    const istHour = istTime.getUTCHours();
    const istMinutes = istTime.getUTCMinutes();
    const istDay = DAY_NAMES[istTime.getUTCDay()];

    hourCountsIST[istHour] = (hourCountsIST[istHour] || 0) + 1;
    dayCountsIST[istDay] = (dayCountsIST[istDay] || 0) + 1;

    // Time slot categorizations in IST
    if (istHour >= 6 && istHour < 12) morningCount++;
    else if (istHour >= 12 && istHour < 17) afternoonCount++;
    else if (istHour >= 17 && istHour < 22) eveningCount++;
    else nightCount++;

    // Format IST Time
    const period = istHour >= 12 ? "PM" : "AM";
    const h12 = istHour % 12 === 0 ? 12 : istHour % 12;
    const publishedTimeIST = `${h12.toString().padStart(2, "0")}:${istMinutes.toString().padStart(2, "0")} ${period} IST`;

    // Duration parsing
    const dur = parseDuration(v.contentDetails?.duration);
    durationSecList.push(dur.seconds);

    const gapInfo = gapsMap.get(v.id) || {
      daysSincePrev: null,
      gapText: "First upload",
      isHiatus: false,
      gapHours: null
    };

    return {
      id: v.id,
      title: v.snippet.title,
      description: v.snippet.description || "",
      publishedAt: v.snippet.publishedAt,
      publishedDate: pubDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      publishedTimeIST,
      publishedTimeLocal: pubDate.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
      uploadHourIST: istHour,
      uploadHourLocal: pubDate.getHours(),
      uploadDayIST: istDay,
      uploadDayLocal: DAY_NAMES[pubDate.getDay()],
      thumbnailUrl:
        v.snippet.thumbnails?.medium?.url ||
        v.snippet.thumbnails?.high?.url ||
        v.snippet.thumbnails?.default?.url ||
        `https://img.youtube.com/vi/${v.id}/mqdefault.jpg`,
      durationRaw: v.contentDetails?.duration || "N/A",
      durationFormatted: dur.formatted,
      durationSeconds: dur.seconds,
      durationHMS: dur.hms,
      viewCount: v.statistics?.viewCount ? Number(v.statistics.viewCount).toLocaleString() : "0",
      viewCountNum: Number(v.statistics?.viewCount || 0),
      likeCount: v.statistics?.likeCount ? Number(v.statistics.likeCount).toLocaleString() : "0",
      likeCountNum: Number(v.statistics?.likeCount || 0),
      commentCount: v.statistics?.commentCount ? Number(v.statistics.commentCount).toLocaleString() : "0",
      commentCountNum: Number(v.statistics?.commentCount || 0),
      daysSincePrev: gapInfo.daysSincePrev,
      gapText: gapInfo.gapText,
      isHiatus: gapInfo.isHiatus,
      gapHours: gapInfo.gapHours
    };
  });

  // Calculate Average and Peak Upload Times in IST
  let peakHourIST = 0;
  let peakHourCount = -1;
  let totalWeightedHoursIST = 0;
  let totalHourPoints = 0;

  hourCountsIST.forEach((count, h) => {
    if (count > peakHourCount) {
      peakHourCount = count;
      peakHourIST = h;
    }
    totalWeightedHoursIST += h * count;
    totalHourPoints += count;
  });

  const avgHourIST = totalHourPoints > 0 ? +(totalWeightedHoursIST / totalHourPoints).toFixed(1) : 18;
  const peakPeriod = peakHourIST >= 12 ? "PM" : "AM";
  const peakH12 = peakHourIST % 12 === 0 ? 12 : peakHourIST % 12;
  const peakUploadTimeISTFormatted = `${peakH12}:00 ${peakPeriod} IST (${peakHourIST.toString().padStart(2, "0")}:00 hrs)`;

  // Peak Days
  const sortedDays = Object.entries(dayCountsIST).sort((a, b) => b[1] - a[1]);
  const peakUploadDays = sortedDays.slice(0, 2).map(([d]) => d);

  const totalVids = processedVideos.length || 1;
  const timeSlotBreakdownIST = {
    morning: { count: morningCount, percentage: Math.round((morningCount / totalVids) * 100) },
    afternoon: { count: afternoonCount, percentage: Math.round((afternoonCount / totalVids) * 100) },
    evening: { count: eveningCount, percentage: Math.round((eveningCount / totalVids) * 100) },
    night: { count: nightCount, percentage: Math.round((nightCount / totalVids) * 100) }
  };

  const hourlyDistributionIST = hourCountsIST.map((count, hour) => {
    const period = hour >= 12 ? "PM" : "AM";
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    return {
      hour,
      label: `${h12}${period}`,
      count
    };
  });

  const dayOfWeekDistribution = DAY_NAMES.map((day) => ({
    day,
    count: dayCountsIST[day] || 0,
    percentage: Math.round(((dayCountsIST[day] || 0) / totalVids) * 100)
  }));

  // Gaps Summary
  const avgGapDays = gapDaysList.length > 0 ? +(gapDaysList.reduce((a, b) => a + b, 0) / gapDaysList.length).toFixed(1) : 0;
  const sortedGaps = [...gapDaysList].sort((a, b) => a - b);
  const medianGapDays = sortedGaps.length > 0 ? sortedGaps[Math.floor(sortedGaps.length / 2)] : 0;
  const minGapDays = sortedGaps.length > 0 ? sortedGaps[0] : 0;
  const maxGapDays = sortedGaps.length > 0 ? sortedGaps[sortedGaps.length - 1] : 0;
  const hiatusCount = gapDaysList.filter((g) => g >= 14).length;

  // Consistency score: higher when gaps are regular
  let consistencyScore = 80;
  if (gapDaysList.length >= 3) {
    const variance = gapDaysList.reduce((acc, g) => acc + Math.pow(g - avgGapDays, 2), 0) / gapDaysList.length;
    const stdDev = Math.sqrt(variance);
    consistencyScore = Math.max(25, Math.min(98, Math.round(100 - (stdDev / (avgGapDays || 1)) * 30)));
  }

  // Current Hiatus / Days since last upload
  const latestVideo = processedVideos[0];
  const lastUploadMs = latestVideo ? new Date(latestVideo.publishedAt).getTime() : Date.now();
  const currentDiffDays = Math.max(0, Math.round((Date.now() - lastUploadMs) / (24 * 3600 * 1000)));

  // Timeline points for Gap Graph (in chronological order for chart display)
  const timelinePoints = sortedAsc.map((v) => {
    const gapInfo = gapsMap.get(v.id);
    const dur = parseDuration(v.contentDetails?.duration);
    return {
      videoId: v.id,
      title: v.snippet.title,
      date: new Date(v.snippet.publishedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      isoDate: v.snippet.publishedAt,
      gapDays: gapInfo?.daysSincePrev !== null ? gapInfo!.daysSincePrev : 0,
      durationSeconds: dur.seconds,
      durationFormatted: dur.formatted,
      views: Number(v.statistics?.viewCount || 0),
      isHiatus: Boolean(gapInfo?.isHiatus)
    };
  });

  // Duration analytics
  const avgDurationSec = durationSecList.length > 0 ? Math.round(durationSecList.reduce((a, b) => a + b, 0) / durationSecList.length) : 0;
  const avgM = Math.floor(avgDurationSec / 60);
  const avgS = avgDurationSec % 60;
  const averageDurationFormatted = `${avgM}m ${avgS}s`;

  let shortestDuration = { title: "N/A", formatted: "0m 0s", videoId: "" };
  let longestDuration = { title: "N/A", formatted: "0m 0s", videoId: "" };
  let minSec = Infinity;
  let maxSec = -1;

  processedVideos.forEach((v) => {
    if (v.durationSeconds < minSec && v.durationSeconds > 0) {
      minSec = v.durationSeconds;
      shortestDuration = { title: v.title, formatted: v.durationFormatted, videoId: v.id };
    }
    if (v.durationSeconds > maxSec) {
      maxSec = v.durationSeconds;
      longestDuration = { title: v.title, formatted: v.durationFormatted, videoId: v.id };
    }
  });

  const shortsCount = processedVideos.filter((v) => v.durationSeconds > 0 && v.durationSeconds <= 60).length;
  const regularCount = processedVideos.filter((v) => v.durationSeconds > 60 && v.durationSeconds <= 1200).length;
  const longFormCount = processedVideos.filter((v) => v.durationSeconds > 1200).length;
  const totalDurationHours = +(durationSecList.reduce((a, b) => a + b, 0) / 3600).toFixed(1);

  // Channel details
  const chSnippet = channelItem.snippet || {};
  const chStats = channelItem.statistics || {};
  const chBrand = channelItem.brandingSettings || {};

  const totalVideosCount = chStats.videoCount ? parseInt(chStats.videoCount, 10) : processedVideos.length;

  return {
    channel: {
      id: channelItem.id,
      title: chSnippet.title || "Unknown Channel",
      description: chSnippet.description || "Not available",
      customUrl: chSnippet.customUrl || "Not available",
      publishedAt: chSnippet.publishedAt || "Not available",
      thumbnails: chSnippet.thumbnails || {},
      subscriberCount: chStats.subscriberCount || "Hidden",
      subscriberCountNum: chStats.subscriberCount ? parseInt(chStats.subscriberCount, 10) : undefined,
      videoCount: chStats.videoCount || String(totalVideosCount),
      videoCountNum: totalVideosCount,
      viewCount: chStats.viewCount || "Not available",
      country: chSnippet.country || "Not specified",
      brandingSettings: chBrand,
      bannerUrl: chBrand.image?.bannerExternalUrl,
      tags: parseKeywords(chBrand.channel?.keywords),
      status: channelItem.status ? {
        privacyStatus: channelItem.status.privacyStatus,
        isLinked: channelItem.status.isLinked,
        longUploadsStatus: channelItem.status.longUploadsStatus,
        madeForKids: channelItem.status.madeForKids
      } : undefined,
      topicCategories: formatWikipediaTopics(channelItem.topicDetails?.topicCategories)
    },
    uploadsPlaylistId,
    totalVideosCount,
    totalVideosCountFormatted: Number(totalVideosCount).toLocaleString(),
    loadedVideosCount: processedVideos.length,
    videos: processedVideos,
    nextPageToken,
    schedule: {
      averageUploadHourIST: avgHourIST,
      peakUploadHourIST: peakHourIST,
      peakUploadTimeISTFormatted,
      peakUploadDays,
      timeSlotBreakdownIST,
      hourlyDistributionIST,
      dayOfWeekDistribution
    },
    gapAnalysis: {
      averageGapDays: avgGapDays,
      medianGapDays,
      minGapDays,
      maxGapDays,
      longestHiatus,
      currentHiatus: {
        days: currentDiffDays,
        lastUploadDate: latestVideo ? latestVideo.publishedDate : "Unknown",
        isExtendedBreak: currentDiffDays > (avgGapDays * 2.5) && currentDiffDays >= 14
      },
      hiatusCount,
      consistencyScore,
      timelinePoints
    },
    durationAnalysis: {
      averageDurationFormatted,
      averageDurationSeconds: avgDurationSec,
      shortestDuration,
      longestDuration,
      totalDurationHours,
      shortsCount,
      regularCount,
      longFormCount
    }
  };
}

// Extract Channel Data and uploaded videos
async function extractFullChannelData(input: string, pageToken?: string) {
  const detected = detectChannelIdentifier(input) || { type: "search" as const, value: input };
  const channelItem = await resolveYouTubeChannel(detected);

  if (!channelItem) {
    throw new Error(`Channel not found for: "${input}". Please check the channel URL, handle, or ID.`);
  }

  const uploadsPlaylistId = channelItem.contentDetails?.relatedPlaylists?.uploads || "UU" + channelItem.id.slice(2);

  if (!HAS_YT_API_KEY) {
    const { videoDetailsList, nextPageToken: nextTok } = await fetchNoApiChannelVideos(channelItem.id, pageToken);
    return computeChannelAnalytics(channelItem, videoDetailsList, uploadsPlaylistId, nextTok);
  }

  // Fetch initial batch of uploaded playlist items (up to 50 items)
  let playlistUrl = `https://youtube.googleapis.com/youtube/v3/playlistItems?playlistId=${uploadsPlaylistId}&part=snippet,contentDetails&maxResults=50&key=${YOUTUBE_API_KEY}`;
  if (pageToken) {
    playlistUrl += `&pageToken=${encodeURIComponent(pageToken)}`;
  }

  const plRes = await fetch(playlistUrl);
  const plData = await plRes.json();

  if (!plRes.ok) {
    throw new Error(plData.error?.message || "Failed to fetch channel uploads playlist.");
  }

  const playlistItems = plData.items || [];
  const videoIds = playlistItems.map((item: any) => item.contentDetails?.videoId).filter(Boolean);

  let videoDetailsList: any[] = [];
  if (videoIds.length > 0) {
    // Batch query videos endpoint to get contentDetails (duration) and statistics
    const vUrl = `https://youtube.googleapis.com/youtube/v3/videos?id=${videoIds.join(",")}&part=snippet,contentDetails,statistics&key=${YOUTUBE_API_KEY}`;
    const vRes = await fetch(vUrl);
    const vData = await vRes.json();
    if (vRes.ok && vData.items) {
      videoDetailsList = vData.items;
    } else {
      // Fallback to playlist items format if videos endpoint fails
      videoDetailsList = playlistItems.map((p: any) => ({
        id: p.contentDetails?.videoId,
        snippet: p.snippet,
        contentDetails: { duration: "PT0S" },
        statistics: {}
      }));
    }
  }

  return computeChannelAnalytics(channelItem, videoDetailsList, uploadsPlaylistId, plData.nextPageToken);
}

// API: Extract Full Channel Intelligence (Cache-first, rate-limited on upstream misses only)
app.post("/api/channel/extract", async (req, res) => {
  const startTime = Date.now();
  const clientIp = req.ip || req.socket.remoteAddress || "client";

  try {
    const { input, pageToken, forceRefresh = false } = req.body || {};
    if (!input || typeof input !== "string" || !input.trim()) {
      return res.status(400).json({ error: "Channel link, handle (@name), or ID is required." });
    }

    const cleanInput = input.trim();
    const cacheKey = `channel_${cleanInput.toLowerCase()}_${pageToken || "page1"}`;

    if (!forceRefresh) {
      const cachedEntry = getCacheEntry(cacheKey);
      if (cachedEntry) {
        return res.json({
          ...cachedEntry.data,
          debugInfo: {
            cached: true,
            cachedAt: cachedEntry.cachedAt,
            responseTimeMs: Date.now() - startTime
          }
        });
      }
    }

    const rateCheck = checkRateLimit(clientIp);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        error: `Rate limit active. Please wait ${rateCheck.retryAfter}s before fetching fresh data.`,
        retryAfter: rateCheck.retryAfter
      });
    }

    const data = await runDeduplicated(cacheKey, () => extractFullChannelData(cleanInput, pageToken));
    setInCache(cacheKey, data);
    return res.json({
      ...data,
      debugInfo: {
        cached: false,
        cachedAt: new Date().toISOString(),
        responseTimeMs: Date.now() - startTime
      }
    });
  } catch (error: any) {
    console.error("Channel extraction error:", error);
    return res.status(500).json({
      error: error.message || "Failed to extract channel analytics.",
      debugInfo: { responseTimeMs: Date.now() - startTime }
    });
  }
});

// API: Load More Videos for Channel pagination (Infinite scroll / Load More)
app.post("/api/channel/more-videos", async (req, res) => {
  try {
    const { uploadsPlaylistId, pageToken, channelId, existingVideos = [] } = req.body;
    if (!uploadsPlaylistId && !channelId) {
      return res.status(400).json({ error: "uploadsPlaylistId or channelId is required." });
    }
    if (!pageToken) {
      return res.status(400).json({ error: "pageToken is required." });
    }

    const targetPlaylistId = uploadsPlaylistId || "UU" + channelId.slice(2);

    if (!HAS_YT_API_KEY) {
      const chItem = (await resolveNoApiChannelItem(channelId)) || { id: channelId, snippet: {}, statistics: {} };
      const { videoDetailsList: newVideoDetails, nextPageToken: nextTok } = await fetchNoApiChannelVideos(channelId, pageToken);
      const allRawVideos = [
        ...existingVideos.map((ev: any) => ({
          id: ev.id,
          snippet: {
            title: ev.title,
            description: ev.description,
            publishedAt: ev.publishedAt,
            thumbnails: { medium: { url: ev.thumbnailUrl } }
          },
          contentDetails: { duration: ev.durationRaw },
          statistics: {
            viewCount: ev.viewCountNum,
            likeCount: ev.likeCountNum,
            commentCount: ev.commentCountNum
          }
        })),
        ...newVideoDetails
      ];
      const recomputed = computeChannelAnalytics(chItem, allRawVideos, targetPlaylistId, nextTok);
      return res.json({
        success: true,
        newVideosCount: newVideoDetails.length,
        totalLoaded: recomputed.loadedVideosCount,
        videos: recomputed.videos,
        nextPageToken: nextTok,
        schedule: recomputed.schedule,
        gapAnalysis: recomputed.gapAnalysis,
        durationAnalysis: recomputed.durationAnalysis
      });
    }
    const playlistUrl = `https://youtube.googleapis.com/youtube/v3/playlistItems?playlistId=${targetPlaylistId}&part=snippet,contentDetails&maxResults=50&pageToken=${encodeURIComponent(pageToken)}&key=${YOUTUBE_API_KEY}`;
    
    const plRes = await fetch(playlistUrl);
    const plData = await plRes.json();

    if (!plRes.ok) {
      return res.status(plRes.status).json({ error: plData.error?.message || "Failed to load more videos." });
    }

    const playlistItems = plData.items || [];
    const videoIds = playlistItems.map((item: any) => item.contentDetails?.videoId).filter(Boolean);

    let newVideoDetails: any[] = [];
    if (videoIds.length > 0) {
      const vUrl = `https://youtube.googleapis.com/youtube/v3/videos?id=${videoIds.join(",")}&part=snippet,contentDetails,statistics&key=${YOUTUBE_API_KEY}`;
      const vRes = await fetch(vUrl);
      const vData = await vRes.json();
      if (vRes.ok && vData.items) {
        newVideoDetails = vData.items;
      }
    }

    // Combine existing and new videos to recompute sequential gaps across the extended dataset
    // First, resolve channel item
    const channelUrl = `https://youtube.googleapis.com/youtube/v3/channels?id=${channelId}&part=snippet,contentDetails,statistics,brandingSettings&key=${YOUTUBE_API_KEY}`;
    const chRes = await fetch(channelUrl);
    const chData = await chRes.json();
    const chItem = chData.items?.[0] || { id: channelId, snippet: {}, statistics: {} };

    // Format new video details with raw properties matching videoDetailsList
    const allRawVideos = [...existingVideos.map((ev: any) => ({
      id: ev.id,
      snippet: {
        title: ev.title,
        description: ev.description,
        publishedAt: ev.publishedAt,
        thumbnails: { medium: { url: ev.thumbnailUrl } }
      },
      contentDetails: { duration: ev.durationRaw },
      statistics: {
        viewCount: ev.viewCountNum,
        likeCount: ev.likeCountNum,
        commentCount: ev.commentCountNum
      }
    })), ...newVideoDetails];

    const recomputed = computeChannelAnalytics(chItem, allRawVideos, targetPlaylistId, plData.nextPageToken);

    return res.json({
      success: true,
      newVideosCount: newVideoDetails.length,
      totalLoaded: recomputed.loadedVideosCount,
      videos: recomputed.videos,
      nextPageToken: plData.nextPageToken,
      schedule: recomputed.schedule,
      gapAnalysis: recomputed.gapAnalysis,
      durationAnalysis: recomputed.durationAnalysis
    });
  } catch (error: any) {
    console.error("Load more channel videos error:", error);
    return res.status(500).json({ error: error.message || "Failed to load more videos." });
  }
});

// API: Popular/Sample Videos for quick testing
app.get("/api/trending", async (req, res) => {
  const regionCode = String(req.query.regionCode || "IN");
  try {
    if (!HAS_YT_API_KEY) {
      const items = await fetchNoApiTrending(regionCode, 12);
      return res.json({ items, source: "innertube-no-api" });
    }
    const url = `https://youtube.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&chart=mostPopular&regionCode=${regionCode}&maxResults=12&key=${YOUTUBE_API_KEY}`;
    const resp = await fetch(url);
    const data = await resp.json();

    if (!resp.ok) {
      return res.status(resp.status).json({ error: data.error?.message || "Failed to fetch trending videos" });
    }

    const items = (data.items || []).map((v: any) => ({
      id: v.id,
      title: v.snippet?.title || "Untitled",
      channelTitle: v.snippet?.channelTitle || "Unknown Channel",
      thumbnailUrl: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url,
      views: v.statistics?.viewCount ? `${(parseInt(v.statistics.viewCount, 10) / 1000000).toFixed(1)}M` : "N/A",
      category: CATEGORY_MAP[v.snippet?.categoryId] || "Entertainment",
      type: "Popular"
    }));

    return res.json({ items });
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to fetch trending videos", message: err.message });
  }
});

// API: AI Analysis using Gemini
async function handleAiAnalysis(req: express.Request, res: express.Response) {
  try {
    let videoData = req.body.videoData;
    let comments = req.body.comments || [];

    // Support flat payload if called directly with video attributes
    if (!videoData && req.body.title) {
      videoData = {
        snippet: {
          title: req.body.title,
          description: req.body.description || "",
          categoryName: req.body.category || "Entertainment",
          categoryId: "N/A",
          channelTitle: req.body.channelTitle || "Unknown Channel",
          publishedDate: req.body.publishedDate || "Recently",
          tags: req.body.tags || []
        },
        contentDetails: {
          durationFormatted: req.body.duration || "N/A",
          durationRaw: req.body.duration || "N/A"
        },
        statistics: {
          viewCount: req.body.views || "0",
          likeCount: req.body.likes || "0",
          commentCount: req.body.commentsCount || "0"
        },
        calculatedMetrics: {
          engagementRate: req.body.engagementRate || 0
        }
      };
    }

    if (!videoData || !videoData.snippet) {
      return res.status(400).json({ error: "videoData is required for AI analysis" });
    }

    const geminiApiKey = process.env.GEMINI_API_KEY;
    if (!geminiApiKey) {
      return res.json(buildLocalCreatorAnalysis(videoData, comments));
    }

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });

    const commentsText = (comments || [])
      .slice(0, 20)
      .map((c: any) => `- "${c.textOriginal || c.textDisplay || c}" (${c.likeCount || 0} likes)`)
      .join("\n");

    const prompt = `You are an expert YouTube Strategist, SEO Auditor, and Content Intelligence Analyst.
Analyze the following YouTube video public metadata and comments:

VIDEO TITLE: ${videoData.snippet.title}
CHANNEL: ${videoData.snippet.channelTitle}
CATEGORY: ${videoData.snippet.categoryName || "Unknown"} (ID: ${videoData.snippet.categoryId || "N/A"})
PUBLISHED DATE: ${videoData.snippet.publishedDate || videoData.snippet.publishedAt || "Unknown"}
DURATION: ${videoData.contentDetails?.durationFormatted || videoData.contentDetails?.durationRaw || "N/A"}
VIEWS: ${videoData.statistics?.viewCount || "N/A"}
LIKES: ${videoData.statistics?.likeCount || "N/A"}
COMMENTS COUNT: ${videoData.statistics?.commentCount || "N/A"}
ENGAGEMENT RATE: ${videoData.calculatedMetrics?.engagementRate || 0}%
TAGS: ${(videoData.snippet.tags || []).join(", ") || "No tags provided"}

DESCRIPTION:
${(videoData.snippet.description || "").slice(0, 3000)}

TOP USER COMMENTS SAMPLE:
${commentsText || "No comments available"}

Perform a comprehensive, professional breakdown:
1. Executive Summary & Main Topic
2. Subtopics and Key Takeaways
3. Hook, Content Flow, Target Audience & Tone analysis
4. Detected Entities (Names, Core Concepts, Tools/Technologies)
5. Comprehensive SEO Audit:
   - Overall SEO Score (0-100)
   - Title Score (0-100) and actionable Title feedback
   - Description Completeness Score (0-100) and feedback
   - Tags Optimization Score (0-100) and feedback
   - 3-5 High-CTR Title Alternatives
   - Suggested high-volume search keywords & queries
   - Actionable creator optimization recommendations
6. Comment & Audience Sentiment breakdown (tone, positive %, neutral %, negative %, top community themes, recurring questions).

Return ONLY strict valid JSON matching the requested schema.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.7-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING, description: "Clear 2-3 sentence executive summary" },
            mainTopic: { type: Type.STRING, description: "Primary subject matter" },
            subtopics: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Key themes covered"
            },
            keyTakeaways: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Top 4-6 value bullets"
            },
            hookAndStructure: {
              type: Type.OBJECT,
              properties: {
                hookAnalysis: { type: Type.STRING },
                contentFlow: { type: Type.STRING },
                targetAudience: { type: Type.STRING },
                tone: { type: Type.STRING }
              },
              required: ["hookAnalysis", "contentFlow", "targetAudience", "tone"]
            },
            detectedEntities: {
              type: Type.OBJECT,
              properties: {
                names: { type: Type.ARRAY, items: { type: Type.STRING } },
                concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                technologiesOrTools: { type: Type.ARRAY, items: { type: Type.STRING } }
              },
              required: ["names", "concepts", "technologiesOrTools"]
            },
            seoAudit: {
              type: Type.OBJECT,
              properties: {
                overallScore: { type: Type.INTEGER },
                titleScore: { type: Type.INTEGER },
                titleFeedback: { type: Type.STRING },
                descriptionScore: { type: Type.INTEGER },
                descriptionFeedback: { type: Type.STRING },
                tagsScore: { type: Type.INTEGER },
                tagsFeedback: { type: Type.STRING },
                suggestedTitles: { type: Type.ARRAY, items: { type: Type.STRING }, description: "High CTR alternative titles" },
                suggestedSearchKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                actionableTips: { type: Type.ARRAY, items: { type: Type.STRING } }
              },
              required: [
                "overallScore",
                "titleScore",
                "titleFeedback",
                "descriptionScore",
                "descriptionFeedback",
                "tagsScore",
                "tagsFeedback",
                "suggestedSearchKeywords",
                "actionableTips"
              ]
            },
            commentSentimentSummary: {
              type: Type.OBJECT,
              properties: {
                overallTone: { type: Type.STRING },
                positivePct: { type: Type.INTEGER },
                neutralPct: { type: Type.INTEGER },
                negativePct: { type: Type.INTEGER },
                topThemes: { type: Type.ARRAY, items: { type: Type.STRING } },
                communityQuestions: { type: Type.ARRAY, items: { type: Type.STRING } }
              },
              required: ["overallTone", "positivePct", "neutralPct", "negativePct", "topThemes", "communityQuestions"]
            }
          },
          required: ["summary", "mainTopic", "subtopics", "keyTakeaways", "hookAndStructure", "detectedEntities", "seoAudit"]
        }
      }
    });

    let rawText = response.text?.trim() || "";
    if (!rawText) {
      throw new Error("Empty response from AI model");
    }

    // Strip markdown code fences if present
    if (rawText.startsWith("```json")) {
      rawText = rawText.replace(/^```json\s*/, "").replace(/\s*```$/, "");
    } else if (rawText.startsWith("```")) {
      rawText = rawText.replace(/^```\s*/, "").replace(/\s*```$/, "");
    }

    const parsed = JSON.parse(rawText);
    return res.json(parsed);
  } catch (err: any) {
    console.error("AI Analysis error:", err);
    return res.status(500).json({
      error: "AI analysis could not be completed.",
      message: err.message || "Unknown error"
    });
  }
}

app.post("/api/ai-analyze", handleAiAnalysis);
app.post("/api/analyze-video", handleAiAnalysis);

// ============================================================================
// COMPLETE YOUTUBE DATA API v3 PUBLIC ENDPOINT SUITE (14 OFFICIAL RESOURCES)
// Every endpoint is cache-first (30m–24h TTL), deduplicated, input-validated,
// and rate-limited strictly on upstream cache misses.
// ============================================================================

const YOUTUBE_API_BASE = "https://youtube.googleapis.com/youtube/v3";

async function cachedYouTubeGet(
  req: express.Request,
  res: express.Response,
  cacheKey: string,
  resourcePath: string,
  params: Record<string, string>,
  ttlMs: number = CACHE_TTL_MS,
  transform?: (json: any) => any
) {
  const startTime = Date.now();
  const forceRefresh = req.query.forceRefresh === "true" || req.query.refresh === "1";

  if (!forceRefresh) {
    const entry = getCacheEntry(cacheKey);
    if (entry) {
      return res.json({
        ...entry.data,
        meta: {
          cached: true,
          cachedAt: entry.cachedAt,
          responseTimeMs: Date.now() - startTime
        }
      });
    }
  }

  const clientIp = req.ip || req.socket.remoteAddress || "client";
  const rateCheck = checkRateLimit(clientIp);
  if (!rateCheck.allowed) {
    return res.status(429).json({
      error: `Rate limit active. Please wait ${rateCheck.retryAfter}s before sending a fresh request.`,
      retryAfter: rateCheck.retryAfter
    });
  }

  if (!HAS_YT_API_KEY) {
    if (resourcePath === "videoCategories") {
      const items = Object.entries(CATEGORY_MAP).map(([id, title]) => ({ id, title, assignable: true }));
      return res.json({ items, meta: { cached: false, source: "local-map" } });
    }
    if (resourcePath === "i18nRegions") {
      const items = [
        { code: "IN", name: "India" }, { code: "US", name: "United States" },
        { code: "GB", name: "United Kingdom" }, { code: "CA", name: "Canada" },
        { code: "AU", name: "Australia" }, { code: "DE", name: "Germany" },
        { code: "FR", name: "France" }, { code: "JP", name: "Japan" },
        { code: "KR", name: "South Korea" }, { code: "BR", name: "Brazil" },
        { code: "SG", name: "Singapore" }, { code: "AE", name: "United Arab Emirates" }
      ];
      return res.json({ items, meta: { cached: false, source: "local-map" } });
    }
    if (resourcePath === "i18nLanguages") {
      const items = [
        { code: "en", name: "English" }, { code: "hi", name: "Hindi" },
        { code: "es", name: "Spanish" }, { code: "fr", name: "French" },
        { code: "de", name: "German" }, { code: "ja", name: "Japanese" },
        { code: "ko", name: "Korean" }, { code: "pt", name: "Portuguese" },
        { code: "ar", name: "Arabic" }, { code: "ta", name: "Tamil" },
        { code: "te", name: "Telugu" }, { code: "bn", name: "Bengali" }
      ];
      return res.json({ items, meta: { cached: false, source: "local-map" } });
    }
    if (resourcePath === "channels") {
      const target = params.forHandle || params.id || params.forUsername || "";
      return resolveNoApiChannelItem(target)
        .then((ch) => res.json({ items: ch ? [ch] : [], meta: { cached: false, source: "innertube-no-api" } }))
        .catch((err) => res.status(500).json({ error: err.message }));
    }
    if (resourcePath === "playlists" && params.channelId) {
      return fetchNoApiChannelPlaylists(params.channelId, Number(params.maxResults) || 25)
        .then((payload) => res.json({ ...payload, meta: { cached: false, source: "innertube-no-api" } }))
        .catch((err) => res.status(500).json({ error: err.message }));
    }
    if (resourcePath === "playlistItems" && params.playlistId) {
      return fetchNoApiPlaylistItems(params.playlistId, Number(params.maxResults) || 25)
        .then((payload) => res.json({ ...payload, meta: { cached: false, source: "innertube-no-api" } }))
        .catch((err) => res.status(500).json({ error: err.message }));
    }
    if (resourcePath === "channelSections" && params.channelId) {
      return fetchNoApiChannelSections(params.channelId)
        .then((payload) => res.json({ ...payload, meta: { cached: false, source: "innertube-no-api" } }))
        .catch((err) => res.status(500).json({ error: err.message }));
    }
    if (resourcePath === "activities" && params.channelId) {
      return fetchNoApiChannelActivities(params.channelId, Number(params.maxResults) || 20)
        .then((payload) => res.json({ ...payload, meta: { cached: false, source: "innertube-no-api" } }))
        .catch((err) => res.status(500).json({ error: err.message }));
    }
    if (resourcePath === "commentThreads") {
      const targetVideoPromise = params.videoId
        ? Promise.resolve(params.videoId)
        : params.allThreadsRelatedToChannelId
          ? fetchNoApiChannelVideos(params.allThreadsRelatedToChannelId).then((r) => r.videoDetailsList[0]?.id || "")
          : Promise.resolve("");
      return targetVideoPromise
        .then((vid) => (vid ? fetchNoApiComments(vid, params.pageToken, Number(params.maxResults) || 20) : { items: [] }))
        .then((payload) => res.json({ ...payload, meta: { cached: false, source: "innertube-no-api" } }))
        .catch((err) => res.status(500).json({ error: err.message }));
    }
    if (resourcePath === "captions" && params.videoId) {
      return fetchNoApiVideoItem(params.videoId, false)
        .then((v) => {
          const tracks = (v?._extra?.captionTracks || []).map((t: any, i: number) => ({
            id: t.vssId || String(i),
            language: t.languageCode || "en",
            name: t.name?.simpleText || t.name?.runs?.[0]?.text || t.languageCode || "Caption",
            trackKind: t.kind === "asr" ? "ASR (Auto)" : "standard",
            isAutoSynced: t.kind === "asr",
            isDraft: false
          }));
          return res.json({ items: tracks, meta: { cached: false, source: "innertube-no-api" } });
        })
        .catch((err) => res.status(500).json({ error: err.message }));
    }
    return res.json({
      items: [],
      meta: { cached: false, source: "innertube-no-api", note: "No items available without YouTube Data API key." }
    });
  }

  try {
    const payload = await runDeduplicated(cacheKey, async () => {
      const qs = new URLSearchParams({ ...params, key: YOUTUBE_API_KEY });
      const upstream = await fetch(`${YOUTUBE_API_BASE}/${resourcePath}?${qs.toString()}`);
      const json = await upstream.json();
      if (!upstream.ok) {
        const err: any = new Error(json.error?.message || `YouTube ${resourcePath} request failed`);
        err.status = upstream.status;
        err.reason = json.error?.errors?.[0]?.reason;
        throw err;
      }
      return transform ? transform(json) : json;
    });

    setInCache(cacheKey, payload, ttlMs);
    return res.json({
      ...payload,
      meta: {
        cached: false,
        cachedAt: new Date().toISOString(),
        responseTimeMs: Date.now() - startTime
      }
    });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      error: err.message || "YouTube API request failed",
      reason: err.reason
    });
  }
}

// 0. Manifest of all 14 implemented YouTube Data API v3 public endpoints
const YT_ENDPOINTS_MANIFEST = [
  {
    id: "videos",
    resource: "videos.list",
    youtubeUrl: "GET /youtube/v3/videos",
    proxyRoute: "/api/yt/videos",
    method: "GET",
    parts: "snippet, contentDetails, statistics, status, player, topicDetails, recordingDetails, liveStreamingDetails, localizations",
    cacheTtlMinutes: 30,
    description: "Full video metadata, duration, tags, live details, region restrictions, or regional trending chart (chart=mostPopular)."
  },
  {
    id: "channels",
    resource: "channels.list",
    youtubeUrl: "GET /youtube/v3/channels",
    proxyRoute: "/api/yt/channels",
    method: "GET",
    parts: "snippet, contentDetails, statistics, brandingSettings, status, topicDetails, localizations",
    cacheTtlMinutes: 30,
    description: "Complete channel profile, subscriber/video/view totals, keywords, banner, topic categories, and uploads playlist ID."
  },
  {
    id: "channelSections",
    resource: "channelSections.list",
    youtubeUrl: "GET /youtube/v3/channelSections",
    proxyRoute: "/api/yt/channel-sections",
    method: "GET",
    parts: "snippet, contentDetails",
    cacheTtlMinutes: 30,
    description: "Channel homepage layout shelves — featured channels, curated playlists, popular uploads, and custom sections."
  },
  {
    id: "playlists",
    resource: "playlists.list",
    youtubeUrl: "GET /youtube/v3/playlists",
    proxyRoute: "/api/yt/playlists",
    method: "GET",
    parts: "snippet, contentDetails, status, player, localizations",
    cacheTtlMinutes: 30,
    description: "All public playlists created by a channel or metadata for a specific playlist ID."
  },
  {
    id: "playlistItems",
    resource: "playlistItems.list",
    youtubeUrl: "GET /youtube/v3/playlistItems",
    proxyRoute: "/api/yt/playlist-items",
    method: "GET",
    parts: "snippet, contentDetails, status",
    cacheTtlMinutes: 30,
    description: "Paginated video items inside any playlist or a channel's full uploads list."
  },
  {
    id: "commentThreads",
    resource: "commentThreads.list",
    youtubeUrl: "GET /youtube/v3/commentThreads",
    proxyRoute: "/api/yt/comment-threads",
    method: "GET",
    parts: "snippet, replies",
    cacheTtlMinutes: 30,
    description: "Top-level comment threads for any video or across an entire channel, sorted by relevance or newest."
  },
  {
    id: "comments",
    resource: "comments.list",
    youtubeUrl: "GET /youtube/v3/comments",
    proxyRoute: "/api/yt/comments",
    method: "GET",
    parts: "snippet",
    cacheTtlMinutes: 30,
    description: "Nested replies inside a specific comment thread via parentId."
  },
  {
    id: "search",
    resource: "search.list",
    youtubeUrl: "GET /youtube/v3/search",
    proxyRoute: "/api/yt/search",
    method: "GET",
    parts: "snippet",
    cacheTtlMinutes: 30,
    description: "Global or channel-scoped YouTube search across videos, channels, and playlists."
  },
  {
    id: "activities",
    resource: "activities.list",
    youtubeUrl: "GET /youtube/v3/activities",
    proxyRoute: "/api/yt/activities",
    method: "GET",
    parts: "snippet, contentDetails",
    cacheTtlMinutes: 30,
    description: "Chronological feed of public channel actions (uploads, playlist additions, recommendations)."
  },
  {
    id: "subscriptions",
    resource: "subscriptions.list",
    youtubeUrl: "GET /youtube/v3/subscriptions",
    proxyRoute: "/api/yt/subscriptions",
    method: "GET",
    parts: "snippet, contentDetails",
    cacheTtlMinutes: 30,
    description: "Public subscriptions list of a channel (gracefully detects private subscription settings)."
  },
  {
    id: "captions",
    resource: "captions.list",
    youtubeUrl: "GET /youtube/v3/captions",
    proxyRoute: "/api/yt/captions",
    method: "GET",
    parts: "snippet",
    cacheTtlMinutes: 30,
    description: "All available subtitle/caption tracks for a video, including language codes and auto-generated vs manual status."
  },
  {
    id: "videoCategories",
    resource: "videoCategories.list",
    youtubeUrl: "GET /youtube/v3/videoCategories",
    proxyRoute: "/api/yt/video-categories",
    method: "GET",
    parts: "snippet",
    cacheTtlMinutes: 1440,
    description: "Official YouTube video category taxonomy for any country/region code."
  },
  {
    id: "i18nLanguages",
    resource: "i18nLanguages.list",
    youtubeUrl: "GET /youtube/v3/i18nLanguages",
    proxyRoute: "/api/yt/i18n-languages",
    method: "GET",
    parts: "snippet",
    cacheTtlMinutes: 1440,
    description: "All official YouTube supported UI and metadata languages."
  },
  {
    id: "i18nRegions",
    resource: "i18nRegions.list",
    youtubeUrl: "GET /youtube/v3/i18nRegions",
    proxyRoute: "/api/yt/i18n-regions",
    method: "GET",
    parts: "snippet",
    cacheTtlMinutes: 1440,
    description: "All official YouTube supported country and region codes."
  }
];

app.get("/api/yt/endpoints", (_req, res) => {
  res.json({
    total: YT_ENDPOINTS_MANIFEST.length,
    cacheStats: {
      activeCachedKeys: cache.size,
      defaultTtlMinutes: Math.round(CACHE_TTL_MS / 60000),
      staticTtlHours: Math.round(STATIC_CACHE_TTL_MS / 3600000),
      rateLimitWindowSeconds: Math.round(RATE_LIMIT_WINDOW_MS / 1000),
      maxFreshRequestsPerWindow: MAX_REQUESTS_PER_WINDOW
    },
    endpoints: YT_ENDPOINTS_MANIFEST
  });
});

// 1. videos.list (by id or chart=mostPopular)
app.get("/api/yt/videos", (req, res) => {
  const id = typeof req.query.id === "string" ? req.query.id.trim() : "";
  const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode.trim().toUpperCase() : "IN";
  const videoCategoryId = typeof req.query.videoCategoryId === "string" ? req.query.videoCategoryId.trim() : "";
  const maxResults = clampMaxResults(req.query.maxResults, 12, 50);

  if (id) {
    const ids = id.split(",").map((s) => s.trim()).filter(Boolean);
    if (ids.length === 0 || ids.length > 50 || !ids.every(isValidYouTubeId)) {
      return res.status(400).json({ error: "Invalid video id parameter." });
    }
    const parts = "snippet,contentDetails,statistics,status,player,topicDetails,recordingDetails,liveStreamingDetails,localizations";
    if (!HAS_YT_API_KEY) {
      return Promise.all(ids.map((vid) => fetchNoApiVideoItem(vid, true).catch(() => null)))
        .then((list) => res.json({ items: list.filter(Boolean), meta: { cached: false, source: "innertube-no-api" } }))
        .catch((err) => res.status(500).json({ error: err.message }));
    }
    return cachedYouTubeGet(
      req,
      res,
      `yt_videos_id_${ids.join(",")}`,
      "videos",
      { id: ids.join(","), part: parts },
      CACHE_TTL_MS
    );
  }

  if (!isValidRegionCode(regionCode)) {
    return res.status(400).json({ error: "Invalid regionCode (expected 2-letter ISO code like IN, US)." });
  }
  const params: Record<string, string> = {
    chart: "mostPopular",
    regionCode,
    part: "snippet,contentDetails,statistics",
    maxResults: String(maxResults)
  };
  if (videoCategoryId && /^\d{1,3}$/.test(videoCategoryId)) {
    params.videoCategoryId = videoCategoryId;
  }

  if (!HAS_YT_API_KEY) {
    return fetchNoApiTrending(regionCode, maxResults)
      .then((items) =>
        res.json({
          items: items.map((v) => ({
            id: v.id,
            title: v.title,
            channelId: v.channelId || "",
            channelTitle: v.channelTitle,
            publishedAt: "",
            categoryId: "24",
            categoryName: "Trending",
            thumbnailUrl: v.thumbnailUrl,
            duration: "",
            viewCount: Number(String(v.views).replace(/[^\d]/g, "")) || 0,
            likeCount: 0,
            commentCount: 0
          })),
          totalResults: items.length,
          meta: { cached: false, source: "innertube-no-api" }
        })
      )
      .catch((err) => res.status(500).json({ error: err.message }));
  }

  return cachedYouTubeGet(
    req,
    res,
    `yt_videos_chart_${regionCode}_${videoCategoryId || "all"}_${maxResults}`,
    "videos",
    params,
    CACHE_TTL_MS,
    (json) => ({
      items: (json.items || []).map((v: any) => ({
        id: v.id,
        title: v.snippet?.title || "Untitled",
        channelId: v.snippet?.channelId || "",
        channelTitle: v.snippet?.channelTitle || "",
        publishedAt: v.snippet?.publishedAt || "",
        categoryId: v.snippet?.categoryId || "",
        categoryName: CATEGORY_MAP[v.snippet?.categoryId] || "General",
        thumbnailUrl: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url,
        duration: parseDuration(v.contentDetails?.duration).formatted,
        viewCount: Number(v.statistics?.viewCount || 0),
        likeCount: Number(v.statistics?.likeCount || 0),
        commentCount: Number(v.statistics?.commentCount || 0)
      })),
      totalResults: json.pageInfo?.totalResults || 0
    })
  );
});

// 2. channels.list (by id, forHandle, or forUsername)
app.get("/api/yt/channels", (req, res) => {
  const id = typeof req.query.id === "string" ? req.query.id.trim() : "";
  const forHandle = typeof req.query.forHandle === "string" ? req.query.forHandle.trim().replace(/^@/, "") : "";
  const forUsername = typeof req.query.forUsername === "string" ? req.query.forUsername.trim() : "";

  const parts = "snippet,contentDetails,statistics,brandingSettings,status,topicDetails,localizations";
  const params: Record<string, string> = { part: parts };
  let key = "";

  if (id) {
    if (!isValidYouTubeId(id)) return res.status(400).json({ error: "Invalid channel id." });
    params.id = id;
    key = `yt_channels_id_${id}`;
  } else if (forHandle) {
    if (forHandle.length > 64) return res.status(400).json({ error: "Invalid handle." });
    params.forHandle = forHandle;
    key = `yt_channels_handle_${forHandle.toLowerCase()}`;
  } else if (forUsername) {
    if (forUsername.length > 64) return res.status(400).json({ error: "Invalid username." });
    params.forUsername = forUsername;
    key = `yt_channels_user_${forUsername.toLowerCase()}`;
  } else {
    return res.status(400).json({ error: "Provide id, forHandle, or forUsername." });
  }

  return cachedYouTubeGet(req, res, key, "channels", params, CACHE_TTL_MS);
});

// 3. channelSections.list (homepage shelves)
app.get("/api/yt/channel-sections", (req, res) => {
  const channelId = typeof req.query.channelId === "string" ? req.query.channelId.trim() : "";
  if (!isValidYouTubeId(channelId)) {
    return res.status(400).json({ error: "Valid channelId is required." });
  }

  return cachedYouTubeGet(
    req,
    res,
    `yt_channel_sections_${channelId}`,
    "channelSections",
    { channelId, part: "snippet,contentDetails" },
    CACHE_TTL_MS,
    (json) => ({
      items: (json.items || []).map((sec: any) => ({
        id: sec.id,
        type: sec.snippet?.type || "unknown",
        title: sec.snippet?.title || "",
        position: sec.snippet?.position ?? 0,
        playlists: sec.contentDetails?.playlists || [],
        channels: sec.contentDetails?.channels || []
      }))
    })
  );
});

// 4. playlists.list (by channelId or playlist id)
app.get("/api/yt/playlists", (req, res) => {
  const channelId = typeof req.query.channelId === "string" ? req.query.channelId.trim() : "";
  const id = typeof req.query.id === "string" ? req.query.id.trim() : "";
  const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken.trim() : "";
  const maxResults = clampMaxResults(req.query.maxResults, 20, 50);

  const params: Record<string, string> = {
    part: "snippet,contentDetails,status",
    maxResults: String(maxResults)
  };
  let key = "";

  if (channelId) {
    if (!isValidYouTubeId(channelId)) return res.status(400).json({ error: "Invalid channelId." });
    params.channelId = channelId;
    key = `yt_playlists_ch_${channelId}_${maxResults}_${pageToken || "p1"}`;
  } else if (id) {
    if (!isValidYouTubeId(id)) return res.status(400).json({ error: "Invalid playlist id." });
    params.id = id;
    key = `yt_playlists_id_${id}`;
  } else {
    return res.status(400).json({ error: "Provide channelId or id." });
  }
  if (pageToken) params.pageToken = pageToken;

  return cachedYouTubeGet(req, res, key, "playlists", params, CACHE_TTL_MS, (json) => ({
    items: (json.items || []).map((pl: any) => ({
      id: pl.id,
      title: pl.snippet?.title || "Untitled Playlist",
      description: pl.snippet?.description || "",
      publishedAt: pl.snippet?.publishedAt || "",
      thumbnailUrl: pl.snippet?.thumbnails?.medium?.url || pl.snippet?.thumbnails?.default?.url,
      itemCount: pl.contentDetails?.itemCount ?? 0,
      privacyStatus: pl.status?.privacyStatus || "public",
      channelTitle: pl.snippet?.channelTitle || "",
      channelId: pl.snippet?.channelId || ""
    })),
    nextPageToken: json.nextPageToken,
    totalResults: json.pageInfo?.totalResults || 0
  }));
});

// 5. playlistItems.list (videos inside any playlist)
app.get("/api/yt/playlist-items", (req, res) => {
  const playlistId = typeof req.query.playlistId === "string" ? req.query.playlistId.trim() : "";
  const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken.trim() : "";
  const maxResults = clampMaxResults(req.query.maxResults, 25, 50);

  if (!isValidYouTubeId(playlistId)) {
    return res.status(400).json({ error: "Valid playlistId is required." });
  }

  const params: Record<string, string> = {
    playlistId,
    part: "snippet,contentDetails,status",
    maxResults: String(maxResults)
  };
  if (pageToken) params.pageToken = pageToken;

  return cachedYouTubeGet(
    req,
    res,
    `yt_playlist_items_${playlistId}_${maxResults}_${pageToken || "p1"}`,
    "playlistItems",
    params,
    CACHE_TTL_MS,
    (json) => ({
      items: (json.items || []).map((item: any) => ({
        id: item.id,
        videoId: item.contentDetails?.videoId || item.snippet?.resourceId?.videoId || "",
        title: item.snippet?.title || "Untitled",
        description: item.snippet?.description || "",
        position: item.snippet?.position ?? 0,
        publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || "",
        channelTitle: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || "",
        thumbnailUrl: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url,
        privacyStatus: item.status?.privacyStatus || "public"
      })),
      nextPageToken: json.nextPageToken,
      totalResults: json.pageInfo?.totalResults || 0
    })
  );
});

// 6. commentThreads.list (for a video OR across a channel)
app.get("/api/yt/comment-threads", (req, res) => {
  const videoId = typeof req.query.videoId === "string" ? req.query.videoId.trim() : "";
  const channelId = typeof req.query.channelId === "string" ? req.query.channelId.trim() : "";
  const order = req.query.order === "time" ? "time" : "relevance";
  const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken.trim() : "";
  const maxResults = clampMaxResults(req.query.maxResults, 20, 50);

  const params: Record<string, string> = {
    part: "snippet,replies",
    order,
    maxResults: String(maxResults),
    textFormat: "plainText"
  };
  let key = "";

  if (videoId) {
    if (!isValidYouTubeId(videoId)) return res.status(400).json({ error: "Invalid videoId." });
    params.videoId = videoId;
    key = `yt_ct_vid_${videoId}_${order}_${maxResults}_${pageToken || "p1"}`;
  } else if (channelId) {
    if (!isValidYouTubeId(channelId)) return res.status(400).json({ error: "Invalid channelId." });
    params.allThreadsRelatedToChannelId = channelId;
    key = `yt_ct_ch_${channelId}_${order}_${maxResults}_${pageToken || "p1"}`;
  } else {
    return res.status(400).json({ error: "Provide videoId or channelId." });
  }
  if (pageToken) params.pageToken = pageToken;

  return cachedYouTubeGet(req, res, key, "commentThreads", params, CACHE_TTL_MS, (json) => ({
    items: (json.items || []).map((ct: any) => {
      const top = ct.snippet?.topLevelComment?.snippet || {};
      return {
        id: ct.id,
        videoId: ct.snippet?.videoId || top.videoId || "",
        authorDisplayName: top.authorDisplayName || "Anonymous",
        authorProfileImageUrl: top.authorProfileImageUrl,
        textOriginal: top.textOriginal || top.textDisplay || "",
        likeCount: top.likeCount || 0,
        publishedAt: top.publishedAt || "",
        totalReplyCount: ct.snippet?.totalReplyCount || 0,
        replies: (ct.replies?.comments || []).map((r: any) => ({
          id: r.id,
          authorDisplayName: r.snippet?.authorDisplayName || "Anonymous",
          authorProfileImageUrl: r.snippet?.authorProfileImageUrl,
          textOriginal: r.snippet?.textOriginal || r.snippet?.textDisplay || "",
          likeCount: r.snippet?.likeCount || 0,
          publishedAt: r.snippet?.publishedAt || ""
        }))
      };
    }),
    nextPageToken: json.nextPageToken
  }));
});

// 7. comments.list (nested replies for a comment thread via parentId)
app.get("/api/yt/comments", (req, res) => {
  const parentId = typeof req.query.parentId === "string" ? req.query.parentId.trim() : "";
  const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken.trim() : "";
  const maxResults = clampMaxResults(req.query.maxResults, 25, 50);

  if (!parentId || parentId.length > 100 || !/^[a-zA-Z0-9._-]+$/.test(parentId)) {
    return res.status(400).json({ error: "Valid parentId is required." });
  }

  const params: Record<string, string> = {
    parentId,
    part: "snippet",
    maxResults: String(maxResults),
    textFormat: "plainText"
  };
  if (pageToken) params.pageToken = pageToken;

  return cachedYouTubeGet(
    req,
    res,
    `yt_comments_${parentId}_${maxResults}_${pageToken || "p1"}`,
    "comments",
    params,
    CACHE_TTL_MS,
    (json) => ({
      items: (json.items || []).map((c: any) => ({
        id: c.id,
        authorDisplayName: c.snippet?.authorDisplayName || "Anonymous",
        authorProfileImageUrl: c.snippet?.authorProfileImageUrl,
        textOriginal: c.snippet?.textOriginal || c.snippet?.textDisplay || "",
        likeCount: c.snippet?.likeCount || 0,
        publishedAt: c.snippet?.publishedAt || ""
      })),
      nextPageToken: json.nextPageToken
    })
  );
});

// 8. search.list (global or channel-scoped search)
app.get("/api/yt/search", (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const channelId = typeof req.query.channelId === "string" ? req.query.channelId.trim() : "";
  const typeRaw = typeof req.query.type === "string" ? req.query.type.trim() : "video,channel,playlist";
  const orderRaw = typeof req.query.order === "string" ? req.query.order.trim() : "relevance";
  const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode.trim().toUpperCase() : "";
  const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken.trim() : "";
  const maxResults = clampMaxResults(req.query.maxResults, 12, 25);

  if (!q && !channelId) {
    return res.status(400).json({ error: "Provide search query (q) or channelId." });
  }
  if (q.length > 120) {
    return res.status(400).json({ error: "Search query too long." });
  }

  const allowedTypes = new Set(["video", "channel", "playlist"]);
  const cleanTypes = typeRaw
    .split(",")
    .map((t) => t.trim())
    .filter((t) => allowedTypes.has(t));
  const finalType = cleanTypes.length > 0 ? cleanTypes.join(",") : "video,channel,playlist";

  const allowedOrders = new Set(["relevance", "date", "rating", "title", "viewCount"]);
  const finalOrder = allowedOrders.has(orderRaw) ? orderRaw : "relevance";

  const params: Record<string, string> = {
    part: "snippet",
    type: finalType,
    order: finalOrder,
    maxResults: String(maxResults)
  };
  if (q) params.q = q;
  if (channelId) {
    if (!isValidYouTubeId(channelId)) return res.status(400).json({ error: "Invalid channelId." });
    params.channelId = channelId;
  }
  if (regionCode && isValidRegionCode(regionCode)) params.regionCode = regionCode;
  if (pageToken) params.pageToken = pageToken;

  if (!HAS_YT_API_KEY) {
    return searchNoApiYouTube(q || channelId, finalType, finalOrder, maxResults)
      .then((payload) =>
        res.json({
          ...payload,
          meta: { cached: false, source: "innertube-no-api", cachedAt: new Date().toISOString() }
        })
      )
      .catch((err) => res.status(500).json({ error: err.message || "Search failed" }));
  }

  return cachedYouTubeGet(
    req,
    res,
    `yt_search_${q.toLowerCase()}_${channelId}_${finalType}_${finalOrder}_${regionCode}_${maxResults}_${pageToken || "p1"}`,
    "search",
    params,
    CACHE_TTL_MS,
    (json) => ({
      items: (json.items || []).map((item: any) => {
        const kind = item.id?.kind === "youtube#channel"
          ? "channel"
          : item.id?.kind === "youtube#playlist"
          ? "playlist"
          : "video";
        const resolvedId = item.id?.videoId || item.id?.channelId || item.id?.playlistId || "";
        return {
          kind,
          id: resolvedId,
          title: item.snippet?.title || "Untitled",
          description: item.snippet?.description || "",
          channelId: item.snippet?.channelId || "",
          channelTitle: item.snippet?.channelTitle || "",
          publishedAt: item.snippet?.publishedAt || "",
          thumbnailUrl: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url,
          liveBroadcastContent: item.snippet?.liveBroadcastContent
        };
      }),
      nextPageToken: json.nextPageToken,
      totalResults: json.pageInfo?.totalResults || 0
    })
  );
});

// 9. activities.list (channel public activity feed)
app.get("/api/yt/activities", (req, res) => {
  const channelId = typeof req.query.channelId === "string" ? req.query.channelId.trim() : "";
  const maxResults = clampMaxResults(req.query.maxResults, 20, 50);

  if (!isValidYouTubeId(channelId)) {
    return res.status(400).json({ error: "Valid channelId is required." });
  }

  return cachedYouTubeGet(
    req,
    res,
    `yt_activities_${channelId}_${maxResults}`,
    "activities",
    { channelId, part: "snippet,contentDetails", maxResults: String(maxResults) },
    CACHE_TTL_MS,
    (json) => ({
      items: (json.items || []).map((act: any) => ({
        id: act.id,
        type: act.snippet?.type || "activity",
        title: act.snippet?.title || "",
        description: act.snippet?.description || "",
        publishedAt: act.snippet?.publishedAt || "",
        thumbnailUrl: act.snippet?.thumbnails?.medium?.url || act.snippet?.thumbnails?.default?.url,
        videoId:
          act.contentDetails?.upload?.videoId ||
          act.contentDetails?.playlistItem?.resourceId?.videoId ||
          act.contentDetails?.recommendation?.resourceId?.videoId ||
          undefined,
        playlistId: act.contentDetails?.playlistItem?.playlistId || undefined
      }))
    })
  );
});

// 10. subscriptions.list (public channel subscriptions, graceful handling when private)
app.get("/api/yt/subscriptions", async (req, res) => {
  if (!HAS_YT_API_KEY) {
    return res.json({
      private: true,
      message: "Channel subscriptions are private or require an official YouTube Data API key.",
      items: [],
      meta: { cached: false, source: "innertube-no-api" }
    });
  }
  const startTime = Date.now();
  const channelId = typeof req.query.channelId === "string" ? req.query.channelId.trim() : "";
  const maxResults = clampMaxResults(req.query.maxResults, 20, 50);
  const forceRefresh = req.query.forceRefresh === "true";

  if (!isValidYouTubeId(channelId)) {
    return res.status(400).json({ error: "Valid channelId is required." });
  }

  const cacheKey = `yt_subscriptions_${channelId}_${maxResults}`;
  if (!forceRefresh) {
    const entry = getCacheEntry(cacheKey);
    if (entry) {
      return res.json({
        ...entry.data,
        meta: { cached: true, cachedAt: entry.cachedAt, responseTimeMs: Date.now() - startTime }
      });
    }
  }

  const clientIp = req.ip || req.socket.remoteAddress || "client";
  const rateCheck = checkRateLimit(clientIp);
  if (!rateCheck.allowed) {
    return res.status(429).json({
      error: `Rate limit active. Please wait ${rateCheck.retryAfter}s.`,
      retryAfter: rateCheck.retryAfter
    });
  }

  try {
    const qs = new URLSearchParams({
      channelId,
      part: "snippet,contentDetails",
      maxResults: String(maxResults),
      key: YOUTUBE_API_KEY
    });
    const upstream = await fetch(`${YOUTUBE_API_BASE}/subscriptions?${qs.toString()}`);
    const json = await upstream.json();

    if (!upstream.ok) {
      const reason = json.error?.errors?.[0]?.reason;
      if (upstream.status === 403 || reason === "subscriptionForbidden") {
        const privatePayload = {
          private: true,
          message: "This channel keeps its subscriptions list private.",
          items: []
        };
        setInCache(cacheKey, privatePayload, CACHE_TTL_MS);
        return res.json({
          ...privatePayload,
          meta: { cached: false, cachedAt: new Date().toISOString(), responseTimeMs: Date.now() - startTime }
        });
      }
      return res.status(upstream.status).json({ error: json.error?.message || "Failed to fetch subscriptions." });
    }

    const payload = {
      private: false,
      items: (json.items || []).map((sub: any) => ({
        id: sub.id,
        channelId: sub.snippet?.resourceId?.channelId || "",
        title: sub.snippet?.title || "Channel",
        description: sub.snippet?.description || "",
        publishedAt: sub.snippet?.publishedAt || "",
        thumbnailUrl: sub.snippet?.thumbnails?.medium?.url || sub.snippet?.thumbnails?.default?.url,
        totalItemCount: sub.contentDetails?.totalItemCount
      })),
      totalResults: json.pageInfo?.totalResults || 0
    };
    setInCache(cacheKey, payload, CACHE_TTL_MS);
    return res.json({
      ...payload,
      meta: { cached: false, cachedAt: new Date().toISOString(), responseTimeMs: Date.now() - startTime }
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Failed to fetch subscriptions." });
  }
});

// 11. captions.list (available caption/subtitle tracks for a video)
app.get("/api/yt/captions", (req, res) => {
  const videoId = typeof req.query.videoId === "string" ? req.query.videoId.trim() : "";
  if (!isValidYouTubeId(videoId)) {
    return res.status(400).json({ error: "Valid videoId is required." });
  }

  return cachedYouTubeGet(
    req,
    res,
    `yt_captions_${videoId}`,
    "captions",
    { videoId, part: "snippet" },
    CACHE_TTL_MS,
    (json) => ({
      items: (json.items || []).map((cap: any) => ({
        id: cap.id,
        language: cap.snippet?.language || "unknown",
        name: cap.snippet?.name || "",
        trackKind: cap.snippet?.trackKind || "standard",
        isAutoSynced: cap.snippet?.isAutoSynced,
        isCC: cap.snippet?.isCC,
        isDraft: cap.snippet?.isDraft,
        status: cap.snippet?.status || "serving",
        lastUpdated: cap.snippet?.lastUpdated
      }))
    })
  );
});

// 12. videoCategories.list (24h cache)
app.get("/api/yt/video-categories", (req, res) => {
  const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode.trim().toUpperCase() : "IN";
  const hl = typeof req.query.hl === "string" ? req.query.hl.trim() : "en_US";

  if (!isValidRegionCode(regionCode)) {
    return res.status(400).json({ error: "Invalid regionCode." });
  }
  if (!isValidLocale(hl)) {
    return res.status(400).json({ error: "Invalid hl locale." });
  }

  return cachedYouTubeGet(
    req,
    res,
    `yt_video_categories_${regionCode}_${hl}`,
    "videoCategories",
    { regionCode, hl, part: "snippet" },
    STATIC_CACHE_TTL_MS,
    (json) => ({
      regionCode,
      items: (json.items || []).map((cat: any) => ({
        id: cat.id,
        title: cat.snippet?.title || "",
        assignable: Boolean(cat.snippet?.assignable)
      }))
    })
  );
});

// 13. i18nLanguages.list (24h cache)
app.get("/api/yt/i18n-languages", (req, res) => {
  const hl = typeof req.query.hl === "string" ? req.query.hl.trim() : "en_US";
  if (!isValidLocale(hl)) {
    return res.status(400).json({ error: "Invalid hl locale." });
  }

  return cachedYouTubeGet(
    req,
    res,
    `yt_i18n_languages_${hl}`,
    "i18nLanguages",
    { hl, part: "snippet" },
    STATIC_CACHE_TTL_MS,
    (json) => ({
      items: (json.items || []).map((l: any) => ({
        id: l.id,
        hl: l.snippet?.hl || l.id,
        name: l.snippet?.name || ""
      }))
    })
  );
});

// 14. i18nRegions.list (24h cache)
app.get("/api/yt/i18n-regions", (req, res) => {
  const hl = typeof req.query.hl === "string" ? req.query.hl.trim() : "en_US";
  if (!isValidLocale(hl)) {
    return res.status(400).json({ error: "Invalid hl locale." });
  }

  return cachedYouTubeGet(
    req,
    res,
    `yt_i18n_regions_${hl}`,
    "i18nRegions",
    { hl, part: "snippet" },
    STATIC_CACHE_TTL_MS,
    (json) => ({
      items: (json.items || []).map((r: any) => ({
        id: r.id,
        gl: r.snippet?.gl || r.id,
        name: r.snippet?.name || ""
      }))
    })
  );
});

// GitHub Public Profile Endpoint for Creator Card (UmangSattawan) — 6h server cache
const GITHUB_CREATOR_USERNAME = "UmangSattawan";
const GITHUB_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

app.get("/api/github/profile", async (_req, res) => {
  const cacheKey = `github_profile_${GITHUB_CREATOR_USERNAME.toLowerCase()}`;
  const cached = getCacheEntry(cacheKey);
  if (cached) {
    return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
  }

  const fallbackProfile = {
    login: GITHUB_CREATOR_USERNAME,
    name: "Umang Sattawan",
    avatarUrl: `https://github.com/${GITHUB_CREATOR_USERNAME}.png`,
    bio: null as string | null,
    htmlUrl: `https://github.com/${GITHUB_CREATOR_USERNAME}`,
    publicRepos: null as number | null,
    followers: null as number | null,
    following: null as number | null,
    location: null as string | null,
    fallback: true
  };

  try {
    const profile = await runDeduplicated(cacheKey, async () => {
      const ghRes = await fetch(`https://api.github.com/users/${GITHUB_CREATOR_USERNAME}`, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "YTIntel-App"
        }
      });
      if (!ghRes.ok) {
        return fallbackProfile;
      }
      const data = await ghRes.json();
      return {
        login: typeof data.login === "string" ? data.login : GITHUB_CREATOR_USERNAME,
        name: typeof data.name === "string" && data.name.trim() ? data.name.trim() : "Umang Sattawan",
        avatarUrl:
          typeof data.avatar_url === "string" && data.avatar_url.startsWith("https://")
            ? data.avatar_url
            : `https://github.com/${GITHUB_CREATOR_USERNAME}.png`,
        bio: typeof data.bio === "string" && data.bio.trim() ? data.bio.trim() : null,
        htmlUrl:
          typeof data.html_url === "string" && data.html_url.startsWith("https://github.com/")
            ? data.html_url
            : `https://github.com/${GITHUB_CREATOR_USERNAME}`,
        publicRepos: typeof data.public_repos === "number" ? data.public_repos : null,
        followers: typeof data.followers === "number" ? data.followers : null,
        following: typeof data.following === "number" ? data.following : null,
        location: typeof data.location === "string" && data.location.trim() ? data.location.trim() : null,
        fallback: false
      };
    });

    // Cache full GitHub responses for 6h; cache fallback briefly (10m) so live data retries soon
    setInCache(cacheKey, profile, profile.fallback ? 10 * 60 * 1000 : GITHUB_CACHE_TTL_MS);
    return res.json({ ...profile, cached: false, cachedAt: new Date().toISOString() });
  } catch {
    return res.json({ ...fallbackProfile, cached: false, cachedAt: new Date().toISOString() });
  }
});

// Vite middleware setup
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`YouTube Data Extraction System running at http://0.0.0.0:${PORT}`);
  });
}

// Serve static Vite build on Vercel production too (single project: UI + API)
if (process.env.VERCEL) {
  app.get("*", (req, res) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ error: "API route not found" });
    }
    const asset = EMBEDDED_UI[req.path];
    if (asset) {
      res.setHeader("Content-Type", asset.mime);
      res.setHeader("Cache-Control", req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=0, must-revalidate");
      return res.send(Buffer.from(asset.content, "base64"));
    }
    const indexHtml = EMBEDDED_UI["/index.html"];
    if (indexHtml) {
      res.setHeader("Content-Type", indexHtml.mime);
      res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
      return res.send(Buffer.from(indexHtml.content, "base64"));
    }
    return res.status(404).send("UI build not embedded");
  });
}

export default app;

if (!process.env.VERCEL) {
  startServer();
}
