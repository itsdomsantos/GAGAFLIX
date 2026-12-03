import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { buildVideoFingerprint, findLikelyDuplicate, junkVideoReason } from "@/lib/classify";
import { resolveModel } from "@/lib/gemini";
import { hasSupabase, supabaseAnonKey, supabaseUrl } from "@/lib/supabase";

export const dynamic = "force-dynamic";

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

/**
 * POST /api/admin/inbox-filter
 * Cleans pending video_inbox rows by rejecting:
 *  1) duplicates already in `videos` or repeated inside `video_inbox`
 *  2) obvious junk (reactions, covers, karaoke, fan edits, AI covers)
 *  3) low-relevance videos flagged by Gemini AI (when GEMINI_API_KEY is configured)
 */
export async function POST(request: Request) {
  const supabase = await requireAdmin(request);
  if (!supabase) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });

  const [{ data: pending, error: pErr }, { data: existing }] = await Promise.all([
    supabase.from("video_inbox").select("id,title,url,channel_name,published_at").eq("status", "pending").limit(200),
    supabase.from("videos").select("title,url,date"),
  ]);
  if (pErr) return NextResponse.json({ ok: false, error: pErr.message }, { status: 500 });

  const seenUrls = new Set((existing ?? []).map((v) => v.url.trim().toLowerCase()));
  const knownFingerprints = (existing ?? []).map((v) => buildVideoFingerprint(v.title, v.date));

  const dupIds: string[] = [];
  const junkIds: string[] = [];
  const candidates: { id: string; title: string; channel_name: string | null }[] = [];

  for (const item of pending ?? []) {
    const u = item.url.trim().toLowerCase();
    const fp = buildVideoFingerprint(item.title, item.published_at);
    if (seenUrls.has(u) || findLikelyDuplicate(fp, knownFingerprints)) {
      dupIds.push(item.id);
      continue;
    }
    if (junkVideoReason(item.title)) {
      junkIds.push(item.id);
      continue;
    }
    seenUrls.add(u);
    knownFingerprints.push(fp);
    candidates.push({ id: item.id, title: item.title, channel_name: item.channel_name });
  }

  // Optional Gemini AI relevance filter on up to 60 remaining candidates
  const aiRejectIds: string[] = [];
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && candidates.length > 0) {
    try {
      const batch = candidates.slice(0, 60);
      const model = (await resolveModel(apiKey)) ?? "gemini-2.5-flash";
      const prompt =
        "You curate GAGAFLIX, an official-quality Lady Gaga video archive (music videos, live performances, interviews, fashion, documentaries). " +
        "Return a JSON array of IDs from the list below that should be REJECTED because they are fan reactions, covers, clickbait, gossip spam, shorts fluff, low-effort edits, or not genuinely featuring Lady Gaga. " +
        "Respond with ONLY a valid JSON array of string IDs (e.g. [\"id1\"]).\n\n" +
        JSON.stringify(batch);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const raw = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "[]";
        const match = raw.match(/\[[\s\S]*\]/);
        if (match) {
          const parsed = JSON.parse(match[0]) as string[];
          const validIds = new Set(batch.map((b) => b.id));
          for (const id of parsed) if (validIds.has(id)) aiRejectIds.push(id);
        }
      }
    } catch {
      // Keep deterministic duplicate + keyword filtering even if AI call fails
    }
  }

  const allReject = [...new Set([...dupIds, ...junkIds, ...aiRejectIds])];
  if (allReject.length > 0) {
    await supabase
      .from("video_inbox")
      .update({ status: "rejected", reviewed_at: new Date().toISOString() })
      .in("id", allReject);
  }

  return NextResponse.json({
    ok: true,
    checked: (pending ?? []).length,
    rejectedDuplicates: dupIds.length,
    rejectedJunk: junkIds.length,
    rejectedAI: aiRejectIds.length,
    kept: (pending ?? []).length - allReject.length,
  });
}
