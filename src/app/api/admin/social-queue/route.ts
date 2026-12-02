import { NextResponse } from "next/server";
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

/** Publishes an approved Reel or Image to Instagram via Meta Graph API when IG env vars are configured. */
async function publishToInstagram(item: { media_url: string; media_type: string; caption: string }) {
  const igUserId = process.env.IG_USER_ID || process.env.INSTAGRAM_ACCOUNT_ID;
  const token = process.env.IG_ACCESS_TOKEN || process.env.INSTAGRAM_ACCESS_TOKEN;
  if (!igUserId || !token) {
    return { published: false, note: "Approved in queue (set IG_USER_ID & IG_ACCESS_TOKEN in Vercel to auto-publish on click)." };
  }

  const isVideo = item.media_type === "video";
  const createParams = new URLSearchParams({
    caption: item.caption,
    access_token: token,
    ...(isVideo
      ? { media_type: "REELS", video_url: item.media_url }
      : { image_url: item.media_url }),
  });

  const cRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
    method: "POST",
    body: createParams,
  });
  const cJson = (await cRes.json()) as { id?: string; error?: { message?: string } };
  if (!cRes.ok || !cJson.id) {
    throw new Error(cJson.error?.message ?? "Meta media container creation failed");
  }

  // Wait briefly for video processing if Reel
  if (isVideo) {
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      const sRes = await fetch(
        `https://graph.facebook.com/v21.0/${cJson.id}?fields=status_code&access_token=${encodeURIComponent(token)}`,
      );
      const sJson = (await sRes.json()) as { status_code?: string };
      if (sJson.status_code === "FINISHED") break;
      if (sJson.status_code === "ERROR") throw new Error("Instagram rejected the video during processing");
    }
  }

  const pRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media_publish`, {
    method: "POST",
    body: new URLSearchParams({ creation_id: cJson.id, access_token: token }),
  });
  const pJson = (await pRes.json()) as { id?: string; error?: { message?: string } };
  if (!pRes.ok || !pJson.id) {
    throw new Error(pJson.error?.message ?? "Meta media_publish failed");
  }
  return { published: true, igMediaId: pJson.id };
}

export async function GET(request: Request) {
  const supabase = await requireAdmin(request);
  if (!supabase) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const { data, error } = await supabase
    .from("social_queue")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, items: data ?? [] });
}

/**
 * POST /api/admin/social-queue
 * Actions:
 *  - { action: "authorize", id, caption? } -> approves & publishes to Instagram
 *  - { action: "reject", id } -> marks rejected
 */
export async function POST(request: Request) {
  const supabase = await requireAdmin(request);
  if (!supabase) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as {
    action?: "authorize" | "reject";
    id?: string;
    caption?: string;
  };
  if (!body.id || !body.action) {
    return NextResponse.json({ ok: false, error: "missing id or action" }, { status: 400 });
  }

  if (body.action === "reject") {
    const { error } = await supabase
      .from("social_queue")
      .update({ status: "rejected", reviewed_at: new Date().toISOString() })
      .eq("id", body.id);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  const { data: item, error: fetchErr } = await supabase
    .from("social_queue")
    .select("*")
    .eq("id", body.id)
    .single();
  if (fetchErr || !item) return NextResponse.json({ ok: false, error: "item not found" }, { status: 404 });

  const finalCaption = body.caption !== undefined ? body.caption : item.caption;
  try {
    const result = await publishToInstagram({
      media_url: item.media_url,
      media_type: item.media_type,
      caption: finalCaption,
    });
    await supabase
      .from("social_queue")
      .update({
        caption: finalCaption,
        status: result.published ? "published" : "approved",
        ig_media_id: result.igMediaId ?? null,
        error: null,
        reviewed_at: new Date().toISOString(),
        published_at: result.published ? new Date().toISOString() : null,
      })
      .eq("id", body.id);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg = (err as Error).message;
    await supabase.from("social_queue").update({ error: msg }).eq("id", body.id);
    return NextResponse.json({ ok: false, error: msg }, { status: 502 });
  }
}
