import { NextResponse } from "next/server";
import { youtubeId } from "@/lib/player";
import { getServerClient, hasSupabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

async function requireAdmin(request: Request) {
  if (!hasSupabase) return null;
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const supabase = getServerClient();
  const { data, error } = await supabase.auth.getUser(token);
  return !error && data.user ? supabase : null;
}

/** Probes YouTube thumbnail variants in descending quality and rejects tiny/grey placeholders. */
async function bestYoutubeCover(url: string): Promise<string | null> {
  const id = youtubeId(url);
  if (!id) return null;
  const candidates = [
    `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${id}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  ];
  for (const cand of candidates) {
    try {
      const res = await fetch(cand, { method: "HEAD", signal: AbortSignal.timeout(4000) });
      const len = Number(res.headers.get("content-length") ?? "0");
      if (res.ok && len > 12_000) return cand;
    } catch {
      continue;
    }
  }
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/**
 * POST /api/admin/auto-cover
 * - With { url }: returns { ok: true, cover } with the highest-res available HD thumbnail.
 * - With { backfill: true }: upgrades up to 50 catalog videos missing an HD poster_url.
 */
export async function POST(request: Request) {
  const supabase = await requireAdmin(request);
  if (!supabase) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { url?: string; backfill?: boolean };
  if (body.url) {
    const cover = await bestYoutubeCover(body.url);
    return NextResponse.json({ ok: true, cover });
  }

  if (body.backfill) {
    const { data: vids } = await supabase
      .from("videos")
      .select("id,url,poster_url,thumbnail_url")
      .is("poster_url", null)
      .limit(50);

    let updated = 0;
    for (const v of vids ?? []) {
      const hd = await bestYoutubeCover(v.url);
      if (hd && hd !== v.thumbnail_url) {
        await supabase.from("videos").update({ poster_url: hd, thumbnail_url: hd }).eq("id", v.id);
        updated++;
      }
    }
    return NextResponse.json({ ok: true, checked: (vids ?? []).length, updated });
  }

  return NextResponse.json({ ok: false, error: "provide url or backfill" }, { status: 400 });
}
