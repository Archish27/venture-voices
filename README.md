# Venture Voices Analytics → Mixpanel

Minimal Node.js service that pulls social metrics from **Instagram, YouTube, LinkedIn, and Spotify** and pushes them as structured events to **Mixpanel** for visualization and alerting.

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   Node.js Server                    │
│                                                     │
│  ┌───────────┐ ┌─────────┐ ┌──────────┐ ┌───────┐  │
│  │ Instagram │ │ YouTube │ │ LinkedIn │ │Spotify│  │
│  │ Collector │ │Collector│ │Collector │ │Collctr│  │
│  └─────┬─────┘ └────┬────┘ └────┬─────┘ └───┬───┘  │
│        └────────────┴───────────┴────────────┘      │
│                          │                          │
│                   Mixpanel Client                   │
│              (1 event per platform +                │
│               1 cross-platform summary)             │
└──────────────────────────┬──────────────────────────┘
                           │
                    ┌──────▼──────┐
                    │  Mixpanel   │
                    │  Dashboard  │
                    └─────────────┘
```

**Runs:**
- **Daily cron** at 6:00 AM IST (00:30 UTC)
- **`POST /sync`** for manual trigger
- **`GET /metrics`** to inspect raw data

---

## Setup

### 1. Clone & install

```bash
git clone <repo>
cd venture-voices-analytics
npm install
cp .env.example .env
```

### 2. Fill in `.env`

| Variable | Where to get it |
|----------|----------------|
| `MIXPANEL_TOKEN` | [mixpanel.com](https://mixpanel.com) → Project Settings → Project Token |
| `INSTAGRAM_ACCESS_TOKEN` | [developers.facebook.com](https://developers.facebook.com) → Graph API Explorer → generate long-lived token |
| `INSTAGRAM_ACCOUNT_ID` | Graph API: `GET /me/accounts` then `GET /{page-id}?fields=instagram_business_account` |
| `YOUTUBE_API_KEY` | [console.cloud.google.com](https://console.cloud.google.com) → Enable YouTube Data API v3 |
| `YOUTUBE_CHANNEL_ID` | YouTube Studio → Customization → Basic info → Channel ID |
| `YOUTUBE_REFRESH_TOKEN` | OAuth2 flow (see below) — needed for analytics data |
| `LINKEDIN_ACCESS_TOKEN` | [linkedin.com/developers](https://www.linkedin.com/developers) → Create app → OAuth 2.0 |
| `LINKEDIN_ORGANIZATION_ID` | LinkedIn URL: `linkedin.com/company/XXXXX` → the XXXXX is the org ID |
| `SPOTIFY_CLIENT_ID/SECRET` | [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) |

### 3. YouTube OAuth2 (for analytics data)

```bash
# One-time setup to get YOUTUBE_REFRESH_TOKEN
# 1. Go to Google Cloud Console → APIs → Credentials → Create OAuth 2.0 Client
# 2. Scopes needed: https://www.googleapis.com/auth/yt-analytics.readonly
# 3. Use OAuth Playground (https://developers.google.com/oauthplayground) to get refresh token
# 4. Set YOUTUBE_REFRESH_TOKEN in .env
```

### 4. Run

```bash
# Development (auto-restarts)
npm run dev

# Production
npm start

# One-off manual sync
npm run sync
```

---

## Mixpanel Events

| Event | Triggered when |
|-------|---------------|
| `Instagram Daily Sync` | Instagram data collected |
| `YouTube Daily Sync` | YouTube data collected |
| `LinkedIn Daily Sync` | LinkedIn data collected |
| `Spotify Daily Sync` | Spotify data collected |
| `All Platforms Daily Sync` | Every sync — cross-platform totals |

### Key properties on `All Platforms Daily Sync`

| Property | Description |
|----------|-------------|
| `ig_followers` | Instagram followers |
| `yt_subscribers` | YouTube subscribers |
| `li_followers` | LinkedIn org followers |
| `sp_episodes` | Total podcast episodes |
| `total_audience` | IG + YT + LI combined |
| `platforms_synced` | Which platforms succeeded |

---

## API Endpoints

```
GET  /health   → { status: "ok", timestamp }
GET  /metrics  → raw JSON from all collectors
POST /sync     → trigger manual sync + Mixpanel push
```

---

## Mixpanel Dashboard Setup

After events start flowing, create these in Mixpanel:

1. **Insights** → Line chart → `yt_subscribers` + `ig_followers` + `li_followers` over time
2. **Insights** → Bar chart → `ig_impressions_28d` vs `org_impressions` vs `recent_views`
3. **Alerts** → `ig_followers` increases by > 500 in a week → Slack notification
4. **Flows** → Track `All Platforms Daily Sync` → filter by `platforms_count < 4` to detect collection failures

---

## Platform API Limitations

| Platform | Public data | Private analytics |
|----------|------------|------------------|
| Instagram | Post metadata | Requires Business account + Meta App review |
| YouTube | Channel stats, video list | Watch time/revenue needs OAuth2 |
| LinkedIn | — | All analytics need OAuth2 + org admin |
| Spotify | Show + episode metadata | Listener counts need Podcasters API (invite-only) |

---

## Future Extensions

- [ ] Website (Google Analytics Data API v1)
- [ ] Twitter/X API v2
- [ ] Beehiiv newsletter API
- [ ] Slack alerts on performance spikes
- [ ] Weekly PDF report generation
