import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { supabaseUrl } from "@/lib/supabase";

export interface AdminPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

/**
 * Sends a Web Push notification to all subscribed admin devices stored in
 * `public.push_subscriptions`. Gracefully no-ops if VAPID keys or service role
 * key are not configured yet, and automatically prunes expired (404/410) subs.
 */
export async function sendAdminPush(payload: AdminPushPayload): Promise<{ sent: number; failed: number }> {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

  if (!publicKey || !privateKey || !supabaseUrl || !serviceKey) {
    return { sent: 0, failed: 0 };
  }

  webpush.setVapidDetails("mailto:admin@gagaflix.com", publicKey, privateKey);

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: subs, error } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth");
  if (error || !subs || subs.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? "/admin",
    tag: payload.tag ?? "gagaflix-admin",
  });

  let sent = 0;
  let failed = 0;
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
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(s.id);
        }
      }
    }),
  );

  if (expiredIds.length > 0) {
    await db.from("push_subscriptions").delete().in("id", expiredIds);
  }

  return { sent, failed };
}
