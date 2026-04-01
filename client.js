import Mixpanel from "mixpanel";
import { logger } from "../utils/logger.js";

const TOKEN = process.env.MIXPANEL_TOKEN;

let _client = null;

function getClient() {
  if (!TOKEN) throw new Error("Missing MIXPANEL_TOKEN");
  if (!_client) _client = Mixpanel.init(TOKEN, { protocol: "https" });
  return _client;
}

/**
 * Maps collected platform metrics → Mixpanel events.
 *
 * Event naming convention:  "[Platform] Daily Sync"
 * Each event carries all relevant properties for that platform.
 * A summary "All Platforms Daily Sync" cross-platform event is also sent.
 */
export async function pushToMixpanel(metrics) {
  const mp = getClient();
  const timestamp = metrics.collectedAt ?? new Date().toISOString();
  const events = [];

  // ── Instagram ──────────────────────────────────────────────────────────────
  if (metrics.instagram) {
    const ig = metrics.instagram;
    events.push(
      buildEvent("Instagram Daily Sync", timestamp, {
        platform: "instagram",
        username: ig.username,
        followers: ig.followers,
        media_count: ig.mediaCount,
        impressions_28d: ig.last28Days.impressions,
        reach_28d: ig.last28Days.reach,
        profile_views_28d: ig.last28Days.profileViews,
        website_clicks_28d: ig.last28Days.websiteClicks,
        recent_likes: ig.recentPostsAggregate.likes,
        recent_comments: ig.recentPostsAggregate.comments,
        recent_saves: ig.recentPostsAggregate.saves,
        recent_impressions: ig.recentPostsAggregate.impressions,
        recent_reach: ig.recentPostsAggregate.reach,
        recent_video_views: ig.recentPostsAggregate.videoViews,
        top_post_id: ig.topPosts?.[0]?.id,
        top_post_impressions: ig.topPosts?.[0]?.impressions,
      })
    );
  }

  // ── YouTube ────────────────────────────────────────────────────────────────
  if (metrics.youtube) {
    const yt = metrics.youtube;
    const props = {
      platform: "youtube",
      channel_title: yt.channel.title,
      subscribers: yt.channel.subscribers,
      total_channel_views: yt.channel.totalViews,
      video_count: yt.channel.videoCount,
      recent_videos_total: yt.recentVideos.total,
      recent_shorts: yt.recentVideos.shorts,
      recent_long_form: yt.recentVideos.longForm,
      recent_views: yt.recentVideos.aggregateViews,
      recent_likes: yt.recentVideos.aggregateLikes,
      recent_comments: yt.recentVideos.aggregateComments,
      top_video_id: yt.topVideos?.[0]?.id,
      top_video_views: yt.topVideos?.[0]?.views,
    };

    // Append analytics if OAuth2 was configured
    if (yt.analytics?.last30Days) {
      const a = yt.analytics.last30Days;
      Object.assign(props, {
        views_30d: a.views,
        watch_minutes_30d: a.watchMinutes,
        likes_30d: a.likes,
        comments_30d: a.comments,
        shares_30d: a.shares,
        subscribers_gained_30d: a.subscribersGained,
        subscribers_lost_30d: a.subscribersLost,
        net_subscribers_30d: a.subscribersGained - a.subscribersLost,
      });
    }

    events.push(buildEvent("YouTube Daily Sync", timestamp, props));
  }

  // ── LinkedIn ───────────────────────────────────────────────────────────────
  if (metrics.linkedin) {
    const li = metrics.linkedin;
    const props = {
      platform: "linkedin",
      org_total_followers: li.organization?.followers?.totalFollowers ?? 0,
      org_paid_followers: li.organization?.followers?.paidFollowers ?? 0,
      org_posts_analyzed: li.organization?.recentPosts?.postsAnalyzed ?? 0,
      org_impressions: li.organization?.recentPosts?.impressions ?? 0,
      org_clicks: li.organization?.recentPosts?.clicks ?? 0,
      org_likes: li.organization?.recentPosts?.likes ?? 0,
      org_comments: li.organization?.recentPosts?.comments ?? 0,
      org_shares: li.organization?.recentPosts?.shares ?? 0,
      org_engagement_rate: li.organization?.recentPosts?.engagementRate ?? "0%",
      personal_name: li.personalProfile?.name,
      personal_connections: li.personalProfile?.connections ?? 0,
    };
    events.push(buildEvent("LinkedIn Daily Sync", timestamp, props));
  }

  // ── Spotify ────────────────────────────────────────────────────────────────
  if (metrics.spotify) {
    const sp = metrics.spotify;
    events.push(
      buildEvent("Spotify Daily Sync", timestamp, {
        platform: "spotify",
        show_name: sp.show.name,
        total_episodes: sp.show.totalEpisodes,
        episodes_fetched: sp.episodes.fetched,
        avg_episode_duration_min: sp.episodes.avgDurationMin,
        latest_episode: sp.episodes.recent?.[0]?.name,
        latest_episode_date: sp.episodes.recent?.[0]?.releaseDate,
      })
    );
  }

  // ── Cross-platform summary event ───────────────────────────────────────────
  events.push(
    buildEvent("All Platforms Daily Sync", timestamp, {
      platforms_synced: metrics.platforms?.join(","),
      platforms_count: metrics.platforms?.length ?? 0,
      ig_followers: metrics.instagram?.followers ?? 0,
      yt_subscribers: metrics.youtube?.channel?.subscribers ?? 0,
      li_followers: metrics.linkedin?.organization?.followers?.totalFollowers ?? 0,
      sp_episodes: metrics.spotify?.show?.totalEpisodes ?? 0,
      total_audience:
        (metrics.instagram?.followers ?? 0) +
        (metrics.youtube?.channel?.subscribers ?? 0) +
        (metrics.linkedin?.organization?.followers?.totalFollowers ?? 0),
    })
  );

  // Push all events to Mixpanel
  await Promise.all(
    events.map(
      (evt) =>
        new Promise((resolve, reject) => {
          mp.track(evt.event, evt.properties, (err) => {
            if (err) {
              logger.error(`Mixpanel track failed for "${evt.event}":`, err);
              reject(err);
            } else {
              logger.info(`→ Mixpanel: "${evt.event}"`);
              resolve();
            }
          });
        })
    )
  );

  logger.info(`Pushed ${events.length} events to Mixpanel`);
  return events.length;
}

function buildEvent(event, timestamp, properties) {
  return {
    event,
    properties: {
      ...properties,
      distinct_id: "venture_voices",
      time: new Date(timestamp).getTime() / 1000, // Unix seconds for Mixpanel
      $insert_id: `${event.replace(/\s/g, "_").toLowerCase()}_${timestamp}`,
    },
  };
}
