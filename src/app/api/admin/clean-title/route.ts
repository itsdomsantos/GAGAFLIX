import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { hasSupabase, supabaseAnonKey, supabaseUrl } from "@/lib/supabase";

export const dynamic = "force-dynamic";

interface TitleInput {
  id?: string;
  title: string;
  type?: string;
  event?: string | null;
  date?: string | null;
}

async function requireAdmin(request: Request) {
  if (!hasSupabase) return null;
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await supabase.auth.getUser(token);
  return !error && data.user ? supabase : null;
}

const ACRONYMS = new Map([
  ["artpop", "ARTPOP"],
  ["mayhem", "MAYHEM"],
  ["snl", "SNL"],
  ["vma", "VMA"],
  ["vmas", "VMAs"],
  ["mtv", "MTV"],
  ["hbo", "HBO"],
  ["bbc", "BBC"],
  ["epk", "EPK"],
  ["kiis", "KIIS"],
  ["fm", "FM"],
  ["grammy", "GRAMMY"],
  ["grammys", "GRAMMYs"],
  ["grammy's", "GRAMMYs"],
  ["grammy’s", "GRAMMYs"],
  ["g.u.y.", "G.U.Y."],
  ["a-yo", "A-YO"],
  ["amas", "AMAs"],
  ["emas", "EMAs"],
  ["uk", "UK"],
  ["us", "US"],
  ["usa", "USA"],
  ["iv", "IV"],
  ["iii", "III"],
  ["ii", "II"],
  ["tv", "TV"],
]);

const SMALL = new Set(["a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "from", "by", "as"]);

function fallbackClean(raw: string): string {
  let t = raw.trim().replace(/\s+/g, " ");
  const collab = t.match(/^lady\s+gaga\s*(?:,|&)\s*([^–—\-|:']+?)\s*[-–—]\s*(.+)$/i);
  let feat: string | null = null;
  if (collab && collab[1].trim().length <= 28 && !/\b(moments|interview|live|show|tour)\b/i.test(collab[1])) {
    feat = collab[1].trim();
    t = collab[2].trim();
  } else {
    const stripped = t.replace(/^lady\s+gaga\s*[-–—|:]\s*/i, "");
    if (stripped.length >= 4) t = stripped;
    t = t.replace(/^lady\s+gaga\s+in\s+/i, "").replace(/^lady\s+gaga\s+(live\s+at\b)/i, "$1");
  }
  t = t
    .replace(/\s+#[A-Za-z0-9_]+/g, "")
    .replace(/([A-Za-z0-9])\(/g, "$1 (")
    .replace(/\s*[\(\[]\s*(?:official\s*(?:music\s*|hd\s*|4k\s*)?(?:video|audio|lyric\s*video|visualizer)|hd\s*remaster(?:ed)?|4k\s*remaster(?:ed)?|remastered(?:\s+full\s+concert)?|full\s+show|hd|hq|4k|fhd|1080p|uhd)\s*[\)\]]/gi, "")
    .replace(/\s*[-–—|]\s*(?:4k|hd|fhd|hq|1080p|remastered)\s*$/gi, "")
    .replace(/\s+\b(?:FHD|HD|HQ|1080p|4K)\s*$/g, "")
    .replace(/\s*[-–—|.]\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const letters = t.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 4 && ((letters.match(/[A-Z]/g) || []).length / letters.length) >= 0.65) {
    let idx = 0;
    t = t
      .split(/(\s+|[-–—/()])/)
      .map((tok) => {
        if (/^(\s+|[-–—/()])$/.test(tok) || !tok) return tok;
        const low = tok.toLowerCase();
        if (ACRONYMS.has(low)) {
          idx++;
          return ACRONYMS.get(low)!;
        }
        const first = idx === 0;
        idx++;
        if (!first && SMALL.has(low)) return low;
        return low.charAt(0).toUpperCase() + low.slice(1);
      })
      .join("");
  }

  t = t
    .replace(/\bLive\s+At\s+Grammy['’]s\s+(\d{4})\b/gi, "Live at the $1 GRAMMYs")
    .replace(/\bLive\s+At\b/g, "Live at")
    .replace(/\bGrammy['’]s\b/gi, "GRAMMYs");

  if (feat && !t.toLowerCase().includes(feat.toLowerCase())) {
    t = `${t} (feat. ${feat})`;
  }
  return t.replace(/\s+/g, " ").trim() || raw;
}

async function cleanWithGemini(items: TitleInput[]): Promise<string[] | null> {
  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) return null;

  const prompt = `You are the editorial copy editor for GAGAFLIX, a sleek Netflix-style Lady Gaga video archive.
Rewrite each raw YouTube/archive video title into a clean, short, cinematic English title:
- Remove redundant "Lady Gaga -" or "Lady Gaga:" prefixes (the entire site is Lady Gaga), UNLESS removing it breaks grammar.
- Remove YouTube junk: "(Official Music Video)", "HD", "4K", "FHD", "HQ", "Remastered", "#hashtags", channel names, double spaces.
- Fix ALL CAPS into clean Title Case while preserving official styling: ARTPOP, MAYHEM, GRAMMYs, SNL, MTV VMAs, G.U.Y., A-YO, HBO, BBC, ELLE, IV.
- Preserve collaborators cleanly like "(feat. Bruno Mars)" or "(with Tony Bennett)".
- Format live performances cleanly like: "Abracadabra (Live at the 2026 GRAMMYs)" or "Live at the 2010 GRAMMYs".
- Keep each title concise, accurate, and never invent facts not in the original title.

Return ONLY a JSON array of strings in the EXACT same order and length as the input.

Input:
${JSON.stringify(items.map((x) => ({ title: x.title, type: x.type, date: x.date })))}`;

  for (const model of ["gemini-2.5-flash", "gemini-2.0-flash"]) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
          }),
        },
      );
      if (!res.ok) continue;
      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const rawText = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      const match = rawText.match(/\[[\s\S]*\]/);
      if (!match) continue;
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed) && parsed.length === items.length) {
        return parsed.map((s, i) => (typeof s === "string" && s.trim() ? s.trim() : fallbackClean(items[i].title)));
      }
    } catch {
      /* try next model */
    }
  }
  return null;
}

export async function POST(request: Request) {
  const supabase = await requireAdmin(request);
  if (!supabase) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  let items: TitleInput[] = [];
  try {
    const body = (await request.json()) as { items?: TitleInput[] };
    items = Array.isArray(body.items) ? body.items.slice(0, 40) : [];
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  if (items.length === 0) {
    return NextResponse.json({ ok: false, error: "No titles provided" }, { status: 400 });
  }

  const ai = await cleanWithGemini(items);
  const cleaned = ai ?? items.map((x) => fallbackClean(x.title));

  return NextResponse.json({
    ok: true,
    engine: ai ? "gemini" : "rules",
    results: items.map((x, i) => ({ id: x.id, original: x.title, cleaned: cleaned[i] })),
  });
}
