import axios from "axios";

const BASE = "https://api.linkedin.com/v2";
const TOKEN = process.env.LINKEDIN_ACCESS_TOKEN;
const ORG_ID = process.env.LINKEDIN_ORGANIZATION_ID; // urn:li:organization:XXXXXXXX
const PERSON_URN = process.env.LINKEDIN_PERSON_URN;   // urn:li:person:XXXXXXXX

const headers = () => ({
  Authorization: `Bearer ${TOKEN}`,
  "X-Restli-Protocol-Version": "2.0.0",
  "LinkedIn-Version": "202401",
});

/**
 * LinkedIn Organization + personal profile analytics.
 *
 * Required OAuth scopes:
 *   r_organization_social, r_organization_followers,
 *   r_1st_connections_size (for personal),
 *   rw_organization_admin
 *
 * Docs: https://learn.microsoft.com/en-us/linkedin/marketing/
 */
export async function collectLinkedIn() {
  if (!TOKEN) throw new Error("Missing LINKEDIN_ACCESS_TOKEN");

  const results = await Promise.allSettled([
    fetchOrgFollowers(),
    fetchOrgPostStats(),
    fetchPersonProfile(),
  ]);

  const [orgFollowers, orgPosts, personProfile] = results.map((r) =>
    r.status === "fulfilled" ? r.value : null
  );

  return {
    organization: {
      followers: orgFollowers,
      recentPosts: orgPosts,
    },
    personalProfile: personProfile,
  };
}

async function fetchOrgFollowers() {
  if (!ORG_ID) return null;

  const encoded = encodeURIComponent(ORG_ID);
  const res = await axios.get(
    `${BASE}/organizationalEntityFollowerStatistics?q=organizationalEntity&organizationalEntity=${encoded}`,
    { headers: headers() }
  );

  const stats = res.data.elements?.[0];
  return {
    totalFollowers: stats?.followerCountsByAssociationType?.find(
      (f) => f.associationType === "MEMBER"
    )?.followerCounts?.organicFollowerCount ?? 0,
    paidFollowers:
      stats?.followerCountsByAssociationType?.find(
        (f) => f.associationType === "MEMBER"
      )?.followerCounts?.paidFollowerCount ?? 0,
  };
}

async function fetchOrgPostStats() {
  if (!ORG_ID) return null;
  const encoded = encodeURIComponent(ORG_ID);

  // Fetch recent organization posts
  const postsRes = await axios.get(
    `${BASE}/ugcPosts?q=authors&authors=List(${encoded})&count=20`,
    { headers: headers() }
  );

  const postIds = postsRes.data.elements?.map((p) => p.id) ?? [];
  if (postIds.length === 0) return { posts: 0, totalImpressions: 0, totalEngagements: 0 };

  // Fetch analytics for each post
  const statsPromises = postIds.slice(0, 10).map((id) =>
    axios
      .get(
        `${BASE}/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encoded}&shares=List(${encodeURIComponent(id)})`,
        { headers: headers() }
      )
      .then((r) => r.data.elements?.[0]?.totalShareStatistics)
      .catch(() => null)
  );

  const statsArr = (await Promise.all(statsPromises)).filter(Boolean);

  const aggregate = statsArr.reduce(
    (acc, s) => {
      acc.impressions += s.impressionCount ?? 0;
      acc.clicks += s.clickCount ?? 0;
      acc.likes += s.likeCount ?? 0;
      acc.comments += s.commentCount ?? 0;
      acc.shares += s.shareCount ?? 0;
      return acc;
    },
    { impressions: 0, clicks: 0, likes: 0, comments: 0, shares: 0 }
  );

  const engagementRate =
    aggregate.impressions > 0
      ? (((aggregate.likes + aggregate.comments + aggregate.shares + aggregate.clicks) /
          aggregate.impressions) *
          100).toFixed(2)
      : "0.00";

  return {
    postsAnalyzed: statsArr.length,
    ...aggregate,
    engagementRate: `${engagementRate}%`,
  };
}

async function fetchPersonProfile() {
  if (!PERSON_URN) return null;

  // Personal profile basic info
  const profileRes = await axios.get(`${BASE}/me`, {
    headers: headers(),
    params: { fields: "id,localizedFirstName,localizedLastName" },
  });

  // Profile views (requires r_analytics scope)
  const viewsRes = await axios
    .get(`${BASE}/networkSizes/${encodeURIComponent(PERSON_URN)}?edgeType=CreatedByMember`, {
      headers: headers(),
    })
    .catch(() => null);

  return {
    name: `${profileRes.data.localizedFirstName} ${profileRes.data.localizedLastName}`,
    connections: viewsRes?.data?.firstDegreeSize ?? null,
  };
}
