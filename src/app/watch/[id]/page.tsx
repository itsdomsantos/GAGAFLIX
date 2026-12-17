import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import EraTheme from "@/components/EraTheme";
import Row from "@/components/Row";
import WatchStage, { type SetlistNavItem } from "@/components/WatchStage";
import { getEras, getSetlist, getTour, getVideo, getVideos } from "@/lib/data";
import { hasSupabase } from "@/lib/supabase";
import { heroThumbnail, parseSource } from "@/lib/player";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { VIDEO_TYPE_LABELS, type Era, type Video } from "@/lib/types";

export const revalidate = 86400;

const loadVideo = cache(getVideo);
const loadEras = cache(getEras);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEED_ID_RE = /^[a-z0-9-]{2,64}$/i;

function isValidVideoId(id: string): boolean {
  return hasSupabase ? UUID_RE.test(id) : UUID_RE.test(id) || SEED_ID_RE.test(id);
}

/** One plain sentence built only from the catalogue's own fields. */
function describe(video: Video, era: Era | null): string {
  // Skip an event that only repeats the type ("Official Music Video" on a music video).
  const event = video.event && !/^official (music )?video$/i.test(video.event.trim()) ? video.event : null;
  const bits = [VIDEO_TYPE_LABELS[video.type].replace(/s$/, ""), event, era ? `${era.name} era` : null, video.date?.slice(0, 4)];
  return `Lady Gaga — ${video.title}. ${bits.filter(Boolean).join(" · ")}. Watch it on GAGAFLIX, the Lady Gaga fan archive.`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!isValidVideoId(id)) return { title: "Video not found" };
  const [video, eras] = await Promise.all([loadVideo(id), loadEras()]);
  if (!video) return { title: "Video not found" };
  const era = eras.find((e) => e.slug === video.era_slug) ?? null;
  const description = describe(video, era);
  const image = heroThumbnail(video);
  return {
    title: `${video.title} — Lady Gaga`,
    description,
    alternates: { canonical: `/watch/${video.id}` },
    openGraph: {
      type: "video.other",
      title: `${video.title} — Lady Gaga`,
      description,
      url: `/watch/${video.id}`,
      images: image ? [{ url: image, alt: video.title }] : undefined,
    },
    twitter: { card: "summary_large_image", title: video.title, description },
  };
}

/** schema.org VideoObject — lets Google show the page in video results. */
function videoJsonLd(video: Video, era: Era | null) {
  const src = parseSource(video.url);
  const embedUrl =
    src.kind === "youtube"
      ? `https://www.youtube.com/embed/${src.id}`
      : src.kind === "vimeo"
        ? `https://player.vimeo.com/video/${src.id}`
        : src.kind === "dailymotion"
          ? `https://www.dailymotion.com/embed/video/${src.id}`
          : undefined;
  const thumb = heroThumbnail(video);
  const json = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: `${video.title} — Lady Gaga`,
    description: describe(video, era),
    thumbnailUrl: thumb ? [thumb.startsWith("/") ? `${SITE_URL}${thumb}` : thumb] : undefined,
    uploadDate: video.date ?? video.created_at?.slice(0, 10),
    url: `${SITE_URL}/watch/${video.id}`,
    embedUrl,
    contentUrl: src.kind === "file" ? video.url : undefined,
    genre: VIDEO_TYPE_LABELS[video.type],
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
  };
  // "<" escaped so a title can never close the script tag.
  return JSON.stringify(json).replace(/</g, "\\u003c");
}

export default async function WatchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isValidVideoId(id)) notFound();
  const [video, videos, eras] = await Promise.all([
    loadVideo(id),
    getVideos(),
    loadEras(),
  ]);
  if (!video) notFound();

  const era = video.era_slug ? eras.find((e) => e.slug === video.era_slug) ?? null : null;
  const accents = Object.fromEntries(eras.map((e) => [e.slug, e.accent]));

  // If this video belongs to a Tour, load its setlist so viewers get Prev/Next continuity!
  const tour = video.tour_slug ? await getTour(video.tour_slug) : null;
  let prevSong: SetlistNavItem | null = null;
  let nextSong: SetlistNavItem | null = null;
  if (tour) {
    const setlist = await getSetlist(tour.slug);
    const playable = setlist.filter((s): s is typeof s & { video_id: string } => Boolean(s.video_id));
    const idx = playable.findIndex((s) => s.video_id === video.id);
    if (idx > 0) {
      prevSong = {
        song: playable[idx - 1].song,
        position: playable[idx - 1].position,
        videoId: playable[idx - 1].video_id,
      };
    }
    if (idx >= 0 && idx < playable.length - 1) {
      nextSong = {
        song: playable[idx + 1].song,
        position: playable[idx + 1].position,
        videoId: playable[idx + 1].video_id,
      };
    }
  }

  const related = videos
    .filter(
      (v) =>
        v.id !== video.id &&
        (v.era_slug === video.era_slug || v.type === video.type),
    )
    .slice(0, 12);

  return (
    <div className="pb-16 pt-20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: videoJsonLd(video, era) }}
      />
      {(tour || era) && <EraTheme accent={tour?.accent ?? era!.accent} />}

      <WatchStage
        video={video}
        era={era}
        tour={tour}
        prevSong={prevSong}
        nextSong={nextSong}
      />

      <Row title="You'll also love" videos={related} accents={accents} />
    </div>
  );
}
