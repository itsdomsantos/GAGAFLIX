import { NextResponse } from "next/server";
import { sendAdminPush } from "@/lib/push";
import { getServerClient, hasSupabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const recentReports = new Map<string, number>();

/**
 * Public fan-submitted broken-video report.
 * Calls the SECURITY DEFINER RPC `report_broken_video(p_video_id)` which ONLY
 * flags `unavailable_since = now(), unavailable_reason = 'fan_report'` if not
 * already flagged. Rate-limited per IP + videoId to prevent abuse.
 */
export async function POST(request: Request) {
  if (!hasSupabase) {
    return NextResponse.json({ ok: false, error: "Database unavailable" }, { status: 503 });
  }

  let videoId = "";
  try {
    const body = (await request.json()) as { videoId?: string };
    videoId = typeof body.videoId === "string" ? body.videoId.trim() : "";
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }

  if (!/^[0-9a-f-]{36}$/i.test(videoId)) {
    return NextResponse.json({ ok: false, error: "Invalid video id" }, { status: 400 });
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const key = `${ip}:${videoId}`;
  const now = Date.now();
  const prev = recentReports.get(key) ?? 0;
  if (now - prev < 60_000) {
    return NextResponse.json({ ok: true, alreadyReported: true });
  }
  recentReports.set(key, now);
  if (recentReports.size > 500) {
    for (const [k, ts] of recentReports) {
      if (now - ts > 300_000) recentReports.delete(k);
    }
  }

  const { data, error } = await getServerClient().rpc("report_broken_video", {
    p_video_id: videoId,
  });

  if (error) {
    console.error("[report-video]", error.message);
    return NextResponse.json({ ok: false, error: "Could not submit report" }, { status: 500 });
  }

  if (data) {
    await sendAdminPush({
      title: "🚨 Vídeo partido reportado",
      body: "Um visitante reportou um vídeo que não está a funcionar. Clica para rever.",
      url: "/admin/alerts",
      tag: `broken-${videoId}`,
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true, flagged: Boolean(data) });
}
