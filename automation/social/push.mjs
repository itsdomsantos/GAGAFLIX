import webpush from "web-push";

/**
 * Sends a Web Push notification from GitHub Actions automation scripts to all
 * subscribed admin devices in Supabase `public.push_subscriptions`.
 * Gracefully no-ops if VAPID keys are not configured in GitHub Secrets.
 */
export async function sendAdminPushFromWorker(db, { title, body, url = "/admin", tag = "gagaflix-admin" }) {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  if (!db || !publicKey || !privateKey) return;

  try {
    webpush.setVapidDetails("mailto:admin@gagaflix.com", publicKey, privateKey);
    const { data: subs, error } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth");
    if (error || !subs || !subs.length) return;

    const payload = JSON.stringify({ title, body, url, tag });
    const expired = [];

    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
          );
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) expired.push(s.id);
        }
      }),
    );

    if (expired.length) {
      await db.from("push_subscriptions").delete().in("id", expired);
    }
    console.log(`✓ Sent admin push notification to ${subs.length - expired.length} device(s)`);
  } catch (err) {
    console.warn(`⚠ Admin push skipped: ${err.message}`);
  }
}
