import Link from "next/link";
import Scroller from "@/components/Scroller";
import { getEras, getTimeline, getVideos } from "@/lib/data";
import { autoThumbnail } from "@/lib/player";
import type { Video } from "@/lib/types";

export const revalidate = 21600;

export const metadata = {
  title: "Timeline",
  description: "2008 → today. Explore Lady Gaga's career milestone by milestone with linked live performances and music videos.",
};

const monthNames = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function formatDate(iso: string) {
  const [y, m] = iso.split("-");
  const month = monthNames[Number(m) - 1] ?? "";
  return `${month} ${y}`;
}

export default async function TimelinePage() {
  const [moments, eras, videos] = await Promise.all([getTimeline(), getEras(), getVideos()]);
  const eraMap = new Map(eras.map((e) => [e.slug, e]));
  const accentOf = (slug: string | null) =>
    (slug && eraMap.get(slug)?.accent) || "var(--accent)";

  // Track which eras appear in the timeline so we can render sticky Era jump pills
  const firstMomentForEra = new Map<string, string>();
  for (const m of moments) {
    if (m.era_slug && !firstMomentForEra.has(m.era_slug)) {
      firstMomentForEra.set(m.era_slug, m.id);
    }
  }
  const jumpEras = eras.filter((e) => firstMomentForEra.has(e.slug));

  // Match up to 2 relevant videos per milestone (same era + matching year or title keywords)
  function relatedForMoment(eraSlug: string | null, date: string, title: string): Video[] {
    if (!eraSlug) return [];
    const year = date.slice(0, 4);
    const words = title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !["lady", "gaga", "releases", "debuts", "performs", "first"].includes(w));
    const eraVids = videos.filter((v) => v.era_slug === eraSlug);
    if (eraVids.length === 0) return [];

    const scored = eraVids.map((v) => {
      let score = 0;
      const hay = `${v.title} ${v.event ?? ""}`.toLowerCase();
      for (const w of words) {
        if (hay.includes(w)) score += 3;
      }
      if (v.date?.startsWith(year)) score += 2;
      if (v.featured || v.is_hero) score += 1;
      return { v, score };
    });

    return scored
      .filter((x) => x.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((x) => x.v);
  }

  return (
    <div className="mx-auto max-w-4xl px-4 pb-20 pt-28 sm:px-6">
      <h1 className="font-display text-5xl chrome-text sm:text-6xl">Timeline</h1>
      <p className="mt-3 text-muted">2008 → today. The story, milestone by milestone.</p>

      {/* Sticky Era jump pills with scroll arrows */}
      {jumpEras.length > 1 && (
        <div className="sticky top-16 z-20 -mx-4 mt-6 border-y border-line/60 bg-bg/90 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6">
          <Scroller className="flex gap-2 overflow-x-auto no-scrollbar">
            {jumpEras.map((era) => (
              <a
                key={era.slug}
                href={`#era-${era.slug}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface/80 px-3 py-1 text-xs font-medium text-muted transition-colors hover:border-accent hover:text-text"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: era.accent }}
                />
                {era.name}
              </a>
            ))}
          </Scroller>
        </div>
      )}

      <ol className="relative mt-12 border-l border-line pl-8">
        {moments.map((m) => {
          const accent = accentOf(m.era_slug);
          const era = m.era_slug ? eraMap.get(m.era_slug) : null;
          const isEraAnchor = m.era_slug && firstMomentForEra.get(m.era_slug) === m.id;
          const clips = relatedForMoment(m.era_slug, m.date, m.title);

          return (
            <li
              key={m.id}
              id={isEraAnchor ? `era-${m.era_slug}` : undefined}
              className="relative mb-14 scroll-mt-36 last:mb-0"
            >
              <span
                className="absolute -left-[37px] top-1 h-4 w-4 rounded-full ring-4 ring-bg"
                style={{ background: accent }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <p
                  className="text-xs font-semibold uppercase tracking-[0.25em]"
                  style={{ color: accent }}
                >
                  {formatDate(m.date)}
                </p>
                {era && (
                  <Link
                    href={`/eras/${era.slug}`}
                    className="rounded-full border border-line px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted transition-colors hover:border-accent hover:text-text"
                  >
                    {era.name} Era ↗
                  </Link>
                )}
              </div>
              <h2 className="mt-1 text-2xl font-semibold [text-wrap:balance]">{m.title}</h2>
              {m.body && <p className="mt-2 max-w-prose text-muted">{m.body}</p>}
              {m.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={m.image_url}
                  alt=""
                  loading="lazy"
                  className="mt-4 max-h-72 rounded-lg object-cover ring-1 ring-line"
                />
              )}
              {clips.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {clips.map((v) => {
                    const thumb = autoThumbnail(v);
                    return (
                      <Link
                        key={v.id}
                        href={`/watch/${v.id}`}
                        className="group flex items-center gap-3 rounded-lg border border-line bg-surface/70 p-2 transition-colors hover:border-accent"
                      >
                        <div className="aspect-video w-24 shrink-0 overflow-hidden rounded bg-surface-2">
                          {thumb && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={thumb}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-xs font-medium text-text group-hover:text-accent">
                            ▶ {v.title}
                          </p>
                          {v.date && (
                            <p className="mt-0.5 text-[10px] text-muted">{v.date.slice(0, 4)}</p>
                          )}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
