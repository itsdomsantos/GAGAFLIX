/**
 * Publishes an explicitly owner-approved item from Supabase `public.social_queue`
 * to Instagram via Meta Graph API (using GitHub Secrets INSTAGRAM_ACCESS_TOKEN + INSTAGRAM_USER_ID).
 *
 * Usage: node --no-warnings automation/social/publish-queue.mjs --id <uuid>
 */
import { adminClient, opt } from "../lib.mjs";
import { instagramConfigured, postCarousel, postImage, postReel } from "./instagram.mjs";

async function main() {
  const id = opt("--id");
  if (!id) throw new Error("Missing --id <queue-uuid>");
  const db = adminClient();
  if (!db) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  if (!instagramConfigured()) throw new Error("INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_USER_ID are required");

  const { data: item, error } = await db.from("social_queue").select("*").eq("id", id).single();
  if (error || !item) throw new Error(`Queue item not found: ${error?.message ?? id}`);
  if (item.status === "published") {
    console.log(`Item ${id} is already published (${item.ig_media_id}).`);
    return;
  }
  if (item.status !== "approved") {
    throw new Error(`Refusing to publish item ${id}: status is "${item.status}" (must be "approved" by owner).`);
  }

  try {
    let igId;
    if (item.media_type === "video") {
      igId = await postReel(item.media_url, item.caption, item.source_url || undefined);
    } else if (item.media_type === "carousel") {
      const urls = JSON.parse(item.media_url);
      if (!Array.isArray(urls) || !urls.length) throw new Error("Invalid carousel media_url JSON");
      igId = urls.length === 1 ? await postImage(urls[0], item.caption) : await postCarousel(urls, item.caption);
    } else {
      igId = await postImage(item.media_url, item.caption);
    }

    await db
      .from("social_queue")
      .update({
        status: "published",
        ig_media_id: igId,
        error: null,
        published_at: new Date().toISOString(),
      })
      .eq("id", id);

    console.log(`✓ Published queue item ${id} to Instagram (${igId})`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.from("social_queue").update({ error: msg }).eq("id", id);
    throw err;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
