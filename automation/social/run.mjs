/**
 * GAGAFLIX Instagram autopilot (GitHub Actions). Three runs a day:
 *
 *   --slot news    ×2 a day — one Lady Gaga news story each run (Lady Gaga Now first, then
 *                  Billboard, Variety…, see automation/news-sources.json). Never the same
 *                  story twice, not even told by another outlet.
 *   --slot extra   ×1 a day — the "special" post, by priority:
 *                    1. today   — a moment from the site's timeline or an entry in the LGN
 *                                 calendar happens today ("N years ago today", "Today: …")
 *                    2. new     — videos added to GAGAFLIX since the last one (one post,
 *                                 a carousel when there are several — never one per video)
 *                    3. promo   — rotation: from the vault → era spotlight → site reel
 *
 * Force one format to test it: --slot today | new | vault | era | reel
 * Testing flags: --dry-run · --today 2026-10-21 · --demo-new 3 (treat the 3 newest videos as
 * just added) · --news-file feed.xml · --calendar-file cal.ics
 *
 * Every word comes from the site's own data or from the source it credits — nothing is
 * invented. Without INSTAGRAM_* secrets (or with --dry-run) it only renders: files land in
 * out/social/<date>-<slot>/ and the GitHub run uploads them as an artifact.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { VIDEO_TYPE_LABELS } from "../../src/lib/types.ts";
import { ROOT, SITE_URL, adminClient, flag, loadSiteData, opt, summary } from "../lib.mjs";
import { sendAdminPushFromWorker } from "./push.mjs";
import { todaysEvents } from "./calendar.mjs";
import { instagramConfigured, postCarousel, postImage, postReel } from "./instagram.mjs";
import { enrich, freshNews, newsKey, sameStory, sentences } from "./news.mjs";
import { openBrowser, renderCards, thumbCandidates } from "./render.mjs";
import { renderSiteReel } from "./site-reel.mjs";
import { cleanEditorialTitle, renderCustomVideoReel, renderNewsReel, renderPerformanceReel, renderTop5Reel } from "./real-reel.mjs";
import {
  buildFallbackShortsPack,
  generateNewsReelCopy,
  generatePerformanceCopy,
  generateTop5Copy,
  loadInsights,
  researchTopicWithGemini,
} from "./copywriter.mjs";
import { photosForStory } from "./photos.mjs";
import { hostFile, loadState, saveShortsPack, saveState } from "./state.mjs";

// promo rotation for the extra slot. Reels are NOT in it: the owner edits every promo reel
// before it goes out, so the reel slot only renders one (see reelPost) and never publishes.
const PROMOS = ["vault", "era"];
const BASE_TAGS = ["#LadyGaga", "#LittleMonsters", "#Gaga"];
const NOTE = "Fan-made, non-profit.";
// the article's own photo (credited) unless NEWS_ARTICLE_IMAGES=0; outlet logos/placeholders are skipped
const ARTICLE_IMAGES = process.env.NEWS_ARTICLE_IMAGES !== "0";
const articlePhoto = (url) => (url && !/logo|default|placeholder|favicon|sprite|blank/i.test(url) ? [url] : []);

const slot = opt("--slot") || "extra";
const today = opt("--today") || new Date().toISOString().slice(0, 10);
const now = opt("--today") ? new Date(`${today}T17:00:00Z`) : new Date();
const year = Number(today.slice(0, 4));
const db = adminClient();
const autoPublish = flag("--auto-publish");
const manualRun = flag("--manual") || process.env.GITHUB_EVENT_NAME === "workflow_dispatch";
const live = !flag("--dry-run") && Boolean(db);
const outDir = join(ROOT, "out/social", `${today}-${slot}-${now.getUTCHours()}h`);

/* ---------------- helpers ---------------- */

const tagOf = (s) => "#" + s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "");
const hashtags = (...extra) => [...new Set([...BASE_TAGS, ...extra.filter(Boolean)])].join(" ");
const dateLabel = (iso) =>
  new Date(`${iso.slice(0, 10)}T12:00:00Z`)
    .toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    .replace(/, /, " · ");
const short = (iso) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const singular = (type) => VIDEO_TYPE_LABELS[type].replace(/s$/, "").replace(/^Docs & Extra$/, "Doc & Extra");
/** The event, unless it just repeats the type ("Official Music Video" on a music video). */
const eventOf = (v) => (v.event && !/^official (music )?video$/i.test(v.event.trim()) ? v.event : null);
const dayNumber = Math.floor(now.getTime() / 864e5);
const norm = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const theEra = (name) => `${/^the /i.test(name) ? "" : "the "}${name} era`;

/** Caption credit for the picture actually used on a card. */
function creditFor(src, video) {
  if (!src) return null;
  if (/i\.ytimg\.com/.test(src) && video) return `Image: thumbnail of “${video.title}” (YouTube).`;
  return "Images © their respective owners.";
}

/**
 * The best Gaga photo from our own catalogue for a piece of text: a video whose
 * title is named in it, else an era that is named, else the current era (a
 * different video each day so the feed doesn't repeat one picture).
 */
/** Videos whose picture went out recently (state.recentPhotos) are skipped, so the feed never repeats a photo. */
const pickedNow = [];
const hash = (t) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function pickFresh(pool, seed, state) {
  if (!pool.length) return null;
  const recent = new Set([...(state?.recentPhotos ?? []), ...pickedNow]);
  const fresh = pool.filter((v) => !recent.has(v.id));
  const list = fresh.length ? fresh : pool;
  const v = list[hash(seed) % list.length];
  pickedNow.push(v.id);
  return v;
}

const GENERIC = new Set(["live", "interview", "performance", "official", "full", "full show", "full concert", "concert", "music video", "red carpet", "behind the scenes", "speech", "acceptance speech"]);

function photoFor(text, data, state) {
  const t = ` ${norm(text)} `;
  const eraOf = (slug) => data.eras.find((e) => e.slug === slug) ?? null;
  const withThumb = data.videos.filter((v) => thumbCandidates(v).length);
  // "Lady Gaga - Bad Romance (Official Music Video)" → "bad romance": the artist prefix is not a title,
  // and every story says "Lady Gaga" (this used to match one video for every story)
  const shortTitle = (v) => {
    const parts = v.title.split(/\s[—–-]\s|:\s/);
    const main = parts.length > 1 && /^\s*(lady\s+)?gaga\b/i.test(parts[0]) ? parts[1] : parts[0];
    const n = norm(main.split(/\s\(/)[0]);
    return GENERIC.has(n) || /\bgaga\b/.test(n) ? "" : n;
  };
  const named = withThumb
    .filter((v) => shortTitle(v).length >= 4 && t.includes(` ${shortTitle(v)} `))
    .sort((a, b) => Number(b.type === "mv") - Number(a.type === "mv") || shortTitle(b).length - shortTitle(a).length);
  if (named.length) {
    pickedNow.push(named[0].id);
    return { video: named[0], era: eraOf(named[0].era_slug), named: true };
  }
  const era = [...data.eras].sort((a, b) => b.name.length - a.name.length).find((e) => norm(e.name).length >= 4 && t.includes(` ${norm(e.name.split(":")[0])} `));
  if (era) return { video: pickFresh(withThumb.filter((v) => v.era_slug === era.slug), text, state), era, named: true };
  // nothing named: any era — music videos and performances, never the same picture twice in a row
  const showy = withThumb.filter((v) => v.type === "mv" || v.type === "live");
  const video = pickFresh(showy.length ? showy : withThumb, text, state);
  return { video, era: video ? eraOf(video.era_slug) : null };
}
const imagesOf = ({ video, era }) => [...(video ? thumbCandidates(video) : []), era?.image].filter(Boolean);

/* ---------------- publishing (approval-gated) ---------------- */

async function ship({ kind, title, files, caption, video, shorts }) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "caption.txt"), caption + "\n");
  if (shorts) writeFileSync(join(outDir, "youtube-shorts.json"), JSON.stringify(shorts, null, 2) + "\n");
  console.log(`\n── ${slot} · ${kind} ──\n${caption}\n\nfiles:\n${[...(video ? [video] : []), ...files].map((f) => "  " + f).join("\n")}`);
  if (!live) {
    summary(`## 📸 Instagram · ${slot} · ${kind} · ${today}\n**Dry run** — nothing staged or published.\n\n\`\`\`\n${caption}\n\`\`\``);
    console.log("\n(dry run — nothing staged)");
    return null;
  }

  const folder = `queue/${today}-${kind}-${Date.now().toString(36)}`;
  const urls = [];
  for (const f of files) urls.push(await hostFile(db, f, folder));
  const videoUrl = video ? await hostFile(db, video, folder) : null;

  // Direct publish only when explicitly forced with --auto-publish
  if (autoPublish && instagramConfigured()) {
    let id;
    if (videoUrl) id = await postReel(videoUrl, caption, urls[0]);
    else if (urls.length === 1) id = await postImage(urls[0], caption);
    else id = await postCarousel(urls, caption);
    console.log(`✓ published directly to Instagram (${id})`);
    summary(`## 📸 Instagram · ${slot} · ${kind} · ${today}\nPublished directly (${id}).\n\n\`\`\`\n${caption}\n\`\`\``);
    return id;
  }

  // Default: stage into public.social_queue for explicit owner approval in /admin/automation
  const mediaType = videoUrl ? "video" : urls.length > 1 ? "carousel" : "image";
  const mediaUrl = videoUrl ?? (urls.length > 1 ? JSON.stringify(urls) : urls[0]);
  const cleanTitle = (title || caption.split("\n")[0] || `${kind} · ${today}`).slice(0, 140);

  const { data: row, error } = await db
    .from("social_queue")
    .insert({
      kind,
      title: cleanTitle,
      caption,
      media_url: mediaUrl,
      media_type: mediaType,
      source_url: videoUrl ? (urls[0] ?? null) : null,
      status: "pending",
    })
    .select("id")
    .single();
  if (error) throw new Error(`social_queue insert failed: ${error.message}`);

  if (videoUrl && shorts) {
    await saveShortsPack(db, row.id, shorts);
  }

  await sendAdminPushFromWorker(db, {
    title: "🎬 Novo Reel/Post pronto para aprovar",
    body: cleanTitle || "Novo conteúdo gerado na fila de aprovação.",
    url: "/admin/automation",
    tag: `social-${row.id}`,
  });

  console.log(`✓ staged to /admin/automation approval queue (${row.id})`);
  summary(
    `## ⏳ Staged for approval · ${slot} · ${kind} · ${today}\nOpen **gagaflix.com/admin/automation** to preview and click **Autorizar e Postar**.\n\nQueue ID: \`${row.id}\`\n\n\`\`\`\n${caption}\n\`\`\``,
  );
  return row.id;
}

/* ---------------- news ---------------- */

async function newsPost(data, state, browser) {
  const stories = await freshNews(state, now);
  console.log(`${stories.length} fresh Gaga stories`);
  if (!stories.length) return null;
  const story = await enrich(stories[0]);
  const found = photoFor(`${story.title} ${story.summary}`, data, state);
  // an era's colour and hashtag only when the story is about it; otherwise her current era
  const current = [...data.eras].sort((a, b) => b.sort - a.sort)[0] ?? null;
  const match = found.named ? found : { video: null, era: current, untagged: true };
  // a photo that fits the story — the article's own, else a free photo of her found for its topic.
  // Never a still from her videos (they read as low-quality screenshots on a news card).
  const avoid = new Set(state.recentPhotos ?? []);
  const free = await photosForStory(story.title, avoid);
  const images = [...(ARTICLE_IMAGES ? articlePhoto(story.articleImage) : []), ...free.map((f) => f.url), match.era?.image].filter(Boolean);
  const card = {
    kind: "news",
    images,
    data: { accent: match.era?.accent, outlet: story.outlet, dateLabel: short(story.date), title: story.title, summary: story.summary, titleMax: 120, titleLines: 4 },
  };
  const files = await renderCards([card], outDir, browser);
  const credit =
    card.chosen && card.chosen === story.articleImage
      ? `Image via ${story.outlet}.`
      : free.find((f) => f.url === card.chosen)?.credit ?? creditFor(card.chosen, match.video);
  if (card.chosen) pickedNow.push(card.chosen);
  const caption = [
    `${story.title} 📰`,
    ...(story.summary ? ["", story.summary] : []),
    "",
    `Source: ${story.outlet}.`,
    "Every Lady Gaga era, video and moment on GAGAFLIX → link in bio",
    "",
    credit,
    NOTE,
    "",
    hashtags("#GagaNews", !match.untagged && match.era && tagOf(match.era.name)),
  ]
    .filter((l) => l !== null)
    .join("\n");
  const id = await ship({ kind: "news", files, caption });
  return {
    id,
    mark: () => {
      state.posted[newsKey(story.url)] = now.toISOString();
      state.recentNews = [...(state.recentNews ?? []), { title: story.title, at: now.toISOString() }].filter((r) => now - new Date(r.at) < 10 * 864e5).slice(-80);
    },
  };
}

/* ---------------- extra: today ---------------- */

async function todayPost(data, state, browser) {
  const moments = data.moments
    .filter((m) => m.date.slice(5, 10) === today.slice(5, 10) && Number(m.date.slice(0, 4)) < year)
    .filter((m) => !state.posted[`moment:${m.id}:${year}`]);
  const events = (await todaysEvents(state, today)).filter((ev) => !moments.some((m) => sameStory(m.title, ev.title)));
  if (!moments.length && !events.length) return null;

  const items = [
    ...moments.map((m) => {
      const era = data.eras.find((e) => e.slug === m.era_slug) ?? null;
      // the era's video closest in time to the moment gives the most fitting photo
      const near = data.videos
        .filter((v) => v.era_slug === m.era_slug && v.date && thumbCandidates(v).length)
        .sort((a, b) => Math.abs(new Date(a.date) - new Date(m.date)) - Math.abs(new Date(b.date) - new Date(m.date)))[0];
      const years = year - Number(m.date.slice(0, 4));
      return {
        key: `moment:${m.id}:${year}`,
        line: `${years} year${years === 1 ? "" : "s"} ago today: ${m.title}.`,
        body: m.body,
        source: null,
        era,
        video: near,
        card: {
          kind: "anniversary",
          images: [m.image_url, ...(near ? thumbCandidates(near) : []), era?.image].filter(Boolean),
          data: { accent: era?.accent, years, dateLabel: dateLabel(m.date), title: m.title, body: m.body, eraName: era?.name },
        },
      };
    }),
    ...events.map((ev) => {
      let match = photoFor(`${ev.title} ${ev.description ?? ""}`, data, state);
      // curated anniversaries know their era: use its photo and hashtag
      const knownEra = ev.era && match.era?.slug !== ev.era ? data.eras.find((e) => e.slug === ev.era) : null;
      if (knownEra) {
        const pool = data.videos.filter((v) => v.era_slug === knownEra.slug && thumbCandidates(v).length);
        match = { era: knownEra, video: pickFresh(pool, ev.title, state) };
      }
      const body = sentences(ev.description, ev.title, 220) || null;
      const line = ev.years
        ? `${ev.years} year${ev.years === 1 ? "" : "s"} ago today: ${ev.title}.`
        : ev.anniversary
          ? `On this day: ${ev.title}.`
          : `Today: ${ev.title}.`;
      return {
        key: ev.key,
        line,
        body,
        source: "Lady Gaga Now calendar",
        era: match.era,
        video: match.video,
        card: {
          kind: "anniversary",
          images: [...(ARTICLE_IMAGES ? articlePhoto(ev.image) : []), ...imagesOf(match)],
          data: {
            accent: match.era?.accent,
            years: ev.years,
            pill: ev.anniversary ? undefined : "Today",
            bigWord: "Today",
            bigLabel: ev.anniversary ? ["In Gaga", "history"] : ["Lady", "Gaga"],
            dateLabel: ev.from ? dateLabel(`${ev.from}${today.slice(4)}`) : dateLabel(today),
            title: ev.title,
            body,
            location: ev.location,
            footRight: "gagaflix.com",
          },
        },
      };
    }),
  ].slice(0, 10);

  const files = await renderCards(items.map((i) => i.card), outDir, browser);
  const eraNames = [...new Set(items.map((i) => i.era?.name).filter(Boolean))];
  const credits = [...new Set(items.map((i) => (i.card.chosen && i.card.chosen === i.card.images[0] && !/ytimg|\/eras\//.test(i.card.chosen) && i.source ? "Image via Lady Gaga Now." : creditFor(i.card.chosen, i.video))).filter(Boolean))];
  const caption = [
    items[0].line + " 🖤",
    ...(items[0].body ? [items[0].body] : []),
    ...items.slice(1).flatMap((i) => ["", i.line, ...(i.body ? [i.body] : [])]),
    "",
    eraNames.length === 1 ? `Relive ${theEra(eraNames[0])} on GAGAFLIX → link in bio` : "Relive it all on GAGAFLIX → link in bio",
    "",
    ...(items.some((i) => i.source) ? ["Dates: Lady Gaga Now calendar (ladygaganow.net)."] : []),
    ...credits,
    NOTE,
    "",
    hashtags(...eraNames.map(tagOf), "#OnThisDay", "#GagaHistory"),
  ].join("\n");
  const id = await ship({ kind: "today", files, caption });
  return { id, mark: () => items.forEach((i) => (state.posted[i.key] = now.toISOString())) };
}

/* ---------------- extra: new content ---------------- */

async function newPost(data, state, browser) {
  const since = Math.max(now - 3 * 864e5, state.lastNewAt ? new Date(state.lastNewAt).getTime() : 0);
  const vids = data.videos
    .filter((v) => v.created_at && new Date(v.created_at).getTime() > since && new Date(v.created_at) <= now)
    .filter((v) => !state.posted[`video:${v.id}`] && thumbCandidates(v).length)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 8);
  if (!vids.length) return null;
  const eraOf = (v) => data.eras.find((e) => e.slug === v.era_slug) ?? null;
  const videoCard = (v, i) => ({
    kind: "video",
    video: v,
    images: [...thumbCandidates(v), eraOf(v)?.image].filter(Boolean),
    data: {
      accent: eraOf(v)?.accent,
      label: "New on GAGAFLIX",
      page: vids.length > 1 ? `${i + 1}/${vids.length}` : "",
      typeLabel: singular(v.type),
      title: v.title,
      event: eventOf(v),
      year: v.date?.slice(0, 4),
      eraName: eraOf(v)?.name,
      titleMax: 130,
    },
  });
  const cards =
    vids.length === 1
      ? [videoCard(vids[0], 0)]
      : [
          {
            kind: "weekly",
            data: {
              pill: "Just added",
              headline: "Just<br/>added",
              range: short(today),
              count: vids.length,
              images: vids.slice(0, 4).map((v) => [...thumbCandidates(v), eraOf(v)?.image].filter(Boolean)),
            },
          },
          ...vids.map(videoCard),
          { kind: "cta", data: { line: "Watch them all.", sub: "New Lady Gaga videos land on GAGAFLIX all the time.", images: data.eras.map((e) => e.image).filter(Boolean) } },
        ];
  const files = await renderCards(cards, outDir, browser);
  const caption = [
    vids.length === 1 ? `New on GAGAFLIX: ${vids[0].title} 🔥` : `Just added to GAGAFLIX 🔥 ${vids.length} new videos:`,
    "",
    ...(vids.length === 1
      ? [[singular(vids[0].type), eventOf(vids[0]), vids[0].date?.slice(0, 4)].filter(Boolean).join(" · ")]
      : vids.map((v) => `• ${v.title}${eventOf(v) ? ` (${eventOf(v)})` : ""}`)),
    "",
    vids.length === 1 ? "Watch it on GAGAFLIX → link in bio" : "Watch them all → link in bio",
    "",
    cards.some((c) => /i\.ytimg\.com/.test(c.chosen ?? "")) ? "Images: video thumbnails (YouTube) © their respective owners." : "Images © their respective owners.",
    NOTE,
    "",
    hashtags("#GagaFlix", ...[...new Set(vids.map((v) => eraOf(v)?.name).filter(Boolean))].map(tagOf)),
  ].join("\n");
  const id = await ship({ kind: "new", files, caption });
  return {
    id,
    mark: () => {
      for (const v of vids) state.posted[`video:${v.id}`] = now.toISOString();
      state.lastNewAt = now.toISOString();
    },
  };
}

/* ---------------- extra: promo ---------------- */

/** A catalogue video not posted in the last year: featured first, then a different pick each day. */
async function vaultPost(data, state, browser) {
  const pool = data.videos.filter((v) => thumbCandidates(v).length && !state.posted[`video:${v.id}`]);
  if (!pool.length) return null;
  const featured = pool.filter((v) => v.featured || v.is_hero);
  const v = (featured.length && dayNumber % 3 === 0 ? featured : pool)[dayNumber % (featured.length && dayNumber % 3 === 0 ? featured : pool).length];
  const era = data.eras.find((e) => e.slug === v.era_slug) ?? null;
  const card = {
    kind: "video",
    images: [...thumbCandidates(v), era?.image].filter(Boolean),
    data: { accent: era?.accent, label: "From the vault", typeLabel: singular(v.type), title: v.title, event: eventOf(v), year: v.date?.slice(0, 4), eraName: era?.name },
  };
  const files = await renderCards([card], outDir, browser);
  const caption = [
    `From the vault: ${v.title} 🔥`,
    [singular(v.type), eventOf(v), v.date?.slice(0, 4)].filter(Boolean).join(" · "),
    "",
    "Watch it on GAGAFLIX → link in bio",
    "",
    creditFor(card.chosen, v),
    NOTE,
    "",
    hashtags(era && tagOf(era.name), tagOf(VIDEO_TYPE_LABELS[v.type])),
  ]
    .filter((l) => l !== null)
    .join("\n");
  const id = await ship({ kind: "vault", files, caption });
  return { id, mark: () => (state.posted[`video:${v.id}`] = now.toISOString()) };
}

async function eraPost(data, state, browser) {
  const eras = data.eras.filter((e) => e.image);
  if (!eras.length) return null;
  const era = eras[(state.eraIndex || 0) % eras.length];
  const nVideos = data.videos.filter((v) => v.era_slug === era.slug).length;
  const nMoments = data.moments.filter((m) => m.era_slug === era.slug).length;
  const stats =
    [nVideos && `${nVideos} video${nVideos === 1 ? "" : "s"}`, nMoments && `${nMoments} moment${nMoments === 1 ? "" : "s"}`].filter(Boolean).join("  ·  ") || "On GAGAFLIX";
  const files = await renderCards(
    [{ kind: "era", images: [era.image], data: { accent: era.accent, name: era.name, years: era.years, description: era.description, eraLogo: era.logo_url, stats } }],
    outDir,
    browser,
  );
  const caption = [
    `Era spotlight: ${era.name} (${era.years}) 🖤`,
    "",
    era.description,
    "",
    nVideos ? `${nVideos} ${era.name} video${nVideos === 1 ? "" : "s"} in one place → link in bio` : "Explore the era on GAGAFLIX → link in bio",
    "",
    "Images © their respective owners.",
    NOTE,
    "",
    hashtags(tagOf(era.name), "#GagaEras"),
  ].join("\n");
  const id = await ship({ kind: "era", files, caption });
  return { id, mark: () => (state.eraIndex = (state.eraIndex || 0) + 1) };
}

/** The real site, filmed on a phone: home, eras, a video, timeline, tours, search. */
async function reelPost(data, state, browser) {
  const firstYear = Math.min(...data.moments.map((m) => Number(m.date.slice(0, 4))));
  const { video, cover } = await renderSiteReel(
    {
      site: process.env.REEL_SITE_URL || SITE_URL,
      videos: data.videos,
      eras: data.eras,
      stats: { videos: data.videos.length, eras: data.eras.length, years: Number.isFinite(firstYear) ? year - firstYear : null },
    },
    outDir,
    browser,
  );
  const caption = [
    "Every era. Every performance. One place. 🖤",
    "",
    `GAGAFLIX is the Lady Gaga streaming archive: ${data.videos.length}+ music videos, live shows, interviews and fashion moments, organised by era, a timeline of her whole career, tour setlists you can tap, and instant search.`,
    "",
    "Free, no sign-up → link in bio",
    "",
    NOTE,
    "",
    hashtags("#GagaFlix", "#GagaEras"),
  ].join("\n");
  // never published: hosted for download so the owner can edit it and post it themselves
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "caption.txt"), caption + "\n");
  let links = "";
  if (db) {
    const folder = `drafts/${today}-reel-${Date.now().toString(36)}`;
    const [videoUrl, coverUrl] = [await hostFile(db, video, folder), await hostFile(db, cover, folder)];
    links = `\n\nDownload: ${videoUrl}\nCover: ${coverUrl}`;
  }
  console.log(`\n── reel (draft, NOT published) ──\n${caption}\n\nfiles:\n  ${video}\n  ${cover}${links}`);
  summary(`## 🎬 Site reel — draft for you to edit (not published)${links.replace(/\n/g, "\n\n")}\n\nAlso in this run's artifacts.\n\n\`\`\`\n${caption}\n\`\`\``);
  return null;
}

/* ---------------- real-media reels ---------------- */

async function liveReelPost(data, state, browser, insights) {
  const candidates = data.videos
    .filter((v) => (v.type === "live" || v.type === "mv") && /youtu\.?be/.test(v.url || ""))
    .filter((v) => !state.posted[`live-reel:${v.id}`])
    // Prefer newer HD/4K eras (2015+) first so vertical 9:16 crops look razor sharp
    .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
  const pool = candidates.filter((v) => v.type === "live");
  const list = pool.length ? pool : candidates;
  if (!list.length) throw new Error("No unposted YouTube performance videos left in catalog.");

  // Try up to 5 videos in case one is region-locked or age-restricted on cloud IP
  let video = null;
  let era = null;
  let rendered = null;
  let aiCopy = null;
  const maxTries = Math.min(5, list.length);
  for (let i = 0; i < maxTries; i++) {
    const candidate = list[(dayNumber + i) % list.length];
    const candidateEra = data.eras.find((e) => e.slug === candidate.era_slug) ?? null;
    console.log(`Trying performance clip (${i + 1}/${maxTries}): ${candidate.title}`);
    const cleanCand = cleanEditorialTitle(candidate.title);
    const fallbackCap = [
      `${cleanCand} 🖤`,
      "",
      candidateEra ? `Relive ${theEra(candidateEra.name)} — full performance streaming free on GAGAFLIX · link in bio` : "Watch the full performance free on GAGAFLIX · link in bio",
      "",
      NOTE,
      "",
      hashtags("#GagaFlix", "#LadyGagaLive", candidateEra && tagOf(candidateEra.name)),
    ].join("\n");
    const copy = await generatePerformanceCopy({ video: candidate, era: candidateEra, insights, fallbackCaption: fallbackCap });
    rendered = await renderPerformanceReel({
      video: candidate,
      era: candidateEra,
      headline: copy?.headline ?? undefined,
      outDir,
      browser,
    });
    if (rendered) {
      video = candidate;
      era = candidateEra;
      aiCopy = copy;
      break;
    }
  }
  if (!rendered || !video) {
    throw new Error(
      "YouTube bloqueou o download de vídeo neste servidor cloud. Adiciona o secret YT_COOKIES no GitHub para desbloquear Performance Reels 4K.",
    );
  }

  const cleanTitle = cleanEditorialTitle(video.title);
  const fallbackCaption = [
    `${cleanTitle} 🖤`,
    "",
    era ? `Relive ${theEra(era.name)} — full performance streaming free on GAGAFLIX · link in bio` : "Watch the full performance free on GAGAFLIX · link in bio",
    "",
    NOTE,
    "",
    hashtags("#GagaFlix", "#LadyGagaLive", era && tagOf(era.name)),
  ].join("\n");
  const caption = aiCopy?.caption ?? fallbackCaption;
  const shorts = aiCopy?.shorts ?? buildFallbackShortsPack({ title: cleanTitle, caption, eraName: era?.name, kind: "live-reel" });

  const id = await ship({
    kind: "live-reel",
    title: aiCopy?.headline || cleanTitle,
    files: [rendered.cover],
    video: rendered.video,
    caption,
    shorts,
  });
  return {
    id,
    mark: () => {
      state.posted[`live-reel:${video.id}`] = now.toISOString();
    },
  };
}

/**
 * Context-aware B-roll selector: reads the story title + summary/caption,
 * ranks videos that match songs, events, tours, or keywords mentioned in the text
 * FIRST (e.g. "Just Dance and Poker Face" -> Just Dance + Poker Face MVs),
 * then fills up to 6 candidates from the exact same era (preferring MV & live footage).
 */
function selectContextualVideos(contextText, era, videos) {
  const ctx = ` ${norm(contextText)} `;
  const ytVideos = videos.filter((v) => /youtu\.?be/.test(v.url || ""));
  const scored = ytVideos.map((v) => {
    const parts = v.title.split(/\s[—–-]\s|:\s/);
    const main = parts.length > 1 && /^\s*(lady\s+)?gaga\b/i.test(parts[0]) ? parts[1] : parts[0];
    const clean = norm(main.split(/\s\(/)[0]);
    const tokens = clean.split(" ").filter((w) => w.length >= 4 && !GENERIC.has(w) && w !== "lady" && w !== "gaga");
    let score = 0;

    // Exact song / event title mentioned in story or caption (highest priority!)
    if (clean.length >= 4 && !GENERIC.has(clean) && ctx.includes(` ${clean} `)) score += 100;
    // Partial keyword matches (e.g. "coachella", "oscars", "mayhem", "super bowl")
    for (const tok of tokens) {
      if (ctx.includes(` ${tok} `)) score += 20;
    }
    if (v.event && ctx.includes(` ${norm(v.event)} `)) score += 45;
    if (era && v.era_slug === era.slug) score += 30;
    // Prefer visually rich music videos & live performances over static interviews
    if (v.type === "mv") score += 12;
    else if (v.type === "live") score += 10;

    // Prefer newer HD/4K eras (2015+) slightly so vertical crops are crisp
    const yr = Number(String(v.date ?? "").slice(0, 4));
    if (yr >= 2018) score += 8;
    else if (yr >= 2014) score += 4;

    return { v, score };
  });

  scored.sort((a, b) => b.score - a.score);
  // Deduplicate by normalized song/title so we get 3 genuinely different cuts (not 3 copies of Just Dance)
  const picked = [];
  const seenKey = new Set();
  for (const { v, score } of scored) {
    if (score <= 0 && picked.length >= 3) break;
    const key = norm(v.title).split(" ").slice(0, 4).join(" ");
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    picked.push({ ...v, _matchScore: score });
    if (picked.length >= 6) break;
  }
  return picked;
}

async function newsReelPost(data, state, browser, insights) {
  const stories = await freshNews(state, now);
  console.log(`${stories.length} fresh Gaga stories for news-reel`);

  let story;
  let markKey = null;
  let match;

  if (stories.length) {
    story = await enrich(stories[0]);
    const found = photoFor(`${story.title} ${story.summary}`, data, state);
    const current = [...data.eras].sort((a, b) => b.sort - a.sort)[0] ?? null;
    match = found.named ? found : { video: found.video, era: current, untagged: true };
    markKey = newsKey(story.url);
  } else {
    // No breaking news in the last 48h: ONLY pick a timeline moment that has a DIRECT
    // matching video in our catalog (never narrate "The Meat Dress" over unrelated B-roll!).
    const moment = data.moments.find((m) => {
      if (state.posted[`spotlight-reel:m:${m.id}`]) return false;
      const era = data.eras.find((e) => e.slug === m.era_slug) ?? null;
      const top = selectContextualVideos(`${m.title} ${m.body ?? ""}`, era, data.videos)[0];
      return Boolean(top && top._matchScore >= 95);
    });
    const vid = [...data.videos]
      .filter((v) => !state.posted[`spotlight-reel:v:${v.id}`] && (v.type === "mv" || v.type === "live") && /youtu\.?be/.test(v.url || ""))
      .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")))[0];
    if (moment) {
      const era = data.eras.find((e) => e.slug === moment.era_slug) ?? null;
      const near = selectContextualVideos(`${moment.title} ${moment.body ?? ""}`, era, data.videos)[0] ?? vid ?? null;
      story = {
        title: moment.title,
        summary: moment.body || `A defining moment from ${era ? theEra(era.name) : "Lady Gaga's career"}.`,
        outlet: "GAGAFLIX ARCHIVE",
        url: SITE_URL,
      };
      match = { video: near, era, untagged: !era };
      markKey = `spotlight-reel:m:${moment.id}`;
    } else if (vid) {
      const era = data.eras.find((e) => e.slug === vid.era_slug) ?? null;
      const cleanTitle = cleanEditorialTitle(vid.title);
      story = {
        title: cleanTitle,
        summary: `Relive this iconic ${era ? `${era.name} era ` : ""}moment — streaming free in HD on Gagaflix.`,
        outlet: "GAGAFLIX ARCHIVE",
        url: SITE_URL,
      };
      match = { video: vid, era, untagged: !era };
      markKey = `spotlight-reel:v:${vid.id}`;
    } else {
      throw new Error("Sem notícias recentes nem itens de catálogo disponíveis para gerar News Reel.");
    }
    console.log(`No 48h breaking news — generating narrated GAGAFLIX Spotlight Reel: ${story.title}`);
  }

  const contextVideos = selectContextualVideos(`${story.title} ${story.summary ?? ""}`, match.era, data.videos);
  console.log(`Contextual B-roll picks (${contextVideos.length}): ${contextVideos.slice(0, 3).map((v) => v.title).join(" | ")}`);

  const fallbackCaption = [
    `${story.title} 📰`,
    ...(story.summary ? ["", story.summary] : []),
    "",
    story.outlet === "GAGAFLIX ARCHIVE" ? "From the GAGAFLIX archive." : `Source: ${story.outlet}.`,
    "Every Lady Gaga era, video and moment on GAGAFLIX · link in bio",
    "",
    NOTE,
    "",
    hashtags("#GagaNews", "#GagaFlix", !match.untagged && match.era && tagOf(match.era.name)),
  ].join("\n");

  const aiCopy = await generateNewsReelCopy({ story, era: match.era, insights, fallbackCaption });

  const rendered = await renderNewsReel({
    story,
    era: match.era,
    videos: contextVideos,
    video: match.video,
    headline: aiCopy?.headline ?? undefined,
    voiceoverScript: aiCopy?.voiceoverScript ?? undefined,
    outDir,
    browser,
  });
  if (!rendered) {
    throw new Error("Não foi possível gerar o News Reel em vídeo (sem footage nem imagem HD disponível).");
  }

  const caption = aiCopy?.caption ?? fallbackCaption;
  const shorts = aiCopy?.shorts ?? buildFallbackShortsPack({ title: aiCopy?.headline || story.title, caption, eraName: match.era?.name, kind: "news-reel" });

  const id = await ship({
    kind: "news-reel",
    title: aiCopy?.headline || story.title,
    files: [rendered.cover],
    video: rendered.video,
    caption,
    shorts,
  });
  return {
    id,
    mark: () => {
      if (markKey) state.posted[markKey] = now.toISOString();
      if (stories.length) {
        state.recentNews = [...(state.recentNews ?? []), { title: story.title, at: now.toISOString() }]
          .filter((r) => now - new Date(r.at) < 10 * 864e5)
          .slice(-80);
      }
    },
  };
}

const TOP5_THEMES = [
  {
    key: "top5-live-vocals",
    title: "Top 5 Gaga Live Performances",
    filter: (v) => v.type === "live",
  },
  {
    key: "top5-music-videos",
    title: "Top 5 Iconic Gaga Music Videos",
    filter: (v) => v.type === "mv",
  },
  {
    key: "top5-awards-shows",
    title: "Top 5 Gaga Award Show Moments",
    filter: (v) => v.type === "live" && /grammy|oscar|vma|super bowl|brit|ama|bafta/i.test(`${v.title} ${v.event ?? ""}`),
  },
  {
    key: "top5-tour-highlights",
    title: "Top 5 Gaga Tour Performances",
    filter: (v) => v.type === "live" && /ball|tour|enigma|coachella|chromatica|mayhem|joanne/i.test(`${v.title} ${v.event ?? ""}`),
  },
];

async function top5ReelPost(data, state, browser, insights) {
  const themeIdx = (state.top5Index || 0) % TOP5_THEMES.length;
  const theme = TOP5_THEMES[themeIdx];
  const ytAll = data.videos.filter((v) => /youtu\.?be/.test(v.url || ""));
  const matching = ytAll.filter(theme.filter);
  const basePool = matching.length >= 5 ? matching : ytAll.filter((v) => v.type === "live" || v.type === "mv");

  // Prefer newer HD/4K videos & distinct eras/titles for a rich countdown
  const sorted = [...basePool].sort((a, b) => {
    const featDiff = Number(Boolean(b.featured || b.is_hero)) - Number(Boolean(a.featured || a.is_hero));
    if (featDiff) return featDiff;
    return String(b.date ?? "").localeCompare(String(a.date ?? ""));
  });

  const picked = [];
  const seen = new Set();
  const offset = (dayNumber + themeIdx * 3) % Math.max(1, sorted.length);
  for (let k = 0; k < sorted.length && picked.length < 7; k++) {
    const v = sorted[(offset + k) % sorted.length];
    const clean = cleanEditorialTitle(v.title);
    const dedup = norm(clean).split(" ").slice(0, 3).join(" ");
    if (!clean || seen.has(dedup)) continue;
    seen.add(dedup);
    const era = data.eras.find((e) => e.slug === v.era_slug) ?? null;
    picked.push({
      video: v,
      cleanTitle: clean,
      year: v.date?.slice(0, 4) || null,
      eraName: era?.name || null,
      accent: era?.accent || "#E04E20",
    });
  }

  if (picked.length < 3) throw new Error("Catálogo sem vídeos suficientes no YouTube para gerar um Top 5 Reel.");

  const topItems = picked.slice(0, 5);
  const fallbackCaption = [
    `${theme.title} 🔥`,
    "",
    ...topItems.map((it, i) => `#${topItems.length - i} ${it.cleanTitle}${it.year ? ` (${it.year})` : ""}`),
    "",
    "Do you agree with #1? Drop your ranking below 👇",
    "Watch all 5 full performances free on GAGAFLIX · link in bio",
    "",
    NOTE,
    "",
    hashtags("#GagaFlix", "#Top5", "#LadyGagaLive"),
  ].join("\n");

  const aiCopy = await generateTop5Copy({
    themeTitle: theme.title,
    items: topItems,
    insights,
    fallbackCaption,
  });

  const rendered = await renderTop5Reel({
    themeTitle: theme.title,
    items: picked,
    headline: aiCopy?.headline ?? theme.title,
    voiceoverScript: aiCopy?.voiceoverScript ?? undefined,
    accent: topItems[topItems.length - 1]?.accent || "#E04E20",
    outDir,
    browser,
  });

  const caption = aiCopy?.caption ?? fallbackCaption;
  const shorts = aiCopy?.shorts ?? buildFallbackShortsPack({ title: aiCopy?.headline || theme.title, caption, eraName: null, kind: "top5-reel" });

  const id = await ship({
    kind: "top5-reel",
    title: aiCopy?.headline || theme.title,
    files: [rendered.cover],
    video: rendered.video,
    caption,
    shorts,
  });

  return {
    id,
    mark: () => {
      state.top5Index = (state.top5Index || 0) + 1;
    },
  };
}

async function customReelPost(data, state, browser, insights) {
  const videoUrl = process.env.CUSTOM_VIDEO_URL?.trim();
  const title = process.env.CUSTOM_TITLE?.trim();
  const rawNotes = process.env.CUSTOM_SUMMARY?.trim() || "";
  const mode = process.env.CUSTOM_MODE?.trim() === "original" ? "original" : "narrated";
  const voStartSec = parseFloat(String(process.env.CUSTOM_VO_START || "0").replace(",", ".")) || 0;
  if (!videoUrl || !title) {
    throw new Error("CUSTOM_VIDEO_URL and CUSTOM_TITLE are required for custom-reel.");
  }

  // If narrated and user didn't write detailed notes, first check our live Lady Gaga RSS feed
  // for a matching story, and also ask Gemini Google Search Grounding for the exact breaking facts!
  let summaryText = rawNotes;
  if (mode === "narrated" && summaryText.length < 40) {
    let rssHint = "";
    try {
      const recentStories = await freshNews({ posted: {}, recentNews: [] }, now);
      const words = norm(title)
        .split(" ")
        .filter((w) => w.length >= 4 && w !== "lady" && w !== "gaga" && w !== "joins");
      const matched = recentStories.find((s) => {
        const hay = ` ${norm(s.title)} ${norm(s.summary || "")} `;
        return words.some((w) => hay.includes(` ${w} `));
      });
      if (matched) {
        const full = await enrich(matched);
        rssHint = [full.title, full.summary].filter(Boolean).join(". ");
        console.log(`✓ Matched live RSS story for custom-reel: ${full.title}`);
      }
    } catch {
      // ignore RSS lookup failure
    }
    const researched = await researchTopicWithGemini(title, rssHint || rawNotes);
    summaryText = researched || rssHint || rawNotes;
  }

  const found = photoFor(`${title} ${summaryText}`, data, null);
  const era = found?.era ?? null;
  const fallbackCaption = [
    `${title} ${mode === "narrated" ? "📰" : "🖤"}`,
    ...(summaryText ? ["", summaryText] : []),
    "",
    "Every Lady Gaga era, video and moment on GAGAFLIX · link in bio",
    "",
    NOTE,
    "",
    hashtags("#GagaFlix", mode === "narrated" ? "#GagaNews" : "#LadyGagaLive", era && tagOf(era.name)),
  ].join("\n");

  const aiCopy =
    mode === "narrated"
      ? await generateNewsReelCopy({
          story: { title, summary: summaryText, outlet: "GAGAFLIX NEWS" },
          era,
          insights,
          fallbackCaption,
        })
      : await generatePerformanceCopy({
          video: { title, event: summaryText || "Exclusive clip", date: today },
          era,
          insights,
          fallbackCaption,
        });

  const rendered = await renderCustomVideoReel({
    videoUrl,
    title,
    summary: summaryText,
    mode,
    voStartSec,
    headline: aiCopy?.headline ?? undefined,
    voiceoverScript: mode === "narrated" ? (aiCopy?.voiceoverScript ?? undefined) : undefined,
    accent: era?.accent || "#E04E20",
    outDir,
    browser,
  });

  const caption = aiCopy?.caption ?? fallbackCaption;
  const shorts =
    aiCopy?.shorts ??
    buildFallbackShortsPack({
      title: aiCopy?.headline || title,
      caption,
      eraName: era?.name,
      kind: mode === "narrated" ? "news-reel" : "live-reel",
    });

  const id = await ship({
    kind: mode === "narrated" ? "news-reel" : "live-reel",
    title: aiCopy?.headline || title,
    files: [rendered.cover],
    video: rendered.video,
    caption,
    shorts,
  });

  return { id, mark: () => {} };
}

/* ---------------- main ---------------- */

const FORMATS = {
  news: newsPost,
  "news-reel": newsReelPost,
  "live-reel": liveReelPost,
  "top5-reel": top5ReelPost,
  "custom-reel": customReelPost,
  today: todayPost,
  new: newPost,
  vault: vaultPost,
  era: eraPost,
  reel: reelPost,
};

async function main() {
  const data = await loadSiteData(db);
  if (opt("--demo-new")) {
    const n = Number(opt("--demo-new"));
    data.videos = data.videos.map((v, i) => (i < n ? { ...v, created_at: new Date(now - (i + 1) * 36e5).toISOString() } : v));
  }
  const state = await loadState(db);
  const insights = await loadInsights(db);
  console.log(`GAGAFLIX autopilot · ${today} · slot ${slot} · data: ${data.source} · ${live ? "LIVE" : "dry run"} · insights: ${insights ? "yes" : "none"}`);

  if (slot === "extra" && live && !manualRun && state.lastExtra?.slice(0, 10) === today) {
    console.log("Today's extra post already went out — nothing to do.");
    return;
  }

  const browser = await openBrowser();
  let result = null;
  let promoUsed = false;
  try {
    if (slot === "extra") {
      result = (await todayPost(data, state, browser)) ?? (await newPost(data, state, browser));
      if (!result) {
        // promo rotation; if one format has nothing to show, try the next
        for (let k = 0; k < PROMOS.length && !result; k++) {
          result = await FORMATS[PROMOS[((state.promoIndex || 0) + k) % PROMOS.length]](data, state, browser, insights);
          if (result) state.promoIndex = (state.promoIndex || 0) + k; // advanced below once it went out
        }
        promoUsed = Boolean(result);
      }
    } else {
      const fn = FORMATS[slot];
      if (!fn) throw new Error(`Unknown slot "${slot}" — use top5-reel, live-reel, news-reel, news, extra, today, new, vault, era or reel`);
      result = await fn(data, state, browser, insights);
      // If the morning news slot has 0 breaking news in the last 48h, automatically fall back
      // to an anniversary / vault / era card so the owner ALWAYS has fresh content ready to approve!
      if (!result && slot === "news") {
        console.log("No breaking Gaga news in 48h — falling back to extra/vault card for morning slot.");
        result = (await todayPost(data, state, browser)) ?? (await newPost(data, state, browser));
        if (!result) {
          for (let k = 0; k < PROMOS.length && !result; k++) {
            result = await FORMATS[PROMOS[((state.promoIndex || 0) + k) % PROMOS.length]](data, state, browser, insights);
            if (result) state.promoIndex = (state.promoIndex || 0) + k;
          }
          promoUsed = Boolean(result);
        }
      }
    }
  } finally {
    await browser.close();
  }

  if (!result) {
    console.log(slot === "news" ? "No new Lady Gaga story since the last post — skipping this slot." : "Nothing to post.");
    return;
  }
  // Remember it only when it really went out (or in local test runs without Supabase).
  if (result.id || !db) {
    result.mark();
    state.recentPhotos = [...(state.recentPhotos ?? []), ...pickedNow].slice(-40);
    if (promoUsed) state.promoIndex = (state.promoIndex || 0) + 1;
    if (slot === "extra" && !manualRun) state.lastExtra = now.toISOString();
    await saveState(db, state);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
