import axios from "axios";

const DATA_BASE = "https://www.googleapis.com/youtube/v3";
const ANALYTICS_BASE = "https://youtubeanalytics.googleapis.com/v2";
const API_KEY = process.env.YOUTUBE_API_KEY;
const CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID;

// OAuth2 tokens required for YouTube Analytics API
const CLIENT_ID = process.env.YOUTUBE_CLIENT_ID;
const CLIENT_SECRET = process.env.YOUTUBE_CLIENT_SECRET;
const REFRESH_TOKEN = process.env.YOUTUBE_REFRESH_TOKEN;

/**
 * Refresh OAuth2 access token using refresh token.
 */
async function getAccessToken() {
  if (!CLIENT_ID || !CLIENT_SECRET || !REFRESH_TOKEN) {
    return null; // fall back to public data only
  }
  const { data } = await axios.post("https://oauth2.googleapis.com/token", {
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    refresh_token: REFRESH_TOKEN,
    grant_type: "refresh_token",
  });
  return data.access_token;
}

/**
 * YouTube channel + video analytics.
 *
 * Public data (API key only):  channel stats, video list, video details
 * Private data (OAuth2):        views, watch time, impressions, revenue
 *
 * Docs: https://developers.google.com/youtube/v3
 *       https://developers.google.com/youtube/analytics
 */
export async function collectYouTube() {
  if (!API_KEY || !CHANNEL_ID) {
    throw new Error("Missing YOUTUBE_API_KEY or YOUTUBE_CHANNEL_ID");
  }

  const accessToken = await getAccessToken();

  // 1. Channel statistics (public)
  const channelRes = await axios.get(`${DATA_BASE}/channels`, {
    params: {
      part: "statistics,snippet",
      id: CHANNEL_ID,
      key: API_KEY,
    },
  });
  const ch = channelRes.data.items?.[0];
  if (!ch) throw new Error("YouTube channel not found");

  const channelStats = {
    title: ch.snippet.title,
    subscribers: parseInt(ch.statistics.subscriberCount ?? 0),
    totalViews: parseInt(ch.statistics.viewCount ?? 0),
    videoCount: parseInt(ch.statistics.videoCount ?? 0),
  };

  // 2. Recent videos (public) — last 20
  const searchRes = await axios.get(`${DATA_BASE}/search`, {
    params: {
      part: "id,snippet",
      channelId: CHANNEL_ID,
      maxResults: 20,
      order: "date",
      type: "video",
      key: API_KEY,
    },
  });

  const videoIds = searchRes.data.items.map((v) => v.id.videoId).join(",");

  // 3. Video details — likes, comments, views (public)
  const videoRes = await axios.get(`${DATA_BASE}/videos`, {
    params: {
      part: "statistics,snippet,contentDetails",
      id: videoIds,
      key: API_KEY,
    },
  });

  const videos = videoRes.data.items.map((v) => ({
    id: v.id,
    title: v.snippet.title,
    publishedAt: v.snippet.publishedAt,
    duration: v.contentDetails.duration,
    isShort: isYouTubeShort(v.contentDetails.duration),
    views: parseInt(v.statistics.viewCount ?? 0),
    likes: parseInt(v.statistics.likeCount ?? 0),
    comments: parseInt(v.statistics.commentCount ?? 0),
  }));

  // 4. Analytics (requires OAuth2)
  let analytics = null;
  if (accessToken) {
    const today = new Date().toISOString().split("T")[0];
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000)
      .toISOString()
      .split("T")[0];

    const analyticsRes = await axios.get(`${ANALYTICS_BASE}/reports`, {
      params: {
        ids: `channel==${CHANNEL_ID}`,
        startDate: thirtyDaysAgo,
        endDate: today,
        metrics: "views,estimatedMinutesWatched,averageViewDuration,likes,comments,shares,subscribersGained,subscribersLost",
        dimensions: "day",
      },
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    const rows = analyticsRes.data.rows ?? [];
    const totals = rows.reduce(
      (acc, row) => {
        acc.views += row[1] ?? 0;
        acc.watchMinutes += row[2] ?? 0;
        acc.likes += row[4] ?? 0;
        acc.comments += row[5] ?? 0;
        acc.shares += row[6] ?? 0;
        acc.subscribersGained += row[7] ?? 0;
        acc.subscribersLost += row[8] ?? 0;
        return acc;
      },
      { views: 0, watchMinutes: 0, likes: 0, comments: 0, shares: 0, subscribersGained: 0, subscribersLost: 0 }
    );

    analytics = { last30Days: totals };
  }

  // Separate Shorts vs Long-form
  const shorts = videos.filter((v) => v.isShort);
  const longForm = videos.filter((v) => !v.isShort);

  const topVideos = [...videos].sort((a, b) => b.views - a.views).slice(0, 5);

  return {
    channel: channelStats,
    analytics,
    recentVideos: {
      total: videos.length,
      shorts: shorts.length,
      longForm: longForm.length,
      aggregateViews: videos.reduce((s, v) => s + v.views, 0),
      aggregateLikes: videos.reduce((s, v) => s + v.likes, 0),
      aggregateComments: videos.reduce((s, v) => s + v.comments, 0),
    },
    topVideos,
  };
}

/**
 * ISO 8601 durations under PT60S are classified as Shorts.
 * YouTube also uses aspect ratio but we can't detect that via API.
 */
function isYouTubeShort(isoDuration) {
  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  const hours = parseInt(match?.[1] ?? 0);
  const minutes = parseInt(match?.[2] ?? 0);
  const seconds = parseInt(match?.[3] ?? 0);
  const totalSeconds = hours * 3600 + minutes * 60 + seconds;
  return totalSeconds <= 60;
}
