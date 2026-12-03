import type { TimelineMoment, VideoType } from "./types";

/**
 * Suggestions for the video inbox: a type from title keywords and an era
 * from the title (era names) or, failing that, the date. Pure functions with
 * type-only imports, so the GitHub Action scripts (plain Node) can import this
 * file directly too. These are only suggestions — you confirm them in
 * /admin/inbox before anything goes public.
 */

const TYPE_RULES: [VideoType, RegExp][] = [
  // Order matters: the first match wins.
  ["mv", /official (music )?video|\(official|music video|lyric video|visualizer|\bmv\b/i],
  ["doc", /behind the scenes|documentary|making of|\bbts\b|trailer|teaser|featurette|five foot two|gaga chromatica ball|rehearsal/i],
  ["fashion", /vogue|met gala|red carpet|fashion|beauty|make-?up|\bgrwm\b|\blooks?\b|\boutfit|haus labs|runway/i],
  ["interview", /interview|\btalks?\b|reveals|explains|discuss|q ?& ?a|questions|podcast|conversation|in studio|reacts|press conference|\bon (her|the|why|how|being)\b/i],
  ["live", /\blive\b|performs?|performance|concert|tour|halftime|festival|coachella|\bsnl\b|saturday night live|grammys?|oscars?|vmas?|awards|acoustic|tiny desk|session|medley/i],
];

/** Best-guess video type from a title (null when nothing matches). */
export function suggestType(title: string): VideoType | null {
  for (const [type, re] of TYPE_RULES) if (re.test(title)) return type;
  return null;
}

export interface EraLike {
  slug: string;
  name: string;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Suggested era:
 *  1. an era whose name appears in the title ("Chromatica Ball…" → chromatica),
 *     longest name first so "The Fame Monster" beats "The Fame";
 *  2. otherwise the era of the latest timeline moment on or before the date.
 */
export function suggestEra(
  title: string,
  date: string | null,
  eras: EraLike[],
  moments: Pick<TimelineMoment, "date" | "era_slug">[],
): string | null {
  const t = ` ${norm(title)} `;
  const byLength = [...eras].sort((a, b) => b.name.length - a.name.length);
  for (const era of byLength) {
    // "Joker: Folie à Deux" → also match plain "Joker"
    const names = [era.name, era.name.split(":")[0]].map(norm).filter((n) => n.length >= 4);
    if (names.some((n) => t.includes(` ${n} `))) return era.slug;
  }
  if (!date) return null;
  const day = date.slice(0, 10);
  const before = moments
    .filter((m) => m.era_slug && m.date <= day)
    .sort((a, b) => b.date.localeCompare(a.date));
  return before[0]?.era_slug ?? null;
}

/** True when a title is about Lady Gaga. */
export function mentionsGaga(title: string): boolean {
  return /\bgaga\b/i.test(title);
}

/** Obvious non-catalog noise: reactions, covers, karaoke, edits, AI fakes, unboxing, tutorials. */
const JUNK_VIDEO_RE =
  /\b(reacts? to|reaction|first time hearing|vocal coach|cover by|piano cover|guitar cover|drum cover|violin cover|karaoke|instrumental version|slowed|reverb|sped up|nightcore|8d audio|ai cover|fan edit|tiktok edit|shorts compilation|makeup tutorial|get ready with me|unboxing|haul|ranking every|tier list|parody|spoof|mashup|remix by|type beat)\b/i;

/** Returns a reason string when a video is clearly irrelevant for GAGAFLIX, else null. */
export function junkVideoReason(title: string): string | null {
  if (!mentionsGaga(title)) return "does not mention Gaga";
  const m = title.match(JUNK_VIDEO_RE);
  return m ? `filtered keyword: ${m[0].toLowerCase()}` : null;
}

/** Normalized key used to detect duplicate videos across videos & video_inbox. */
export function normalizeTitleKey(title: string): string {
  return norm(title)
    .replace(/\b(official|video|hd|4k|uhd|hq|full|uncut|version|audio|remastered|live)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
}

const DUP_STOP = new Set(
  "lady gaga official music video live performance full show concert uncut hd 1080p 720p 4k uhd hq remastered audio version clip footage the and for with from at in on of to a an by ft feat featuring part pt".split(
    " ",
  ),
);

const EVENT_ANCHORS = [
  "oscars",
  "academy awards",
  "grammys",
  "grammy",
  "super bowl",
  "coachella",
  "vmas",
  "vma",
  "snl",
  "saturday night live",
  "met gala",
  "glastonbury",
  "copacabana",
  "tudum",
  "chromatica ball",
  "mayhem ball",
  "monster ball",
  "born this way ball",
  "artrave",
  "joanne world tour",
  "enigma",
  "oprah",
  "ellen",
  "fallon",
  "kimmel",
  "colbert",
  "howard stern",
  "tiny desk",
  "bafta",
  "golden globes",
  "venice",
  "cannes",
];

function extractYear(text: string, date?: string | null): string | null {
  const m = text.match(/\b(199\d|20[0-3]\d)\b/);
  if (m) return m[1];
  const d = date?.match(/\b(199\d|20[0-3]\d)\b/);
  return d ? d[1] : null;
}

function contentTokens(title: string): Set<string> {
  return new Set(
    norm(title)
      .split(" ")
      .filter((w) => w.length >= 3 && !DUP_STOP.has(w) && !/^(199\d|20[0-3]\d)$/.test(w)),
  );
}

function findAnchor(title: string): string | null {
  const n = ` ${norm(title)} `;
  for (const a of EVENT_ANCHORS) {
    if (n.includes(` ${a} `)) return a;
  }
  return null;
}

export interface VideoFingerprint {
  title: string;
  key: string;
  tokens: Set<string>;
  year: string | null;
  anchor: string | null;
}

export function buildVideoFingerprint(title: string, date?: string | null): VideoFingerprint {
  return {
    title,
    key: normalizeTitleKey(title),
    tokens: contentTokens(title),
    year: extractYear(title, date),
    anchor: findAnchor(title),
  };
}

/**
 * Semantic / fuzzy duplicate check: detects re-uploads of the same performance,
 * music video, or interview even when words are reordered or tagged differently
 * (e.g. "Oscars 2015 Bad Romance HD" vs "Lady Gaga - Bad Romance (Live at Oscars 2015)").
 */
export function findLikelyDuplicate(
  candidate: VideoFingerprint,
  existing: VideoFingerprint[],
): VideoFingerprint | null {
  for (const ex of existing) {
    // 1. Exact normalized key match
    if (candidate.key.length > 8 && candidate.key === ex.key) return ex;

    // Different explicit years (e.g. Grammys 2015 vs Grammys 2025) are distinct events
    if (candidate.year && ex.year && candidate.year !== ex.year) continue;

    // Compute meaningful token overlap
    const minSize = Math.min(candidate.tokens.size, ex.tokens.size);
    if (minSize === 0) continue;
    let shared = 0;
    for (const t of candidate.tokens) if (ex.tokens.has(t)) shared++;
    const containment = shared / minSize;
    const union = candidate.tokens.size + ex.tokens.size - shared;
    const jaccard = shared / union;

    // 2. High content overlap (same song/performance with reordered words or extra tags)
    if (shared >= 2 && (containment >= 0.78 || jaccard >= 0.62)) return ex;

    // 3. Same named event/tour + same year + at least 1 shared song/topic token
    if (candidate.anchor && candidate.anchor === ex.anchor && candidate.year && candidate.year === ex.year && shared >= 2) {
      return ex;
    }
  }
  return null;
}
