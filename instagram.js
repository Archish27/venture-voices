import axios from "axios";

const BASE = "https://graph.facebook.com/v19.0";
const TOKEN = process.env.INSTAGRAM_ACCESS_TOKEN;
const ACCOUNT_ID = process.env.INSTAGRAM_ACCOUNT_ID;

/**
 * Instagram Business Account metrics via Meta Graph API.
 *
 * Required permissions:
 *   instagram_basic, instagram_manage_insights, pages_read_engagement
 *
 * Docs: https://developers.facebook.com/docs/instagram-api/reference/ig-media/insights
 */
export async function collectInstagram() {
  if (!TOKEN || !ACCOUNT_ID) {
    throw new Error("Missing INSTAGRAM_ACCESS_TOKEN or INSTAGRAM_ACCOUNT_ID");
  }

  const [account, insights, recentMedia] = await Promise.all([
    // Account-level: followers count
    axios.get(`${BASE}/${ACCOUNT_ID}`, {
      params: {
        fields: "followers_count,media_count,username",
        access_token: TOKEN,
      },
    }),

    // Account-level insights (last 30 days)
    axios.get(`${BASE}/${ACCOUNT_ID}/insights`, {
      params: {
        metric: "impressions,reach,profile_views,website_clicks",
        period: "days_28",
        access_token: TOKEN,
      },
    }),

    // Recent media for engagement metrics
    axios.get(`${BASE}/${ACCOUNT_ID}/media`, {
      params: {
        fields:
          "id,media_type,timestamp,like_count,comments_count,insights.metric(impressions,reach,saved,video_views,shares)",
        limit: 20,
        access_token: TOKEN,
      },
    }),
  ]);

  const acct = account.data;

  // Flatten insights array into a keyed object
  const insightMap = {};
  for (const item of insights.data.data ?? []) {
    insightMap[item.name] = item.values?.at(-1)?.value ?? 0;
  }

  // Aggregate engagement across recent posts
  const posts = recentMedia.data.data ?? [];
  const engagement = posts.reduce(
    (acc, post) => {
      const ins = insightMap_from_media(post);
      acc.likes += ins.likes;
      acc.comments += ins.comments;
      acc.saves += ins.saves;
      acc.impressions += ins.impressions;
      acc.reach += ins.reach;
      acc.videoViews += ins.videoViews;
      return acc;
    },
    { likes: 0, comments: 0, saves: 0, impressions: 0, reach: 0, videoViews: 0 }
  );

  // Top 5 posts by impressions
  const topPosts = posts
    .map((p) => ({
      id: p.id,
      type: p.media_type,
      timestamp: p.timestamp,
      likes: p.like_count ?? 0,
      comments: p.comments_count ?? 0,
      impressions: metric_val(p, "impressions"),
      reach: metric_val(p, "reach"),
      saves: metric_val(p, "saved"),
      videoViews: metric_val(p, "video_views"),
    }))
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 5);

  return {
    username: acct.username,
    followers: acct.followers_count,
    mediaCount: acct.media_count,
    last28Days: {
      impressions: insightMap.impressions ?? 0,
      reach: insightMap.reach ?? 0,
      profileViews: insightMap.profile_views ?? 0,
      websiteClicks: insightMap.website_clicks ?? 0,
    },
    recentPostsAggregate: engagement,
    topPosts,
  };
}

function metric_val(post, name) {
  return (
    post.insights?.data?.find((i) => i.name === name)?.values?.[0]?.value ?? 0
  );
}

function insightMap_from_media(post) {
  return {
    likes: post.like_count ?? 0,
    comments: post.comments_count ?? 0,
    saves: metric_val(post, "saved"),
    impressions: metric_val(post, "impressions"),
    reach: metric_val(post, "reach"),
    videoViews: metric_val(post, "video_views"),
  };
}
