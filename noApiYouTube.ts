// Zero-API YouTube InnerTube extractor returning YouTube Data API v3-compatible shapes.

const WEB_CLIENT = {
  clientName: "WEB",
  clientVersion: "2.20250101.00.00",
  hl: "en",
  gl: "IN"
};

const ANDROID_CLIENT = {
  clientName: "ANDROID",
  clientVersion: "20.10.38",
  androidSdkVersion: 30,
  hl: "en",
  gl: "IN"
};

const INNERTUBE_HEADERS = {
  "Content-Type": "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
};

export async function ytInnertubePost(
  endpoint: string,
  body: Record<string, any>,
  client: Record<string, any> = WEB_CLIENT
) {
  const res = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: "POST",
    headers: INNERTUBE_HEADERS,
    body: JSON.stringify({ context: { client }, ...body })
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
  const parsedDirect = Date.parse(text.replace(/^(Premiered|Streamed live on|Published on)\s+/i, "").trim());
  if (!Number.isNaN(parsedDirect)) return new Date(parsedDirect).toISOString();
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
  const vr = node?.videoRenderer || node?.gridVideoRenderer || node?.playlistVideoRenderer;
  if (vr?.videoId) {
    return {
      videoId: vr.videoId,
      title: vr.title?.runs?.map((r: any) => r.text).join("") || vr.title?.simpleText || "Untitled",
      viewsText: vr.viewCountText?.simpleText || vr.shortViewCountText?.simpleText || "",
      publishedTimeText: vr.publishedTimeText?.simpleText || vr.videoInfo?.runs?.map((r: any) => r.text).join("") || "",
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
  // Multi-client bulletproof fetch: ANDROID -> WEB -> NEXT -> oEmbed
  const [androidPlayer, webPlayer, next] = await Promise.all([
    ytInnertubePost("player", { videoId }, ANDROID_CLIENT).catch(() => null),
    ytInnertubePost("player", { videoId }, WEB_CLIENT).catch(() => null),
    includeNext ? ytInnertubePost("next", { videoId }, WEB_CLIENT).catch(() => null) : Promise.resolve(null)
  ]);

  const details =
    (androidPlayer?.videoDetails?.videoId ? androidPlayer.videoDetails : null) ||
    (webPlayer?.videoDetails?.videoId ? webPlayer.videoDetails : null) ||
    null;

  const micro =
    webPlayer?.microformat?.playerMicroformatRenderer ||
    androidPlayer?.microformat?.playerMicroformatRenderer ||
    {};

  // Parse Next metadata as rich fallback (works even when player blocks datacenter IP!)
  const nextContents: any[] = next?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
  const primaryInfo = nextContents.find((c) => c?.videoPrimaryInfoRenderer)?.videoPrimaryInfoRenderer;
  const secondaryInfo = nextContents.find((c) => c?.videoSecondaryInfoRenderer)?.videoSecondaryInfoRenderer;
  const nextTitle = primaryInfo?.title?.runs?.map((r: any) => r.text).join("") || "";
  const nextDateText = primaryInfo?.dateText?.simpleText || "";
  const nextViewsText =
    primaryInfo?.viewCount?.videoViewCountRenderer?.viewCount?.simpleText ||
    primaryInfo?.viewCount?.videoViewCountRenderer?.shortViewCount?.simpleText ||
    "";
  const nextOwner = secondaryInfo?.owner?.videoOwnerRenderer?.title?.runs?.[0]?.text || "";
  const nextChannelId = secondaryInfo?.owner?.videoOwnerRenderer?.navigationEndpoint?.browseEndpoint?.browseId || "";
  const nextDescription = secondaryInfo?.attributedDescription?.content || "";

  let oembed: any = null;
  if (!details && !nextTitle) {
    oembed = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&format=json`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }

  const finalTitle = details?.title || micro.title?.simpleText || nextTitle || oembed?.title;
  if (!finalTitle) return null;

  const lengthSeconds = Number(details?.lengthSeconds || micro.lengthSeconds || 0);
  const viewCount = String(
    details?.viewCount ||
      micro.viewCount ||
      (nextViewsText ? parseCompactCount(nextViewsText) : 0) ||
      "0"
  );
  const publishedAt =
    micro.publishDate ||
    micro.uploadDate ||
    (nextDateText ? parseRelativeDateToIso(nextDateText) : new Date().toISOString());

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

    const ownerAvatar = secondaryInfo?.owner?.videoOwnerRenderer?.thumbnail?.thumbnails;
    if (Array.isArray(ownerAvatar) && ownerAvatar.length) {
      channelAvatar = ownerAvatar[ownerAvatar.length - 1].url || "";
    }
  }

  const captionTracks =
    androidPlayer?.captions?.playerCaptionsTracklistRenderer?.captionTracks ||
    webPlayer?.captions?.playerCaptionsTracklistRenderer?.captionTracks ||
    [];

  const channelId = details?.channelId || micro.externalChannelId || nextChannelId || "";
  const channelTitle = details?.author || micro.ownerChannelName || nextOwner || oembed?.author_name || "Unknown Channel";
  const description = details?.shortDescription || micro.description?.simpleText || nextDescription || "";

  return {
    kind: "youtube#video",
    etag: `innertube-${videoId}`,
    id: videoId,
    snippet: {
      publishedAt,
      channelId,
      title: finalTitle,
      description,
      thumbnails: buildThumbnailsObj(videoId, details?.thumbnail?.thumbnails),
      channelTitle,
      tags: Array.isArray(details?.keywords) ? details.keywords : [],
      categoryId: "24",
      categoryName: micro.category || "Entertainment",
      liveBroadcastContent: details?.isLive ? "live" : details?.isUpcoming ? "upcoming" : "none",
      defaultLanguage: micro.availableCountries ? "en" : undefined,
      localized: {
        title: finalTitle,
        description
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
}

export async function fetchNoApiComments(videoId: string, continuationToken?: string, maxResults = 25) {
  let token = continuationToken;
  if (!token) {
    const next = await ytInnertubePost("next", { videoId }, WEB_CLIENT).catch(() => null);
    const contents: any[] = next?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
    const cmtSec = contents.find((c) => c?.itemSectionRenderer?.sectionIdentifier === "comment-item-section");
    token = cmtSec?.itemSectionRenderer?.contents?.[0]?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
    if (!token) {
      return { disabled: false, items: [], nextPageToken: undefined };
    }
  }

  const cm = await ytInnertubePost("next", { continuation: token }, WEB_CLIENT).catch(() => null);
  const mutations: any[] = cm?.frameworkUpdates?.entityBatchUpdate?.mutations || [];

  // Extract toolbar like/reply counts keyed by toolbarStateKey or commentId
  const toolbarMap = new Map<string, { likeCount: number; replyCount: number }>();
  for (const m of mutations) {
    const tb = m?.payload?.engagementToolbarStateEntityPayload;
    if (tb?.key) {
      toolbarMap.set(tb.key, { likeCount: 0, replyCount: 0 });
    }
  }

  const items: any[] = [];
  for (const m of mutations) {
    const p = m?.payload?.commentEntityPayload;
    if (!p?.properties?.commentId) continue;
    const likeCountRaw = p?.toolbar?.likeCountNotliked || p?.toolbar?.likeCountLiked || "0";
    const replyCountRaw = p?.toolbar?.replyCount || "0";
    items.push({
      id: p.properties.commentId,
      videoId,
      authorDisplayName: p?.author?.displayName || "Anonymous",
      authorProfileImageUrl: p?.author?.avatarThumbnailUrl || "",
      authorChannelUrl: p?.author?.channelId ? `https://www.youtube.com/channel/${p.author.channelId}` : "",
      authorChannelId: p?.author?.channelId || "",
      textDisplay: p?.properties?.content?.content || "",
      textOriginal: p?.properties?.content?.content || "",
      likeCount: parseCompactCount(likeCountRaw),
      publishedAt: p?.properties?.publishedTime || "",
      totalReplyCount: parseCompactCount(replyCountRaw),
      replies: []
    });
    if (items.length >= maxResults) break;
  }

  // Find next pagination token if present
  let nextPageToken: string | undefined;
  const endpoints: any[] = cm?.onResponseReceivedEndpoints || [];
  for (const ep of endpoints) {
    const cItems: any[] =
      ep?.reloadContinuationItemsCommand?.continuationItems ||
      ep?.appendContinuationItemsAction?.continuationItems ||
      [];
    for (const ci of cItems) {
      const nextTok = ci?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
      if (nextTok) {
        nextPageToken = nextTok;
        break;
      }
    }
  }

  return { disabled: false, items, nextPageToken };
}

export async function resolveNoApiChannelItem(input: string) {
  const clean = input.trim();
  let channelId = "";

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

  const enrichLimit = Math.min(parsed.length, 12);
  const enriched = await Promise.all(
    parsed.slice(0, enrichLimit).map((v) => fetchNoApiVideoItem(v.videoId, false).catch(() => null))
  );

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

export async function fetchNoApiChannelPlaylists(channelId: string, maxResults = 25) {
  const pl = await ytInnertubePost("browse", { browseId: channelId, params: "EglwbGF5bGlzdHPyBgQKAkIA" });
  const tabs: any[] = pl?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
  const plTab = tabs.find((t) => t?.tabRenderer?.selected);
  const rawItems: any[] =
    plTab?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents?.[0]?.gridRenderer?.items || [];

  const items: any[] = [];
  for (const node of rawItems) {
    const lm = node?.lockupViewModel;
    if (lm?.contentId) {
      const thumbSources = lm?.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.image?.sources || [];
      const badgeText =
        lm?.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.overlays?.[0]?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel?.text ||
        "0";
      items.push({
        id: lm.contentId,
        title: lm?.metadata?.lockupMetadataViewModel?.title?.content || "Untitled Playlist",
        description: "",
        publishedAt: "",
        thumbnailUrl: thumbSources[thumbSources.length - 1]?.url || "",
        itemCount: parseCompactCount(badgeText),
        privacyStatus: "public",
        channelTitle: "",
        channelId
      });
    } else if (node?.gridPlaylistRenderer?.playlistId) {
      const g = node.gridPlaylistRenderer;
      const thumbs = g.thumbnail?.thumbnails || [];
      items.push({
        id: g.playlistId,
        title: g.title?.runs?.map((r: any) => r.text).join("") || "Untitled Playlist",
        description: "",
        publishedAt: "",
        thumbnailUrl: thumbs[thumbs.length - 1]?.url || "",
        itemCount: parseCompactCount(g.videoCountText?.runs?.[0]?.text || g.videoCountShortText?.simpleText),
        privacyStatus: "public",
        channelTitle: "",
        channelId
      });
    }
    if (items.length >= maxResults) break;
  }

  return { items, totalResults: items.length };
}

export async function fetchNoApiPlaylistItems(playlistId: string, maxResults = 25) {
  const browseId = playlistId.startsWith("VL") ? playlistId : `VL${playlistId}`;
  const data = await ytInnertubePost("browse", { browseId });
  const rawList: any[] =
    data?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents?.[0]?.playlistVideoListRenderer?.contents || [];

  const items: any[] = [];
  rawList.forEach((node, idx) => {
    const item = extractLockupOrVideoItem(node);
    if (!item || items.length >= maxResults) return;
    items.push({
      id: `${playlistId}-${idx}`,
      videoId: item.videoId,
      title: item.title,
      description: "",
      position: idx,
      publishedAt: parseRelativeDateToIso(item.publishedTimeText),
      channelTitle: node?.playlistVideoRenderer?.shortBylineText?.runs?.[0]?.text || "",
      thumbnailUrl: item.thumbs[item.thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`,
      privacyStatus: "public"
    });
  });

  return { items, totalResults: items.length };
}

export async function fetchNoApiChannelSections(channelId: string) {
  const data = await ytInnertubePost("browse", { browseId: channelId });
  const contents: any[] =
    data?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
  const items: any[] = [];
  contents.forEach((sec, idx) => {
    const entry = sec?.itemSectionRenderer?.contents?.[0];
    const shelf = entry?.shelfRenderer;
    if (shelf) {
      const title = shelf.title?.runs?.map((r: any) => r.text).join("") || shelf.title?.simpleText || `Section ${idx + 1}`;
      items.push({
        id: `${channelId}-sec-${idx}`,
        type: "singleplaylist",
        style: "horizontalRow",
        title,
        position: idx,
        channelIds: [],
        playlists: []
      });
    }
  });
  return { items, totalResults: items.length };
}

export async function fetchNoApiChannelActivities(channelId: string, maxResults = 20) {
  const { videoDetailsList } = await fetchNoApiChannelVideos(channelId);
  const items = videoDetailsList.slice(0, maxResults).map((v: any) => ({
    id: `act-${v.id}`,
    type: "upload",
    title: v.snippet?.title || "Untitled",
    description: v.snippet?.description || "",
    publishedAt: v.snippet?.publishedAt || "",
    videoId: v.id,
    thumbnailUrl: v.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`
  }));
  return { items, totalResults: items.length };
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

// Built-in algorithmic Creator Analysis (matches exact Gemini response schema when GEMINI_API_KEY is not set)
export function buildLocalCreatorAnalysis(videoData: any, comments: any[] = []) {
  const title: string = videoData?.snippet?.title || "Untitled Video";
  const description: string = videoData?.snippet?.description || "";
  const tags: string[] = Array.isArray(videoData?.snippet?.tags) ? videoData.snippet.tags : [];
  const category: string = videoData?.snippet?.categoryName || "Entertainment";
  const channelTitle: string = videoData?.snippet?.channelTitle || "Creator";
  const views = Number(videoData?.statistics?.viewCountNum || parseCompactCount(videoData?.statistics?.viewCount) || 0);
  const likes = Number(videoData?.statistics?.likeCountNum || parseCompactCount(videoData?.statistics?.likeCount) || 0);
  const cmtCount = Number(videoData?.statistics?.commentCountNum || parseCompactCount(videoData?.statistics?.commentCount) || 0);
  const engagement = views > 0 ? +(((likes + cmtCount) / views) * 100).toFixed(2) : 0;
  const durationSec = Number(videoData?.contentDetails?.durationSeconds || 0);
  const hasChapters = /\b\d{1,2}:\d{2}\b/.test(description);
  const hasLinks = /https?:\/\//i.test(description);
  const hasHashtags = /#\w+/.test(description);

  // Title SEO score (0-100)
  let titleScore = 50;
  if (title.length >= 35 && title.length <= 70) titleScore += 22;
  else if (title.length >= 20 && title.length <= 90) titleScore += 12;
  if (/[!?|:\-]/.test(title)) titleScore += 10;
  if (/\d/.test(title)) titleScore += 8;
  if (/[A-Z]{3,}/.test(title)) titleScore += 5;
  titleScore = Math.min(98, titleScore);

  // Description score (0-100)
  let descriptionScore = 30;
  if (description.length >= 500) descriptionScore += 30;
  else if (description.length >= 150) descriptionScore += 18;
  if (hasChapters) descriptionScore += 15;
  if (hasLinks) descriptionScore += 12;
  if (hasHashtags) descriptionScore += 10;
  descriptionScore = Math.min(98, descriptionScore);

  // Tags score (0-100)
  let tagsScore = tags.length >= 15 ? 90 : tags.length >= 8 ? 72 : tags.length >= 3 ? 52 : 30;
  const overallScore = Math.round(titleScore * 0.4 + descriptionScore * 0.35 + tagsScore * 0.25);

  // Comment sentiment heuristic
  const cmtTexts = comments.map((c: any) => String(c?.textOriginal || c?.textDisplay || c || "").toLowerCase());
  const posWords = ["love", "best", "fire", "goat", "amazing", "great", "op", "legend", "bro", "haha", "😂", "🔥", "❤"];
  const negWords = ["bad", "worst", "boring", "fake", "hate", "clickbait", "trash", "dislike"];
  let pos = 0, neg = 0, neu = 0;
  const questions: string[] = [];
  for (const t of cmtTexts) {
    if (t.includes("?") && questions.length < 4) questions.push(t.slice(0, 120));
    const isPos = posWords.some((w) => t.includes(w));
    const isNeg = negWords.some((w) => t.includes(w));
    if (isPos && !isNeg) pos++;
    else if (isNeg && !isPos) neg++;
    else neu++;
  }
  const totalSample = Math.max(1, pos + neg + neu);
  const positivePct = cmtTexts.length ? Math.round((pos / totalSample) * 100) : 65;
  const negativePct = cmtTexts.length ? Math.round((neg / totalSample) * 100) : 8;
  const neutralPct = Math.max(0, 100 - positivePct - negativePct);

  const tips: string[] = [];
  if (title.length > 70) tips.push("Shorten the title under 70 characters so key words don't truncate on mobile.");
  if (title.length < 30) tips.push("Add a stronger curiosity gap or specific keyword to raise browse CTR.");
  if (!hasChapters) tips.push("Add timestamp chapters (e.g., 0:00 Intro) to improve Google search snippets and watch-time navigation.");
  if (!hasHashtags) tips.push("Include 3 relevant hashtags at the bottom of the description for topic indexing.");
  if (tags.length < 10) tips.push(`Add ${Math.max(5, 12 - tags.length)} more long-tail search tags related to "${category}".`);
  if (tips.length < 3) tips.push("Pin a top comment with a question to double early comment velocity in the first 24 hours.");

  const baseKeyword = title.split(/[|\-–—:]/)[0].trim().slice(0, 42);
  const isShort = durationSec > 0 && durationSec <= 65;

  return {
    summary: `"${title}" by ${channelTitle} has ${views.toLocaleString()} views with a ${engagement}% engagement rate (${likes.toLocaleString()} likes, ${cmtCount.toLocaleString()} comments). Overall creator SEO score is ${overallScore}/100 based on title hook structure, description depth, and ${tags.length} tags.`,
    mainTopic: `${category} — ${baseKeyword}`,
    subtopics: tags.slice(0, 5).length ? tags.slice(0, 5) : [category, channelTitle, isShort ? "Short-form" : "Long-form"],
    keyTakeaways: [
      `Engagement rate is ${engagement}% (${engagement >= 4 ? "strong above-average" : engagement >= 2 ? "healthy benchmark" : "room to boost with stronger CTAs"}).`,
      `Format: ${isShort ? "Short-form video (<=65s)" : durationSec >= 600 ? "Deep long-form (>=10 min — mid-roll ad eligible)" : "Standard mid-length video"}.`,
      `Description SEO: ${description.length} chars · Chapters: ${hasChapters ? "Yes" : "Missing"} · Links: ${hasLinks ? "Yes" : "Missing"} · Hashtags: ${hasHashtags ? "Yes" : "Missing"}.`,
      `Tag coverage: ${tags.length} metadata tags detected.`
    ],
    hookAndStructure: {
      hookAnalysis:
        titleScore >= 75
          ? "Strong visual/emotional hook with clear framing and good character length for mobile CTR."
          : "Title could benefit from tighter phrasing, contrast words, or a specific payoff promise.",
      contentFlow: hasChapters
        ? "Structured with timestamp chapters for improved retention and viewer navigation."
        : "No chapters detected in description — adding 3–6 milestones helps retention and search discovery.",
      targetAudience: `${category} viewers and followers of ${channelTitle}.`,
      tone: /[!?🔥😂🥵😱]/u.test(title) ? "High-energy & expressive" : "Informative & direct"
    },
    detectedEntities: {
      names: [channelTitle],
      concepts: [category, ...tags.slice(0, 4)],
      technologiesOrTools: []
    },
    seoAudit: {
      overallScore,
      titleScore,
      titleFeedback:
        title.length >= 35 && title.length <= 70
          ? `Optimal length (${title.length} chars) for desktop & mobile feed visibility.`
          : `Title length is ${title.length} chars (sweet spot is 35–70 chars).`,
      descriptionScore,
      descriptionFeedback: `${description.length} chars. ${hasChapters ? "Chapters included. " : "Add timestamps/chapters. "}${hasHashtags ? "Hashtags present." : "Add 3 targeted hashtags."}`,
      tagsScore,
      tagsFeedback: `${tags.length} tags found (${tags.length >= 10 ? "solid keyword coverage" : "add more long-tail variations"}).`,
      suggestedTitles: [
        `${baseKeyword} — What Nobody Tells You`,
        `I Tested ${baseKeyword} (Honest Results)`,
        `${baseKeyword} Explained in ${isShort ? "60 Seconds" : "One Video"}`
      ],
      suggestedSearchKeywords: tags.length >= 3 ? tags.slice(0, 6) : [baseKeyword, `${category} 2026`, channelTitle],
      actionableTips: tips
    },
    commentSentimentSummary: {
      overallTone: positivePct >= 50 ? "Predominantly Positive" : negativePct >= 30 ? "Mixed / Critical" : "Neutral & Conversational",
      positivePct,
      neutralPct,
      negativePct,
      topThemes: [category, "Creator reactions", "Viewer feedback"],
      communityQuestions: questions
    },
    analysisSource: "builtin-creator-engine"
  };
}
