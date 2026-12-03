import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { dispatchPublishQueue, hasGithubToken } from "@/lib/github";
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

async function waitContainer(id: string, token: string) {
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    const sRes = await fetch(
      `https://graph.facebook.com/v21.0/${id}?fields=status_code&access_token=${encodeURIComponent(token)}`,
    );
    const sJson = (await sRes.json()) as { status_code?: string };
    if (sJson.status_code === "FINISHED") return;
    if (sJson.status_code === "ERROR") throw new Error("Instagram rejected the media during processing");
  }
}

/** Publishes an approved Reel, Image, or Carousel directly via Meta Graph API when IG env vars are on Vercel. */
async function publishDirectToInstagram(item: { media_url: string; media_type: string; caption: string; source_url?: string | null }) {
  const igUserId = process.env.IG_USER_ID || process.env.INSTAGRAM_USER_ID || process.env.INSTAGRAM_ACCOUNT_ID;
  const token = process.env.IG_ACCESS_TOKEN || process.env.INSTAGRAM_ACCESS_TOKEN;
  if (!igUserId || !token) return null;

  let creationId: string;

  if (item.media_type === "carousel") {
    const urls = JSON.parse(item.media_url) as string[];
    const childIds: string[] = [];
    for (const url of urls) {
      const r = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
        method: "POST",
        body: new URLSearchParams({ image_url: url, is_carousel_item: "true", access_token: token }),
      });
      const j = (await r.json()) as { id?: string; error?: { message?: string } };
      if (!r.ok || !j.id) throw new Error(j.error?.message ?? "Carousel slide creation failed");
      childIds.push(j.id);
    }
    const cRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
      method: "POST",
      body: new URLSearchParams({
        media_type: "CAROUSEL",
        children: childIds.join(","),
        caption: item.caption,
        access_token: token,
      }),
    });
    const cJson = (await cRes.json()) as { id?: string; error?: { message?: string } };
    if (!cRes.ok || !cJson.id) throw new Error(cJson.error?.message ?? "Carousel container creation failed");
    creationId = cJson.id;
  } else {
    const isVideo = item.media_type === "video";
    const createParams = new URLSearchParams({
      caption: item.caption,
      access_token: token,
      ...(isVideo
        ? { media_type: "REELS", video_url: item.media_url, ...(item.source_url ? { cover_url: item.source_url } : {}) }
        : { image_url: item.media_url }),
    });
    const cRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
      method: "POST",
      body: createParams,
    });
    const cJson = (await cRes.json()) as { id?: string; error?: { message?: string } };
    if (!cRes.ok || !cJson.id) throw new Error(cJson.error?.message ?? "Meta media container creation failed");
    if (isVideo) await waitContainer(cJson.id, token);
    creationId = cJson.id;
  }

  const pRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media_publish`, {
    method: "POST",
    body: new URLSearchParams({ creation_id: creationId, access_token: token }),
  });
  const pJson = (await pRes.json()) as { id?: string; error?: { message?: string } };
  if (!pRes.ok || !pJson.id) throw new Error(pJson.error?.message ?? "Meta media_publish failed");
  return { published: true, igMediaId: pJson.id };
}

export async function GET(request: Request) {
  const supabase = await requireAdmin(request);
  if (!supabase) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const [queueRes, settingsRes] = await Promise.all([
    supabase.from("social_queue").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("site_settings").select("key,value").in("key", ["youtube_shorts_packs", "instagram_insights"]),
  ]);
  if (queueRes.error) return NextResponse.json({ ok: false, error: queueRes.error.message }, { status: 500 });
  const settingsMap = Object.fromEntries((settingsRes.data ?? []).map((r) => [r.key, r.value]));
  return NextResponse.json({
    ok: true,
    items: queueRes.data ?? [],
    shortsPacks: settingsMap.youtube_shorts_packs ?? {},
    insights: settingsMap.instagram_insights ?? null,
  });
}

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
    const direct = await publishDirectToInstagram({
      media_url: item.media_url,
      media_type: item.media_type,
      caption: finalCaption,
      source_url: item.source_url,
    });

    if (direct?.published) {
      await supabase
        .from("social_queue")
        .update({
          caption: finalCaption,
          status: "published",
          ig_media_id: direct.igMediaId,
          error: null,
          reviewed_at: new Date().toISOString(),
          published_at: new Date().toISOString(),
        })
        .eq("id", body.id);
      return NextResponse.json({ ok: true, published: true, igMediaId: direct.igMediaId });
    }

    // Mark approved first so GitHub Action publisher is authorized to post it
    await supabase
      .from("social_queue")
      .update({
        caption: finalCaption,
        status: "approved",
        error: null,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", body.id);

    if (hasGithubToken()) {
      await dispatchPublishQueue(body.id);
      return NextResponse.json({
        ok: true,
        published: false,
        note: "Autorizado! GitHub Actions está a publicar no @gagaflixofficial (~15s) ✓",
      });
    }

    return NextResponse.json({
      ok: true,
      published: false,
      note: "Autorizado na fila (configura INSTAGRAM_ACCESS_TOKEN ou GITHUB_DISPATCH_TOKEN para publicar automaticamente).",
    });
  } catch (err) {
    const msg = (err as Error).message;
    await supabase.from("social_queue").update({ error: msg }).eq("id", body.id);
    return NextResponse.json({ ok: false, error: msg }, { status: 502 });
  }
}
