export interface ThumbnailInfo {
  key: 'default' | 'medium' | 'high' | 'standard' | 'maxres';
  url: string;
  width?: number;
  height?: number;
  label: string;
  resolution: string;
}

export interface VideoExtractionResult {
  videoId: string;
  originalUrl: string;
  embedUrl: string;
  shortUrl: string;
  etag: string;
  kind: string;
  snippet: {
    title: string;
    description: string;
    channelId: string;
    channelTitle: string;
    publishedAt: string;
    publishedDate: string;
    publishedTime: string;
    categoryId: string;
    categoryName: string;
    defaultLanguage?: string;
    defaultAudioLanguage?: string;
    tags: string[];
    tagsCount: number;
    localized?: {
      title?: string;
      description?: string;
    };
  };
  contentDetails: {
    durationRaw: string;
    durationFormatted: string;
    durationSeconds: number;
    durationMinutes: number;
    durationHMS: string;
    dimension: string;
    definition: string;
    caption: string;
    licensedContent: boolean;
    projection: string;
    contentRating?: Record<string, any>;
    regionRestriction?: {
      allowed?: string[];
      blocked?: string[];
    };
  };
  statistics: {
    viewCount: string;
    viewCountNum: number;
    likeCount: string;
    likeCountNum: number;
    commentCount: string;
    commentCountNum: number;
    favoriteCount?: string;
  };
  calculatedMetrics: {
    viewsPerDay: number;
    likesPer1kViews: number;
    commentsPer1kViews: number;
    likeToViewPercentage: number;
    commentToViewPercentage: number;
    engagementRate: number;
    daysSincePublished: number;
    disclaimer: string;
  };
  status: {
    uploadStatus: string;
    privacyStatus: string;
    license: string;
    embeddable: boolean;
    publicStatsViewable: boolean;
    madeForKids: boolean;
    selfDeclaredMadeForKids?: boolean;
    rejectionReason?: string;
    failureReason?: string;
  };
  player?: {
    embedHtml?: string;
    embedHeight?: number;
    embedWidth?: number;
  };
  topicDetails?: {
    topicIds?: string[];
    relevantTopicCategories?: string[];
    topicCategories?: string[];
  };
  recordingDetails?: {
    recordingDate?: string;
    locationDescription?: string;
    location?: {
      latitude?: number;
      longitude?: number;
      altitude?: number;
    };
  };
  liveStreamingDetails?: {
    actualStartTime?: string;
    actualEndTime?: string;
    scheduledStartTime?: string;
    scheduledEndTime?: string;
    concurrentViewers?: string;
    activeLiveChatId?: string;
    liveStatus: 'upcoming' | 'live' | 'completed' | 'none';
  };
  localizations?: Record<string, { title: string; description: string }>;
  thumbnails: ThumbnailInfo[];
  channel: {
    id: string;
    title: string;
    description: string;
    customUrl?: string;
    publishedAt: string;
    thumbnails?: {
      default?: { url: string; width?: number; height?: number };
      medium?: { url: string; width?: number; height?: number };
      high?: { url: string; width?: number; height?: number };
    };
    subscriberCount?: string;
    subscriberCountNum?: number;
    videoCount?: string;
    viewCount?: string;
    country?: string;
    brandingSettings?: any;
    tags?: string[];
  } | null;
  commentsData?: {
    disabled: boolean;
    disabledMessage?: string;
    totalCount: number;
    items: CommentItem[];
    nextPageToken?: string;
  };
  snapshots?: VideoSnapshot[];
  rawResponse: any;
  debugInfo: {
    httpStatus: number;
    responseTimeMs: number;
    requestedParts: string[];
    cached: boolean;
    endpointUsed: string;
    timestamp: string;
  };
}

export interface VideoSnapshot {
  id: string;
  videoId: string;
  timestamp: number; // ms timestamp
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

export interface CommentItem {
  id: string;
  authorDisplayName: string;
  authorProfileImageUrl?: string;
  authorChannelUrl?: string;
  authorChannelId?: string;
  textDisplay: string;
  textOriginal: string;
  likeCount: number;
  publishedAt: string;
  updatedAt?: string;
  totalReplyCount: number;
  viewerRating?: string;
  replies?: CommentReplyItem[];
}

export interface CommentReplyItem {
  id: string;
  authorDisplayName: string;
  authorProfileImageUrl?: string;
  authorChannelUrl?: string;
  authorChannelId?: string;
  textDisplay: string;
  likeCount: number;
  publishedAt: string;
}

export interface CommentAnalytics {
  totalFetched: number;
  averageLikes: number;
  topLiked: CommentItem[];
  topReplied: CommentItem[];
  commonKeywords: { word: string; count: number }[];
  sentimentBreakdown: {
    positive: number;
    neutral: number;
    negative: number;
  };
  languageEstimate: { lang: string; percentage: number }[];
}

export interface AIAnalysisResult {
  summary: string;
  mainTopic: string;
  subtopics: string[];
  keyTakeaways: string[];
  hookAndStructure: {
    hookAnalysis: string;
    contentFlow: string;
    targetAudience: string;
    tone: string;
  };
  detectedEntities: {
    names: string[];
    concepts: string[];
    technologiesOrTools: string[];
  };
  seoAudit: {
    overallScore: number;
    titleScore: number;
    titleFeedback: string;
    descriptionScore: number;
    descriptionFeedback: string;
    tagsScore: number;
    tagsFeedback: string;
    suggestedTitles?: string[];
    suggestedSearchKeywords: string[];
    actionableTips: string[];
  };
  commentSentimentSummary?: {
    overallTone: string;
    positivePct: number;
    neutralPct: number;
    negativePct: number;
    topThemes: string[];
    communityQuestions: string[];
  };
}

export interface SampleVideoItem {
  id: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  views: string;
  category: string;
  type: string;
}

export interface ChannelVideoItem {
  id: string;
  title: string;
  description: string;
  publishedAt: string;
  publishedDate: string;
  publishedTimeIST: string;
  publishedTimeLocal: string;
  uploadHourIST: number;
  uploadHourLocal: number;
  uploadDayIST: string;
  uploadDayLocal: string;
  thumbnailUrl: string;
  durationRaw: string;
  durationFormatted: string;
  durationSeconds: number;
  durationHMS: string;
  viewCount: string;
  viewCountNum: number;
  likeCount: string;
  likeCountNum: number;
  commentCount: string;
  commentCountNum: number;
  daysSincePrev: number | null;
  gapText: string;
  isHiatus: boolean;
  gapHours: number | null;
}

export interface ChannelUploadSchedule {
  averageUploadHourIST: number;
  peakUploadHourIST: number;
  peakUploadTimeISTFormatted: string;
  peakUploadDays: string[];
  timeSlotBreakdownIST: {
    morning: { count: number; percentage: number };
    afternoon: { count: number; percentage: number };
    evening: { count: number; percentage: number };
    night: { count: number; percentage: number };
  };
  hourlyDistributionIST: Array<{ hour: number; label: string; count: number }>;
  dayOfWeekDistribution: Array<{ day: string; count: number; percentage: number }>;
}

export interface ChannelGapAnalysis {
  averageGapDays: number;
  medianGapDays: number;
  minGapDays: number;
  maxGapDays: number;
  longestHiatus: {
    days: number;
    fromDate: string;
    toDate: string;
    beforeVideoTitle: string;
    afterVideoTitle: string;
  } | null;
  currentHiatus: {
    days: number;
    lastUploadDate: string;
    isExtendedBreak: boolean;
  };
  hiatusCount: number;
  consistencyScore: number;
  timelinePoints: Array<{
    videoId: string;
    title: string;
    date: string;
    isoDate: string;
    gapDays: number;
    durationSeconds: number;
    durationFormatted: string;
    views: number;
    isHiatus: boolean;
  }>;
}

export interface ChannelDurationAnalysis {
  averageDurationFormatted: string;
  averageDurationSeconds: number;
  shortestDuration: { title: string; formatted: string; videoId: string };
  longestDuration: { title: string; formatted: string; videoId: string };
  totalDurationHours: number;
  shortsCount: number;
  regularCount: number;
  longFormCount: number;
}

export interface FullChannelAnalysisResult {
  channel: {
    id: string;
    title: string;
    description: string;
    customUrl?: string;
    publishedAt: string;
    thumbnails?: {
      default?: { url: string; width?: number; height?: number };
      medium?: { url: string; width?: number; height?: number };
      high?: { url: string; width?: number; height?: number };
    };
    subscriberCount?: string;
    subscriberCountNum?: number;
    videoCount?: string;
    videoCountNum?: number;
    viewCount?: string;
    country?: string;
    brandingSettings?: any;
    bannerUrl?: string;
    tags?: string[];
    status?: {
      privacyStatus?: string;
      isLinked?: boolean;
      longUploadsStatus?: string;
      madeForKids?: boolean;
    };
    topicCategories?: string[];
  };
  totalVideosCount: number;
  totalVideosCountFormatted: string;
  loadedVideosCount: number;
  videos: ChannelVideoItem[];
  nextPageToken?: string;
  schedule: ChannelUploadSchedule;
  gapAnalysis: ChannelGapAnalysis;
  durationAnalysis: ChannelDurationAnalysis;
  debugInfo?: {
    cached?: boolean;
    responseTimeMs?: number;
    cachedAt?: string;
  };
}

export interface YouTubePlaylistSummary {
  id: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl?: string;
  itemCount: number;
  privacyStatus?: string;
  channelTitle?: string;
  channelId?: string;
}

export interface YouTubeChannelSectionItem {
  id: string;
  type: string;
  title: string;
  position: number;
  playlists: string[];
  channels: string[];
}

export interface YouTubeActivityItem {
  id: string;
  type: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl?: string;
  videoId?: string;
  playlistId?: string;
}

export interface YouTubeSubscriptionItem {
  id: string;
  channelId: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl?: string;
  totalItemCount?: number;
}

export interface YouTubeCaptionTrack {
  id: string;
  language: string;
  name: string;
  trackKind: string;
  isAutoSynced?: boolean;
  isCC?: boolean;
  isDraft?: boolean;
  status?: string;
  lastUpdated?: string;
}

export interface YouTubeSearchResultItem {
  kind: 'video' | 'channel' | 'playlist';
  id: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl?: string;
  liveBroadcastContent?: string;
}

export interface YouTubeEndpointManifestItem {
  id: string;
  resource: string;
  youtubeUrl: string;
  proxyRoute: string;
  method: 'GET' | 'POST';
  parts: string;
  cacheTtlMinutes: number;
  description: string;
}

