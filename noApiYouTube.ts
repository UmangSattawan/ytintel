// Zero-API YouTube InnerTube extractor returning YouTube Data API v3-compatible shapes.

const INNERTUBE_CLIENT = {
  clientName: "WEB",
  clientVersion: "2.20250101.00.00",
  hl: "en",
  gl: "IN"
};

const INNERTUBE_HEADERS = {
  "Content-Type": "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
};

export async function ytInnertubePost(endpoint: string, body: Record<string, any>) {
  const res = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: "POST",
    headers: INNERTUBE_HEADERS,
    body: JSON.stringify({ context: { client: INNERTUBE_CLIENT }, ...body })
  });
  if (!res.ok) {
    throw new Error(`InnerTube ${endpoint} HTTP ${res.status}`);
  }
  return res.json();
}

export function parseCompactCount(raw?: string | number): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? Math.round(raw) : 0;
  if (!raw || typeof raw !== "string") return 0;
  const cleaned = raw.replace(/,/g, "").trim();
  const match = cleaned.match(/([\d.]+)\s*([KMB])?/i);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  const suffix = (match[2] || "").toUpperCase();
  const mult = suffix === "B" ? 1e9 : suffix === "M" ? 1e6 : suffix === "K" ? 1e3 : 1;
  return Math.round(num * mult);
}

export function secondsToIsoDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `PT${h ? `${h}H` : ""}${m ? `${m}M` : ""}${rem || (!h && !m) ? `${rem}S` : ""}`;
}

export function parseClockDurationToSeconds(text?: string): number {
  if (!text) return 0;
  const parts = text.trim().split(":").map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

export function parseRelativeDateToIso(text?: string): string {
  if (!text) return new Date().toISOString();
  const clean = text.toLowerCase();
  const match = clean.match(/(\d+)\s*(second|minute|hour|day|week|month|year)/);
  if (!match) return new Date().toISOString();
  const val = parseInt(match[1], 10);
  const unit = match[2];
  const msMap: Record<string, number> = {
    second: 1000,
    minute: 60 * 1000,
    hour: 3600 * 1000,
    day: 24 * 3600 * 1000,
    week: 7 * 24 * 3600 * 1000,
    month: 30 * 24 * 3600 * 1000,
    year: 365 * 24 * 3600 * 1000
  };
  return new Date(Date.now() - val * (msMap[unit] || 0)).toISOString();
}

function buildThumbnailsObj(videoId: string, thumbs?: any[]) {
  const pick = (fallback: string, idx: number) => thumbs?.[idx]?.url || fallback;
  return {
    default: { url: pick(`https://i.ytimg.com/vi/${videoId}/default.jpg`, 0), width: 120, height: 90 },
    medium: { url: pick(`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, 1), width: 320, height: 180 },
    high: { url: pick(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, thumbs ? thumbs.length - 1 : 0), width: 480, height: 360 },
    standard: { url: `https://i.ytimg.com/vi/${videoId}/sddefault.jpg`, width: 640, height: 480 },
    maxres: { url: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`, width: 1280, height: 720 }
  };
}

function extractLockupOrVideoItem(node: any): {
  videoId: string;
  title: string;
  viewsText: string;
  publishedTimeText: string;
  durationText: string;
  thumbs: any[];
} | null {
  const vr = node?.videoRenderer || node?.gridVideoRenderer;
  if (vr?.videoId) {
    return {
      videoId: vr.videoId,
      title: vr.title?.runs?.map((r: any) => r.text).join("") || vr.title?.simpleText || "Untitled",
      viewsText: vr.viewCountText?.simpleText || vr.shortViewCountText?.simpleText || "",
      publishedTimeText: vr.publishedTimeText?.simpleText || "",
      durationText: vr.lengthText?.simpleText || "",
      thumbs: vr.thumbnail?.thumbnails || []
    };
  }
  const lm = node?.lockupViewModel;
  if (lm?.contentId) {
    const metaParts: any[] =
      lm?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts || [];
    const viewsText = metaParts.find((p) => /view/i.test(p?.text?.content || ""))?.text?.content || "";
    const publishedTimeText = metaParts.find((p) => /ago|streamed|premiered/i.test(p?.text?.content || ""))?.text?.content || "";
    const badge =
      lm?.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text ||
      "";
    const thumbs = lm?.contentImage?.thumbnailViewModel?.image?.sources || [];
    return {
      videoId: lm.contentId,
      title: lm?.metadata?.lockupMetadataViewModel?.title?.content || "Untitled",
      viewsText,
      publishedTimeText,
      durationText: badge,
      thumbs
    };
  }
  return null;
}

export async function fetchNoApiVideoItem(videoId: string, includeNext = false) {
  const [player, next] = await Promise.all([
    ytInnertubePost("player", { videoId }),
    includeNext ? ytInnertubePost("next", { videoId }).catch(() => null) : Promise.resolve(null)
  ]);

  const details = player?.videoDetails;
  if (!details?.videoId) return null;

  const micro = player?.microformat?.playerMicroformatRenderer || {};
  const lengthSeconds = Number(details.lengthSeconds || micro.lengthSeconds || 0);
  const viewCount = String(details.viewCount || micro.viewCount || "0");
  const publishedAt = micro.publishDate || micro.uploadDate || new Date().toISOString();

  let likeCount = "0";
  let commentCount = "0";
  let channelAvatar = "";
  let channelSubText = "";

  if (next) {
    const nextStr = JSON.stringify(next);
    const likeMatch =
      nextStr.match(/"likeCount":\s*"?(\d+)"?/) ||
      nextStr.match(/like this video along with ([\d,]+) other/i);
    if (likeMatch?.[1]) likeCount = likeMatch[1].replace(/,/g, "");

    const cmtMatch =
      nextStr.match(/"contextualInfo":\{"runs":\[\{"text":"([\d.,KMB]+)"\}\]/i) ||
      nextStr.match(/"commentCount":\{"simpleText":"([\d.,KMB]+)"\}/i);
    if (cmtMatch?.[1]) commentCount = String(parseCompactCount(cmtMatch[1]));

    const subMatch = nextStr.match(/"subscriberCountText":\{"accessibility":\{"accessibilityData":\{"label":"([^"]+)"\}\},"simpleText":"([^"]+)"\}/);
    if (subMatch?.[2]) channelSubText = subMatch[2];

    const ownerAvatar =
      next?.contents?.twoColumnWatchNextResults?.results?.results?.contents?.find(
        (c: any) => c?.videoSecondaryInfoRenderer
      )?.videoSecondaryInfoRenderer?.owner?.videoOwnerRenderer?.thumbnail?.thumbnails;
    if (Array.isArray(ownerAvatar) && ownerAvatar.length) {
      channelAvatar = ownerAvatar[ownerAvatar.length - 1].url || "";
    }
  }

  const captionTracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];

  const item = {
    kind: "youtube#video",
    etag: `innertube-${videoId}`,
    id: videoId,
    snippet: {
      publishedAt,
      channelId: details.channelId || micro.externalChannelId || "",
      title: details.title || micro.title?.simpleText || "Untitled",
      description: details.shortDescription || micro.description?.simpleText || "",
      thumbnails: buildThumbnailsObj(videoId, details.thumbnail?.thumbnails),
      channelTitle: details.author || micro.ownerChannelName || "Unknown Channel",
      tags: Array.isArray(details.keywords) ? details.keywords : [],
      categoryId: "24",
      categoryName: micro.category || "Entertainment",
      liveBroadcastContent: details.isLive ? "live" : details.isUpcoming ? "upcoming" : "none",
      defaultLanguage: micro.availableCountries ? "en" : undefined,
      localized: {
        title: details.title || "",
        description: details.shortDescription || ""
      }
    },
    contentDetails: {
      duration: secondsToIsoDuration(lengthSeconds),
      dimension: "2d",
      definition: "hd",
      caption: captionTracks.length > 0 ? "true" : "false",
      licensedContent: false,
      projection: "rectangular"
    },
    status: {
      uploadStatus: "processed",
      privacyStatus: micro.isUnlisted ? "unlisted" : "public",
      license: "youtube",
      embeddable: true,
      publicStatsViewable: true,
      madeForKids: Boolean(micro.isFamilySafe === false)
    },
    statistics: {
      viewCount,
      likeCount,
      commentCount,
      favoriteCount: "0"
    },
    player: {
      embedHtml: `<iframe width="640" height="360" src="https://www.youtube.com/embed/${videoId}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`,
      embedWidth: micro.embed?.width || 640,
      embedHeight: micro.embed?.height || 360
    },
    topicDetails: { topicIds: [], relevantTopicCategories: [], topicCategories: [] },
    recordingDetails: {},
    liveStreamingDetails: {},
    localizations: {},
    _extra: {
      channelAvatar,
      channelSubText,
      captionTracks,
      categoryName: micro.category || "Entertainment"
    }
  };

  return item;
}

export async function resolveNoApiChannelItem(input: string) {
  const clean = input.trim();
  let channelId = "";

  // Extract direct UC channel ID if present
  const ucMatch = clean.match(/UC[a-zA-Z0-9_-]{22}/);
  if (ucMatch) {
    channelId = ucMatch[0];
  } else {
    const handleMatch = clean.match(/@[A-Za-z0-9._-]+/);
    const query = handleMatch ? handleMatch[0] : clean;
    const search = await ytInnertubePost("search", { query, params: "EgIQAg==" });
    const sections = search?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    for (const sec of sections) {
      for (const entry of sec?.itemSectionRenderer?.contents || []) {
        if (entry?.channelRenderer?.channelId) {
          channelId = entry.channelRenderer.channelId;
          break;
        }
      }
      if (channelId) break;
    }
  }

  if (!channelId) return null;

  const browse = await ytInnertubePost("browse", { browseId: channelId });
  const meta = browse?.metadata?.channelMetadataRenderer || {};
  const micro = browse?.microformat?.microformatDataRenderer || {};
  const hdrRows: any[] =
    browse?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];

  let handleText = "";
  let subText = "";
  let vidCountText = "";

  for (const row of hdrRows) {
    for (const part of row?.metadataParts || []) {
      const txt = part?.text?.content || "";
      if (txt.startsWith("@") && !handleText) handleText = txt;
      else if (/subscriber/i.test(txt) && !subText) subText = txt;
      else if (/video/i.test(txt) && !vidCountText) vidCountText = txt;
    }
  }

  const avatarThumbs = meta.avatar?.thumbnails || [];
  const avatarUrl = avatarThumbs[avatarThumbs.length - 1]?.url || "";
  const bannerSources =
    browse?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel?.banner?.imageBannerViewModel?.image?.sources || [];
  const bannerUrl = bannerSources[bannerSources.length - 1]?.url || "";

  const uploadsPlaylistId = "UU" + channelId.slice(2);

  return {
    kind: "youtube#channel",
    etag: `innertube-${channelId}`,
    id: channelId,
    snippet: {
      title: meta.title || micro.title || clean,
      description: meta.description || micro.description || "",
      customUrl: handleText || (meta.vanityChannelUrl ? meta.vanityChannelUrl.split("/").pop() : ""),
      publishedAt: new Date().toISOString(),
      thumbnails: {
        default: { url: avatarThumbs[0]?.url || avatarUrl, width: 88, height: 88 },
        medium: { url: avatarUrl, width: 240, height: 240 },
        high: { url: avatarUrl, width: 800, height: 800 }
      },
      country: undefined
    },
    contentDetails: {
      relatedPlaylists: {
        uploads: uploadsPlaylistId
      }
    },
    statistics: {
      viewCount: "0",
      subscriberCount: String(parseCompactCount(subText)),
      hiddenSubscriberCount: false,
      videoCount: String(parseCompactCount(vidCountText))
    },
    brandingSettings: {
      channel: {
        title: meta.title || "",
        description: meta.description || "",
        keywords: meta.keywords || ""
      },
      image: bannerUrl ? { bannerExternalUrl: bannerUrl } : undefined
    },
    status: {
      privacyStatus: "public",
      isLinked: true
    },
    topicDetails: {
      topicCategories: []
    },
    localizations: {}
  };
}

export async function fetchNoApiChannelVideos(channelId: string, continuationToken?: string) {
  const body: Record<string, any> = continuationToken
    ? { continuation: continuationToken }
    : { browseId: channelId, params: "EgZ2aWRlb3PyBgQKAjoA" };

  const browse = await ytInnertubePost("browse", body);

  let gridItems: any[] = [];
  if (continuationToken) {
    const actions = browse?.onResponseReceivedActions || [];
    for (const a of actions) {
      const items = a?.appendContinuationItemsAction?.continuationItems;
      if (Array.isArray(items)) gridItems.push(...items);
    }
  } else {
    const tabs = browse?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
    const vidTab =
      tabs.find((t: any) => t?.tabRenderer?.selected && t?.tabRenderer?.content?.richGridRenderer) ||
      tabs.find((t: any) => /videos/i.test(t?.tabRenderer?.title || ""));
    gridItems = vidTab?.tabRenderer?.content?.richGridRenderer?.contents || [];
  }

  let nextPageToken: string | undefined;
  const parsed: Array<NonNullable<ReturnType<typeof extractLockupOrVideoItem>>> = [];

  for (const node of gridItems) {
    const cont = node?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
    if (cont) {
      nextPageToken = cont;
      continue;
    }
    const content = node?.richItemRenderer?.content || node;
    const item = extractLockupOrVideoItem(content);
    if (item) parsed.push(item);
  }

  // Enrich the top 15 videos in parallel with exact publishDate, viewCount, lengthSeconds, description & tags
  const enrichLimit = Math.min(parsed.length, 15);
  const enrichPromises = parsed.slice(0, enrichLimit).map((v) =>
    fetchNoApiVideoItem(v.videoId, false).catch(() => null)
  );
  const enriched = await Promise.all(enrichPromises);

  const videoDetailsList = parsed.map((v, idx) => {
    const full = idx < enrichLimit ? enriched[idx] : null;
    if (full) return full;
    return {
      kind: "youtube#video",
      id: v.videoId,
      snippet: {
        publishedAt: parseRelativeDateToIso(v.publishedTimeText),
        channelId,
        title: v.title,
        description: "",
        thumbnails: buildThumbnailsObj(v.videoId, v.thumbs),
        channelTitle: "",
        tags: [],
        categoryId: "24"
      },
      contentDetails: {
        duration: secondsToIsoDuration(parseClockDurationToSeconds(v.durationText))
      },
      statistics: {
        viewCount: String(parseCompactCount(v.viewsText)),
        likeCount: "0",
        commentCount: "0"
      }
    };
  });

  return { videoDetailsList, nextPageToken };
}

export async function searchNoApiYouTube(
  query: string,
  typeFilter: string = "video,channel,playlist",
  order: string = "relevance",
  maxResults = 15
) {
  const allowed = new Set(typeFilter.split(",").map((s) => s.trim()));
  let params: string | undefined;
  if (allowed.size === 1) {
    if (allowed.has("video")) params = order === "date" ? "CAI%3D" : order === "viewCount" ? "CAMSAhAB" : "EgIQAQ%3D%3D";
    else if (allowed.has("channel")) params = "EgIQAg%3D%3D";
    else if (allowed.has("playlist")) params = "EgIQAw%3D%3D";
  }

  const body: Record<string, any> = { query };
  if (params) body.params = decodeURIComponent(params);
  const data = await ytInnertubePost("search", body);
  const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const items: any[] = [];

  for (const sec of sections) {
    for (const entry of sec?.itemSectionRenderer?.contents || []) {
      if (entry?.videoRenderer?.videoId && allowed.has("video")) {
        const v = entry.videoRenderer;
        const thumbs = v.thumbnail?.thumbnails || [];
        items.push({
          kind: "video",
          id: v.videoId,
          title: v.title?.runs?.map((r: any) => r.text).join("") || "Untitled",
          description: v.detailedMetadataSnippets?.[0]?.snippetText?.runs?.map((r: any) => r.text).join("") || "",
          channelId: v.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || "",
          channelTitle: v.ownerText?.runs?.[0]?.text || "",
          publishedAt: parseRelativeDateToIso(v.publishedTimeText?.simpleText),
          thumbnailUrl: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
          viewCountText: v.viewCountText?.simpleText || v.shortViewCountText?.simpleText || ""
        });
      } else if (entry?.channelRenderer?.channelId && allowed.has("channel")) {
        const c = entry.channelRenderer;
        const thumbs = c.thumbnail?.thumbnails || [];
        items.push({
          kind: "channel",
          id: c.channelId,
          title: c.title?.simpleText || "Unknown Channel",
          description: c.descriptionSnippet?.runs?.map((r: any) => r.text).join("") || "",
          channelId: c.channelId,
          channelTitle: c.title?.simpleText || "",
          publishedAt: "",
          thumbnailUrl: thumbs[thumbs.length - 1]?.url || ""
        });
      } else if (entry?.playlistRenderer?.playlistId && allowed.has("playlist")) {
        const p = entry.playlistRenderer;
        const thumbs = p.thumbnails?.[0]?.thumbnails || [];
        items.push({
          kind: "playlist",
          id: p.playlistId,
          title: p.title?.simpleText || "Untitled Playlist",
          description: "",
          channelId: p.longBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || "",
          channelTitle: p.longBylineText?.runs?.[0]?.text || "",
          publishedAt: "",
          thumbnailUrl: thumbs[thumbs.length - 1]?.url || ""
        });
      }
      if (items.length >= maxResults) break;
    }
    if (items.length >= maxResults) break;
  }

  return { items, nextPageToken: undefined, totalResults: items.length };
}

export async function fetchNoApiTrending(regionCode = "IN", maxResults = 12) {
  const res = await searchNoApiYouTube(
    regionCode === "IN" ? "trending India" : `trending ${regionCode}`,
    "video",
    "viewCount",
    maxResults
  );
  return res.items.map((v) => ({
    id: v.id,
    title: v.title,
    channelTitle: v.channelTitle,
    channelId: v.channelId,
    thumbnailUrl: v.thumbnailUrl,
    views: (v.viewCountText || "N/A").replace(/\s*views?/i, ""),
    category: "Trending",
    type: "Popular"
  }));
}
