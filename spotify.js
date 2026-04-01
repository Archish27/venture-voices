import axios from "axios";

const BASE = "https://api.spotify.com/v1";
const SHOW_ID = process.env.SPOTIFY_SHOW_ID ?? "6gteglQhqm1aDary0OpO6K";
const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;

let _cachedToken = null;
let _tokenExpiry = 0;

/**
 * Get Spotify Client Credentials access token (public data only).
 * Note: Podcast listener analytics require Spotify for Podcasters API
 * which is invite-only. This collector fetches public show metadata.
 * For private analytics, use https://podcasters.spotify.com/
 */
async function getToken() {
  if (_cachedToken && Date.now() < _tokenExpiry) return _cachedToken;

  if (!CLIENT_ID || !CLIENT_SECRET) {
    throw new Error("Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET");
  }

  const credentials = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
  const { data } = await axios.post(
    "https://accounts.spotify.com/api/token",
    "grant_type=client_credentials",
    {
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
    }
  );

  _cachedToken = data.access_token;
  _tokenExpiry = Date.now() + data.expires_in * 1000 - 60000; // 1 min buffer
  return _cachedToken;
}

/**
 * Spotify public podcast metrics.
 *
 * Public API returns: show metadata, episode list, episode details
 * Private analytics (plays, listeners): Spotify for Podcasters API (invite-only)
 *
 * Docs: https://developer.spotify.com/documentation/web-api/reference/get-a-show
 */
export async function collectSpotify() {
  const token = await getToken();
  const authHeaders = { Authorization: `Bearer ${token}` };

  const [showRes, episodesRes] = await Promise.all([
    // Show metadata
    axios.get(`${BASE}/shows/${SHOW_ID}`, {
      params: { market: "IN" },
      headers: authHeaders,
    }),

    // Recent episodes (last 20)
    axios.get(`${BASE}/shows/${SHOW_ID}/episodes`, {
      params: { limit: 20, market: "IN" },
      headers: authHeaders,
    }),
  ]);

  const show = showRes.data;
  const episodes = episodesRes.data.items ?? [];

  // Compute episode duration stats
  const durations = episodes.map((e) => e.duration_ms);
  const avgDurationMs =
    durations.length > 0
      ? durations.reduce((a, b) => a + b, 0) / durations.length
      : 0;

  const recentEpisodes = episodes.slice(0, 10).map((ep) => ({
    id: ep.id,
    name: ep.name,
    releaseDate: ep.release_date,
    durationMin: Math.round(ep.duration_ms / 60000),
    explicit: ep.explicit,
    description: ep.description?.slice(0, 120) + "...",
  }));

  return {
    show: {
      name: show.name,
      publisher: show.publisher,
      totalEpisodes: show.total_episodes,
      languages: show.languages,
      explicit: show.explicit,
    },
    episodes: {
      fetched: episodes.length,
      avgDurationMin: Math.round(avgDurationMs / 60000),
      recent: recentEpisodes,
    },
    note: "Listener counts & plays require Spotify for Podcasters API (invite-only). Visit https://podcasters.spotify.com/analytics for private stats.",
  };
}
