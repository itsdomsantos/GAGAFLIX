import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { supabaseUrl } from "@/lib/supabase";

export interface AdminPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface AdminPushResult {
  sent: number;
  failed: number;
  reason?: string;
}

/**
 * Sends a Web Push notification to all subscribed admin devices stored in
 * `public.push_subscriptions`. Uses `clientOverride` (authenticated admin
 * client) when provided, otherwise falls back to `SUPABASE_SERVICE_ROLE_KEY`.
 * Auto-prunes expired (404/410) subscriptions.
 */
export async function sendAdminPush(
  payload: AdminPushPayload,
  clientOverride?: SupabaseClient,
): Promise<AdminPushResult> {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

  if (!publicKey || !privateKey) {
    return { sent: 0, failed: 0, reason: "Faltam as chaves VAPID no Vercel." };
  }

  let db: SupabaseClient | null = clientOverride ?? null;
  if (!db) {
    if (!supabaseUrl || !serviceKey) {
      return { sent: 0, failed: 0, reason: "Falta SUPABASE_SERVICE_ROLE_KEY no Vercel." };
    }
    db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  webpush.setVapidDetails("mailto:admin@gagaflix.com", publicKey, privateKey);

  const { data: subs, error } = await db
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth");
  if (error) {
    return { sent: 0, failed: 0, reason: `Erro Supabase: ${error.message}` };
  }
  if (!subs || subs.length === 0) {
    return { sent: 0, failed: 0, reason: "Nenhum dispositivo subscrito." };
  }

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? "/admin",
    tag: payload.tag ?? "gagaflix-admin",
  });

  let sent = 0;
  let failed = 0;
  let lastError = "";
  const expiredIds: string[] = [];

  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: s.endpoint,
            keys: { p256dh: s.p256dh, auth: s.auth },
          },
          body,
        );
        sent++;
      } catch (err: unknown) {
        failed++;
        const e = err as { statusCode?: number; body?: string; message?: string };
        lastError = e?.body || e?.message || `HTTP ${e?.statusCode ?? "error"}`;
        if (e?.statusCode === 404 || e?.statusCode === 410) {
          expiredIds.push(s.id);
        }
      }
    }),
  );

  if (expiredIds.length > 0) {
    await db.from("push_subscriptions").delete().in("id", expiredIds);
  }

  return { sent, failed, reason: sent === 0 && lastError ? lastError : undefined };
}
