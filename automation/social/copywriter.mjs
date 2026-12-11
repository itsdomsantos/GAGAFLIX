/**
 * GAGAFLIX Marketing Agent — Gemini 2.5 Flash Copywriter & Hook Brain.
 *
 * Uses Google's Generative Language REST API (zero extra npm dependencies) to turn raw
 * Lady Gaga news, archive performances, and Top 5 themes into high-retention:
 *   - 2-second scroll-stopping Reel headlines
 *   - Natural ElevenLabs v3 voiceover scripts with [excited]/[curious]/[warmly] tags
 *   - Save/share-optimized Instagram captions (always keeping "link in bio" + "Fan-made, non-profit.")
 *   - Ready-to-paste YouTube Shorts Title + Description + Tags
 *
 * Reads the latest weekly Instagram Insights summary from Supabase `site_settings`
 * (`key = "instagram_insights"`) so every week's hooks adapt to what actually performed best.
 *
 * Gracefully returns null when GEMINI_API_KEY is unset or unavailable so the autopilot
 * never breaks.
 */

const DEFAULT_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
const INSIGHTS_KEY = "instagram_insights";

export async function loadInsights(db) {
  if (!db) return null;
  try {
    const { data, error } = await db.from("site_settings").select("value").eq("key", INSIGHTS_KEY).maybeSingle();
    if (error || !data?.value) return null;
    return data.value;
  } catch {
    return null;
  }
}

function formatInsightsContext(insights) {
  if (!insights || typeof insights !== "object") return "";
  const lines = [];
  if (insights.summary) lines.push(`Weekly takeaway: ${insights.summary}`);
  if (Array.isArray(insights.topPosts) && insights.topPosts.length) {
    lines.push(
      "Top performing recent posts on @gagaflixofficial:\n" +
        insights.topPosts
          .slice(0, 4)
          .map(
            (p, i) =>
              `  ${i + 1}. "${String(p.caption || "").slice(0, 90)}" (${p.mediaType || "POST"} — views:${p.views ?? p.reach ?? 0}, saves:${p.saved ?? 0}, shares:${p.shares ?? 0}, likes:${p.likes ?? 0})`,
          )
          .join("\n"),
    );
  }
  if (Array.isArray(insights.winningHooks) && insights.winningHooks.length) {
    lines.push(`Patterns that drove saves & shares: ${insights.winningHooks.join("; ")}`);
  }
  if (Array.isArray(insights.globalTrends) && insights.globalTrends.length) {
    lines.push(`Trending globally about Lady Gaga this week: ${insights.globalTrends.join(" | ")}`);
  }
  return lines.length ? `\nPERFORMANCE & TREND MEMORY (adapt your hooks to replicate these wins and tie into current buzz when relevant):\n${lines.join("\n")}\n` : "";
}

async function callGeminiJson(prompt) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.warn("⚠ GEMINI_API_KEY is not set in GitHub Secrets — using fallback copy");
    return null;
  }

  const models = [...new Set([DEFAULT_MODEL, "gemini-2.5-flash", "gemini-2.0-flash"])];
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.75,
            responseMimeType: "application/json",
          },
        }),
      });
      if (!res.ok) {
        const errTxt = await res.text().catch(() => "");
        console.warn(`⚠ Gemini (${model}) returned ${res.status}: ${errTxt.slice(0, 200)}`);
        continue;
      }
      const json = await res.json();
      const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!raw) continue;
      const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(cleaned);
      console.log(`✓ Gemini (${model}) generated marketing copy`);
      return parsed;
    } catch (err) {
      console.warn(`⚠ Gemini (${model}) error: ${err.message}`);
    }
  }
  return null;
}

function enforceCaptionRules(caption, fallbackCaption) {
  let c = String(caption || "").trim();
  if (!c) return fallbackCaption;
  if (!/link in bio/i.test(c)) c += "\n\nWatch full archive on GAGAFLIX · link in bio";
  if (!/fan-made,\s*non-profit/i.test(c)) c += "\n\nFan-made, non-profit.";
  return c;
}

export function buildFallbackShortsPack({ title, caption, eraName, kind }) {
  const cleanTitle = String(title || "Lady Gaga — GAGAFLIX")
    .replace(/\s+/g, " ")
    .trim();
  const ytTitle = `${cleanTitle.slice(0, 72)} #LadyGaga #Shorts`;
  const ytDescription = [
    cleanTitle,
    "",
    eraName ? `Explore the complete ${eraName} era in HD on https://gagaflix.com` : "Explore every Lady Gaga era, live performance & music video free on https://gagaflix.com",
    "",
    "Fan-made, non-profit Lady Gaga digital archive.",
    "",
    "#LadyGaga #Gagaflix #LittleMonsters #Shorts" + (eraName ? ` #${eraName.replace(/[^A-Za-z0-9]/g, "")}` : ""),
  ].join("\n");
  const ytTags = [
    "Lady Gaga",
    "Gagaflix",
    "Little Monsters",
    eraName || "Lady Gaga Live",
    kind === "top5-reel" ? "Lady Gaga Top 5" : kind === "live-reel" ? "Lady Gaga Live Performance" : "Lady Gaga News",
    "Shorts",
  ].filter(Boolean);
  return { title: ytTitle, description: ytDescription, tags: ytTags };
}

/**
 * 0. Live Web News Research (Gemini + Google Search Grounding) for custom uploaded videos
 *    when the owner only types a short headline/topic (e.g. "Lady Gaga The Witcher IV").
 */
export async function researchTopicWithGemini(topic, userNotes = "") {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !topic) return userNotes || "";
  const todayStr = new Date().toISOString().slice(0, 10);
  const prompt = `Today is ${todayStr}. Search the web for the latest real news about: "${topic}"${userNotes ? ` (context: ${userNotes})` : ""}.
Return ONLY a concise 2-3 sentence factual summary in English (max 280 chars) covering the exact key facts (who, what, event, role/song, release date if announced). Do not include markdown or citations.`;
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(DEFAULT_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.3 },
      }),
    });
    if (!res.ok) return userNotes || "";
    const json = await res.json();
    const txt = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join(" ").replace(/\s+/g, " ").trim();
    if (txt && txt.length > 20) {
      console.log(`✓ Gemini researched breaking news for "${topic}": ${txt.slice(0, 120)}...`);
      return txt;
    }
  } catch (err) {
    console.warn(`⚠ News research fallback: ${err.message}`);
  }
  return userNotes || "";
}

/**
 * 1. News / Archive Spotlight Reel copywriter (ElevenLabs v3 script + IG caption + YT Shorts pack).
 */
export async function generateNewsReelCopy({ story, era, insights, fallbackCaption }) {
  const prompt = `You are the Creative Director & Growth Copywriter for GAGAFLIX (@gagaflixofficial & youtube.com/gagaflix), the premier Chrome-Gothic fan-made Lady Gaga digital archive.
Primary KPI: maximize organic reach, saves, shares, and comments on Instagram Reels & YouTube Shorts, with a natural CTA to gagaflix.com.
${formatInsightsContext(insights)}
SOURCE FACTS (NEVER invent facts, dates, quotes, or songs not supported here):
- Title: ${story.title}
- Summary: ${story.summary || "Archival Lady Gaga highlight from the GAGAFLIX catalog."}
- Outlet/Source: ${story.outlet || "GAGAFLIX ARCHIVE"}
- Era: ${era ? `${era.name} (${era.years || ""})` : "Lady Gaga"}

Return STRICT JSON with these exact keys:
{
  "headline": "Short punchy Chrome-Gothic cover headline in English (max 42 chars, no hashtags, no emojis)",
  "voiceoverScript": "15-22 second English voiceover script (38-55 words) for ElevenLabs v3 female narrator Sarah. Start with a 2-second scroll-stopping hook. Use 2-3 subtle ElevenLabs v3 tags like [excited], [curious], [warmly]. End by mentioning Gagaflix and link in bio naturally. Spell it 'Gagaflix' (our TTS layer handles pronunciation).",
  "caption": "Engaging English Instagram caption (max 550 chars): 1 punchy hook line, 1-2 short factual lines, 1 engagement question to spark comments/saves, natural CTA 'link in bio', source credit if external, 'Fan-made, non-profit.', and 4-6 targeted hashtags including #LadyGaga #LittleMonsters #GagaFlix.",
  "ytTitle": "Catchy YouTube Shorts title in English (max 82 chars, include #Shorts at end)",
  "ytDescription": "Short YouTube Shorts description (2-4 lines) mentioning https://gagaflix.com and Fan-made, non-profit.",
  "ytTags": ["array", "of", "6-10", "YouTube", "search", "tags"]
}`;

  const res = await callGeminiJson(prompt);
  if (!res || !res.voiceoverScript) return null;
  return {
    headline: String(res.headline || "").trim().slice(0, 60) || null,
    voiceoverScript: String(res.voiceoverScript).trim(),
    caption: enforceCaptionRules(res.caption, fallbackCaption),
    shorts: {
      title: String(res.ytTitle || `${story.title.slice(0, 70)} #Shorts`).trim(),
      description: String(res.ytDescription || "").trim(),
      tags: Array.isArray(res.ytTags) ? res.ytTags.map(String).slice(0, 12) : ["Lady Gaga", "Gagaflix", "Shorts"],
    },
  };
}

/**
 * 2. Live Performance Reel copywriter (original live audio — NO voiceover; focuses on hook headline + IG caption + YT Shorts pack).
 */
export async function generatePerformanceCopy({ video, era, insights, fallbackCaption }) {
  const prompt = `You are the Growth Copywriter for GAGAFLIX (@gagaflixofficial & youtube.com/gagaflix), a Chrome-Gothic fan-made Lady Gaga streaming archive.
Primary KPI: maximize saves, shares, and comments on Instagram Reels & YouTube Shorts.
${formatInsightsContext(insights)}
PERFORMANCE FACTS (do not invent details):
- Video Title: ${video.title}
- Event: ${video.event || "Live performance"}
- Date: ${video.date || ""}
- Era: ${era ? `${era.name} (${era.years || ""})` : "Lady Gaga"}

Return STRICT JSON:
{
  "headline": "Short dramatic Chrome-Gothic headline (max 42 chars, no emojis, no hashtags)",
  "caption": "Punchy English Instagram caption (max 450 chars): 1 nostalgic/emotional hook line, 1 question that makes Little Monsters comment or save (e.g. rating the vocals or outfit), CTA 'Watch the full performance free on GAGAFLIX · link in bio', 'Fan-made, non-profit.', and 5 hashtags including #LadyGaga #LittleMonsters #GagaFlix.",
  "ytTitle": "Catchy YouTube Shorts title (max 82 chars, end with #Shorts)",
  "ytDescription": "Short YouTube Shorts description with https://gagaflix.com and Fan-made, non-profit.",
  "ytTags": ["6-10", "YouTube", "tags"]
}`;

  const res = await callGeminiJson(prompt);
  if (!res || !res.caption) return null;
  return {
    headline: String(res.headline || "").trim().slice(0, 60) || null,
    caption: enforceCaptionRules(res.caption, fallbackCaption),
    shorts: {
      title: String(res.ytTitle || `${video.title.slice(0, 70)} #Shorts`).trim(),
      description: String(res.ytDescription || "").trim(),
      tags: Array.isArray(res.ytTags) ? res.ytTags.map(String).slice(0, 12) : ["Lady Gaga", "Lady Gaga Live", "Gagaflix", "Shorts"],
    },
  };
}

/**
 * 3. Top 5 Countdown Reel copywriter (5 real HD clips counted #5 -> #1).
 */
export async function generateTop5Copy({ themeTitle, items, insights, fallbackCaption }) {
  const listStr = items.map((it, idx) => `#${5 - idx}: ${it.cleanTitle}${it.year ? ` (${it.year})` : ""}${it.eraName ? ` — ${it.eraName}` : ""}`).join("\n");
  const prompt = `You are the Creative Director for GAGAFLIX (@gagaflixofficial & youtube.com/gagaflix).
We are producing a fast-paced 9:16 "Top 5" countdown Reel & YouTube Short (about 25-32 seconds total) using 5 real Lady Gaga HD clips counted down from #5 to #1.
Primary KPI: maximize saves, rewatches, and debate in the comments ("Do you agree with #1?").
${formatInsightsContext(insights)}
THEME: ${themeTitle}
RANKED CLIPS (#5 down to #1):
${listStr}

Return STRICT JSON:
{
  "headline": "Short Chrome-Gothic cover title (max 36 chars, e.g. 'TOP 5 GAGA LIVE VOCALS')",
  "voiceoverScript": "Fast, punchy English voiceover (48-68 words) for ElevenLabs v3 female narrator Sarah. Open with a 2-second hook naming the Top 5 theme, briskly call out numbers 5, 4, 3, 2, and 1 with 1 hype phrase each using [excited] and [curious] tags, and end with 'Do you agree with number one? Watch them all free on Gagaflix, link in bio.'",
  "caption": "Debate-sparking English Instagram caption (max 550 chars) listing #5 to #1 cleanly, asking fans which performance was robbed, CTA 'Watch all 5 full performances on GAGAFLIX · link in bio', 'Fan-made, non-profit.', and 5-6 hashtags including #LadyGaga #LittleMonsters #GagaFlix #Top5.",
  "ytTitle": "High-CTR YouTube Shorts title (max 82 chars, end with #Shorts)",
  "ytDescription": "YouTube Shorts description listing #5-#1 + https://gagaflix.com + Fan-made, non-profit.",
  "ytTags": ["6-10", "YouTube", "tags"]
}`;

  const res = await callGeminiJson(prompt);
  if (!res || !res.voiceoverScript) return null;
  return {
    headline: String(res.headline || themeTitle).trim().slice(0, 50),
    voiceoverScript: String(res.voiceoverScript).trim(),
    caption: enforceCaptionRules(res.caption, fallbackCaption),
    shorts: {
      title: String(res.ytTitle || `${themeTitle} #LadyGaga #Shorts`).trim(),
      description: String(res.ytDescription || "").trim(),
      tags: Array.isArray(res.ytTags) ? res.ytTags.map(String).slice(0, 12) : ["Lady Gaga", "Top 5", "Gagaflix", "Shorts"],
    },
  };
}
