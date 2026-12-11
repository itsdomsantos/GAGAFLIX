/**
 * Weekly Instagram Insights Feedback Loop for GAGAFLIX (@gagaflixofficial).
 *
 * Fetches recent posts & Reels metrics from the Meta Graph API (views, reach,
 * saved, shares, likes, comments), ranks what actually drove organic growth,
 * optionally asks Gemini 2.5 Flash to distill winning hook patterns + next-week
 * content ideas, and stores the result in Supabase `site_settings`
 * (`key = "instagram_insights"`).
 *
 * `automation/social/copywriter.mjs` automatically reads that record so every
 * new Reel/post adapts to what resonated most with Little Monsters.
 */
import { adminClient, summary } from "../lib.mjs";
import { sendAdminPushFromWorker } from "./push.mjs";

const VERSION = process.env.IG_API_VERSION || "v23.0";
const INSIGHTS_KEY = "instagram_insights";
const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

function igCreds() {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  const user = process.env.INSTAGRAM_USER_ID?.trim();
  if (!token || !user) throw new Error("INSTAGRAM_ACCESS_TOKEN / INSTAGRAM_USER_ID are not set");
  const host = process.env.IG_API_HOST?.trim() || (token.startsWith("IG") ? "graph.instagram.com" : "graph.facebook.com");
  return { token, user, base: `https://${host}/${VERSION}` };
}

async function igGet(path, params = {}) {
  const { token, base } = igCreds();
  const qs = new URLSearchParams({ ...params, access_token: token });
  const res = await fetch(`${base}${path}?${qs}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    throw new Error(json.error?.message || `HTTP ${res.status}`);
  }
  return json;
}

async function fetchMediaMetrics(mediaId) {
  const metricSets = [
    "views,reach,saved,shares,total_interactions",
    "reach,saved,shares",
    "reach,saved",
  ];
  for (const metric of metricSets) {
    try {
      const json = await igGet(`/${mediaId}/insights`, { metric });
      const out = {};
      for (const entry of json.data ?? []) {
        const val = entry?.values?.[0]?.value ?? entry?.total_value?.value ?? 0;
        out[entry.name] = Number(val) || 0;
      }
      return out;
    } catch {
      // Try narrower metric set if this media type doesn't support a metric
    }
  }
  return {};
}

async function fetchGlobalGagaTrends() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const todayStr = new Date().toISOString().slice(0, 10);
  const prompt = `Today is ${todayStr}. Search the web for what is trending globally about Lady Gaga right now (last 7 days across YouTube, TikTok, Instagram Reels, pop news, fashion, live performances, and Little Monsters fan discussions).

Return ONLY raw JSON (no markdown fences) with this exact structure:
{
  "globalTrendsSummaryPt": "2-sentence concise European Portuguese (PT-PT) summary of what is trending globally about Lady Gaga this week.",
  "globalTrends": ["4-6 short, specific trending Lady Gaga topics, viral sounds, outfits, or fan debates right now in English"]
}`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.4 },
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      console.warn(`⚠ Global trends search returned ${res.status}: ${errTxt.slice(0, 180)}`);
      return null;
    }
    const json = await res.json();
    const raw = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n").trim();
    if (!raw) return null;
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const parsed = JSON.parse(match[0]);
    console.log(`✓ Fetched ${(parsed.globalTrends ?? []).length} global Lady Gaga trends via Google Search Grounding`);
    return {
      globalTrendsSummaryPt: String(parsed.globalTrendsSummaryPt || "").trim(),
      globalTrends: Array.isArray(parsed.globalTrends) ? parsed.globalTrends.map(String).slice(0, 6) : [],
    };
  } catch (err) {
    console.warn(`⚠ Global trends grounding fallback: ${err.message}`);
    return null;
  }
}

async function analyzeWithGemini(posts, globalTrends) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !posts.length) return null;

  const table = posts
    .slice(0, 15)
    .map(
      (p, i) =>
        `${i + 1}. [${p.mediaType}] ${p.timestamp?.slice(0, 10) || ""} | views:${p.views} reach:${p.reach} saves:${p.saved} shares:${p.shares} likes:${p.likes} comments:${p.comments} | "${String(p.caption || "").replace(/\s+/g, " ").slice(0, 140)}"`,
    )
    .join("\n");

  const trendsBlock = globalTrends?.globalTrends?.length
    ? `\nGLOBAL LADY GAGA TRENDS THIS WEEK (across web/YouTube/TikTok/IG):\n${globalTrends.globalTrends.map((t) => `- ${t}`).join("\n")}\n`
    : "";

  const prompt = `You are the Growth Analyst for GAGAFLIX (@gagaflixofficial & youtube.com/gagaflix).
Analyze the last ${Math.min(15, posts.length)} Instagram posts below AND cross-reference with what is trending globally about Lady Gaga this week. Primary KPI: organic reach, saves, and shares.

@gagaflixofficial DATA:
${table}
${trendsBlock}
Return STRICT JSON:
{
  "summary": "2-sentence English executive takeaway of what performed best and why (used to guide our AI copywriter).",
  "ownerSummaryPt": "2-sentence concise European Portuguese (PT-PT) summary for the owner dashboard.",
  "winningHooks": ["3-4 concrete patterns that drove saves/shares/reach"],
  "nextWeekIdeas": ["3-4 concrete Reel / Top 5 / Gagaflix Original ideas combining our winning formats with this week's global Lady Gaga trends"]
}`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.5, responseMimeType: "application/json" },
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!raw) return null;
    return JSON.parse(raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim());
  } catch (err) {
    console.warn(`⚠ Gemini insights analysis fallback: ${err.message}`);
    return null;
  }
}

async function main() {
  const { user } = igCreds();
  const db = adminClient();
  const mediaRes = await igGet(`/${user}/media`, {
    fields: "id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count",
    limit: "25",
  });

  const rawList = mediaRes.data ?? [];
  console.log(`Fetched ${rawList.length} recent Instagram posts from @gagaflixofficial`);

  const posts = [];
  for (const m of rawList) {
    const metrics = await fetchMediaMetrics(m.id);
    const views = metrics.views ?? 0;
    const reach = metrics.reach ?? 0;
    const saved = metrics.saved ?? 0;
    const shares = metrics.shares ?? 0;
    const likes = Number(m.like_count) || 0;
    const comments = Number(m.comments_count) || 0;
    const score = Math.round(views * 0.2 + reach * 0.5 + saved * 8 + shares * 10 + likes + comments * 4);
    posts.push({
      id: m.id,
      mediaType: m.media_product_type || m.media_type || "POST",
      timestamp: m.timestamp,
      permalink: m.permalink,
      caption: String(m.caption || "").replace(/\s+/g, " ").trim().slice(0, 180),
      views,
      reach,
      saved,
      shares,
      likes,
      comments,
      score,
    });
  }

  posts.sort((a, b) => b.score - a.score);
  const topPosts = posts.slice(0, 5);
  const totals = posts.reduce(
    (acc, p) => ({
      posts: acc.posts + 1,
      views: acc.views + p.views,
      reach: acc.reach + p.reach,
      saved: acc.saved + p.saved,
      shares: acc.shares + p.shares,
      likes: acc.likes + p.likes,
      comments: acc.comments + p.comments,
    }),
    { posts: 0, views: 0, reach: 0, saved: 0, shares: 0, likes: 0, comments: 0 },
  );

  const globalTrends = await fetchGlobalGagaTrends();
  const ai = await analyzeWithGemini(posts, globalTrends);
  const topType = topPosts[0]?.mediaType || "REELS";
  const report = {
    updatedAt: new Date().toISOString(),
    totals,
    topPosts,
    summary:
      ai?.summary ||
      `Analyzed ${totals.posts} recent posts (${totals.reach} reach, ${totals.saved} saves, ${totals.shares} shares). Top format: ${topType}.`,
    ownerSummaryPt:
      ai?.ownerSummaryPt ||
      `Analisados ${totals.posts} posts recentes (${totals.reach} alcance · ${totals.saved} saves · ${totals.shares} shares). Formato em destaque: ${topType}.`,
    winningHooks: Array.isArray(ai?.winningHooks) ? ai.winningHooks.slice(0, 5) : [],
    nextWeekIdeas: Array.isArray(ai?.nextWeekIdeas) ? ai.nextWeekIdeas.slice(0, 5) : [],
    globalTrendsSummaryPt: globalTrends?.globalTrendsSummaryPt || null,
    globalTrends: globalTrends?.globalTrends ?? [],
  };

  if (db) {
    const { error } = await db.from("site_settings").upsert({ key: INSIGHTS_KEY, value: report });
    if (error) throw new Error(`Failed to save instagram_insights: ${error.message}`);
    console.log("✓ Saved weekly Instagram Insights to Supabase site_settings");
    await sendAdminPushFromWorker(db, {
      title: "📊 Relatório semanal de IG Insights pronto",
      body: report.ownerSummaryPt.slice(0, 140),
      url: "/admin",
      tag: "gagaflix-insights",
    });
  }

  summary(
    [
      `## 📊 Weekly Instagram Insights (@gagaflixofficial)`,
      ``,
      report.ownerSummaryPt,
      ``,
      `- **Posts analisados:** ${totals.posts}`,
      `- **Alcance total:** ${totals.reach} · **Views:** ${totals.views} · **Saves:** ${totals.saved} · **Shares:** ${totals.shares}`,
      ``,
      `### Top 3 Posts`,
      ...topPosts.slice(0, 3).map((p, i) => `${i + 1}. **[${p.mediaType}]** ${p.caption.slice(0, 80)}… (reach ${p.reach}, saves ${p.saved}, shares ${p.shares})`),
    ].join("\n"),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
