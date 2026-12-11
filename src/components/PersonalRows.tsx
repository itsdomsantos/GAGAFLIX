"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Scroller from "@/components/Scroller";
import { autoThumbnail } from "@/lib/player";
import { getBrowserClient, hasSupabase } from "@/lib/supabase";
import {
  getContinueWatching,
  getMyListIds,
  removeContinueWatching,
  removeFromMyList,
  subscribeLibrary,
  type ContinueEntry,
} from "@/lib/watchlist";
import { VIDEO_TYPE_LABELS, type Video } from "@/lib/types";

type LightVideo = Pick<Video, "id" | "title" | "type" | "date" | "era_slug" | "url" | "thumbnail_url">;

export default function PersonalRows({
  accents,
}: {
  accents: Record<string, string>;
}) {
  const [continueList, setContinueList] = useState<ContinueEntry[]>([]);
  const [myListIds, setMyListIds] = useState<string[]>([]);
  const [byId, setById] = useState<Map<string, LightVideo>>(new Map());

  useEffect(() => {
    const sync = () => {
      setContinueList(getContinueWatching());
      setMyListIds(getMyListIds());
    };
    sync();
    return subscribeLibrary(sync);
  }, []);

  // Only fetch the exact video IDs the visitor actually saved (0 bytes on first visit!).
  useEffect(() => {
    const needed = [...new Set([...continueList.map((c) => c.id), ...myListIds])];
    if (needed.length === 0 || !hasSupabase) return;
    let alive = true;
    getBrowserClient()
      .from("videos")
      .select("id, title, type, date, era_slug, url, thumbnail_url")
      .in("id", needed)
      .is("unavailable_since", null)
      .then(({ data }) => {
        if (!alive || !data) return;
        setById(new Map((data as LightVideo[]).map((v) => [v.id, v])));
      });
    return () => {
      alive = false;
    };
  }, [continueList, myListIds]);

  const continueItems = continueList
    .map((c) => ({ entry: c, video: byId.get(c.id) }))
    .filter((x): x is { entry: ContinueEntry; video: LightVideo } => Boolean(x.video));

  const myListVideos = myListIds.map((id) => byId.get(id)).filter((v): v is LightVideo => Boolean(v));

  if (continueItems.length === 0 && myListVideos.length === 0) return null;

  return (
    <>
      {continueItems.length > 0 && (
        <section className="mt-10">
          <div className="mb-3 flex items-center gap-3 px-4 sm:px-6">
            <h2 className="text-lg font-semibold tracking-wide">Continue watching</h2>
            <span className="h-px flex-1 bg-gradient-to-r from-accent/40 via-line to-transparent" />
          </div>
          <Scroller className="flex gap-4 overflow-x-auto px-4 pb-2 no-scrollbar sm:px-6">
            {continueItems.map(({ entry, video }) => {
              const thumb = autoThumbnail(video);
              const accent = (video.era_slug && accents[video.era_slug]) || "var(--accent)";
              return (
                <div key={video.id} className="group relative w-60 shrink-0 sm:w-72">
                  <Link href={`/watch/${video.id}`} className="block">
                    <div className="relative aspect-video overflow-hidden rounded-md bg-surface-2 ring-1 ring-line transition-all duration-300 group-hover:ring-accent group-hover:shadow-[0_0_24px_-6px_var(--accent)]">
                      {thumb && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumb}
                          alt={video.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      )}
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                        <div
                          className="h-full transition-all"
                          style={{ width: `${entry.progress}%`, backgroundColor: accent }}
                        />
                      </div>
                    </div>
                    <p className="mt-2 line-clamp-1 text-sm font-medium">{video.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{VIDEO_TYPE_LABELS[video.type]}</p>
                  </Link>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      removeContinueWatching(video.id);
                    }}
                    aria-label={`Remove ${video.title} from Continue watching`}
                    title="Remove from Continue watching"
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-xs text-white/80 opacity-0 ring-1 ring-white/20 backdrop-blur transition-opacity hover:bg-accent hover:text-black focus:opacity-100 group-hover:opacity-100"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </Scroller>
        </section>
      )}

      {myListVideos.length > 0 && (
        <section className="mt-10">
          <div className="mb-3 flex items-center gap-3 px-4 sm:px-6">
            <h2 className="text-lg font-semibold tracking-wide">My List</h2>
            <span className="h-px flex-1 bg-gradient-to-r from-accent/40 via-line to-transparent" />
          </div>
          <Scroller className="flex gap-4 overflow-x-auto px-4 pb-2 no-scrollbar sm:px-6">
            {myListVideos.map((video) => {
              const thumb = autoThumbnail(video);
              return (
                <div key={video.id} className="group relative w-60 shrink-0 sm:w-72">
                  <Link href={`/watch/${video.id}`} className="block">
                    <div className="relative aspect-video overflow-hidden rounded-md bg-surface-2 ring-1 ring-line transition-all duration-300 group-hover:ring-accent group-hover:shadow-[0_0_24px_-6px_var(--accent)]">
                      {thumb && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumb}
                          alt={video.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      )}
                    </div>
                    <p className="mt-2 line-clamp-1 text-sm font-medium">{video.title}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {VIDEO_TYPE_LABELS[video.type]}
                      {video.date ? ` · ${video.date.slice(0, 4)}` : ""}
                    </p>
                  </Link>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      removeFromMyList(video.id);
                    }}
                    aria-label={`Remove ${video.title} from My List`}
                    title="Remove from My List"
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-xs text-white/80 opacity-0 ring-1 ring-white/20 backdrop-blur transition-opacity hover:bg-accent hover:text-black focus:opacity-100 group-hover:opacity-100"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </Scroller>
        </section>
      )}
    </>
  );
}
