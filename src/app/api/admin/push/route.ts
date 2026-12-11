import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { sendAdminPush } from "@/lib/push";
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

export async function POST(request: Request) {
  const supabase = await requireAdmin(request);
  if (!supabase) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  let body: {
    action?: "subscribe" | "test";
    subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  if (body.action === "test") {
    const res = await sendAdminPush(
      {
        title: "GAGAFLIX Admin 🔔",
        body: "Notificações ativadas com sucesso no teu dispositivo!",
        url: "/admin",
        tag: "gagaflix-test",
      },
      supabase,
    );
    return NextResponse.json({ ok: res.sent > 0, ...res });
  }

  const endpoint = body.subscription?.endpoint?.trim();
  const p256dh = body.subscription?.keys?.p256dh?.trim();
  const auth = body.subscription?.keys?.auth?.trim();
  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json({ ok: false, error: "Invalid push subscription" }, { status: 400 });
  }

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      endpoint,
      p256dh,
      auth,
      user_agent: request.headers.get("user-agent")?.slice(0, 200) ?? null,
    },
    { onConflict: "endpoint" },
  );

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const supabase = await requireAdmin(request);
  if (!supabase) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  let endpoint = "";
  try {
    const body = (await request.json()) as { endpoint?: string };
    endpoint = body.endpoint?.trim() ?? "";
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  if (!endpoint) return NextResponse.json({ ok: false, error: "Missing endpoint" }, { status: 400 });

  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
