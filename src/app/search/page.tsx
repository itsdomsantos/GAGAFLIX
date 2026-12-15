"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { autoThumbnail } from "@/lib/player";
import { VIDEO_TYPES, VIDEO_TYPE_LABELS, type Era, type Video, type VideoType } from "@/lib/types";

const QUICK_TAGS = ["GRAMMYs", "Super Bowl", "VMAs", "Acoustic", "SNL", "Abracadabra", "Bad Romance"];

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [eraFilter, setEraFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<"" | VideoType>("");
  const [videos, setVideos] = useState<Video[]>([]);
  const [eras, setEras] = useState<Era[]>([]);
  const [loaded, setLoaded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Hydrate initial filters from URL (?q=&era=&type=)
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get("q") ?? "";
    const era = sp.get("era") ?? "";
    const type = sp.get("type") ?? "";
    if (q) setQuery(q);
    if (era) setEraFilter(era);
    if (VIDEO_TYPES.includes(type as VideoType)) setTypeFilter(type as VideoType);

    inputRef.current?.focus();
    fetch("/api/videos")
      .then((r) => r.json())
      .then((data) => {
        setVideos(data.videos ?? []);
        setEras(data.eras ?? []);
      })
      .finally(() => setLoaded(true));
  }, []);

  // Sync URL query params without pushing extra history entries
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams();
    if (query.trim()) sp.set("q", query.trim());
    if (eraFilter) sp.set("era", eraFilter);
    if (typeFilter) sp.set("type", typeFilter);
    const qs = sp.toString();
    const target = qs ? `/search?${qs}` : "/search";
    if (window.location.pathname + window.location.search !== target) {
      window.history.replaceState(null, "", target);
    }
  }, [query, eraFilter, typeFilter]);

  const eraName = useMemo(
    () => Object.fromEntries(eras.map((e) => [e.slug, e.name])),
    [eras],
  );

  const hasFilters = Boolean(query.trim() || eraFilter || typeFilter);

  const results = useMemo(() => {
    if (!hasFilters) return [];
    const q = query.trim().toLowerCase();
    return videos.filter((v) => {
      if (eraFilter && v.era_slug !== eraFilter) return false;
      if (typeFilter && v.type !== typeFilter) return false;
      if (!q) return true;
      const haystack = [
        v.title,
        v.event ?? "",
        v.era_slug ? eraName[v.era_slug] ?? "" : "",
        VIDEO_TYPE_LABELS[v.type],
        v.date ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return q.split(/\s+/).every((term) => haystack.includes(term));
    });
  }, [hasFilters, query, eraFilter, typeFilter, videos, eraName]);

  const discoveryPicks = useMemo(() => {
    const featured = videos.filter((v) => v.featured || v.is_hero);
    return (featured.length >= 6 ? featured : videos).slice(0, 6);
  }, [videos]);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-28 sm:px-6">
      <h1 className="sr-only">Search GAGAFLIX</h1>
      <div className="relative">
        <label htmlFor="search" className="sr-only">
          Search videos
        </label>
        <input
          ref={inputRef}
          id="search"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search performances, music videos, eras…"
          className="w-full rounded-lg border border-line bg-surface px-5 py-4 pr-12 text-base outline-none transition-colors placeholder:text-muted focus:border-era sm:text-lg"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-3.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            ✕
          </button>
        )}
      </div>

      {/* Type filter pills */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTypeFilter("")}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            typeFilter === ""
              ? "border-accent bg-accent/15 text-text"
              : "border-line bg-surface/60 text-muted hover:border-accent/60 hover:text-text"
          }`}
        >
          All types
        </button>
        {VIDEO_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTypeFilter(typeFilter === t ? "" : t)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              typeFilter === t
                ? "border-accent bg-accent/15 text-text"
                : "border-line bg-surface/60 text-muted hover:border-accent/60 hover:text-text"
            }`}
          >
            {VIDEO_TYPE_LABELS[t]}
          </button>
        ))}
      </div>

      {/* Era filter pills */}
      {eras.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEraFilter("")}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              eraFilter === ""
                ? "border-white/30 bg-white/10 text-text"
                : "border-line bg-surface/60 text-muted hover:text-text"
            }`}
          >
            All eras
          </button>
          {eras.map((e) => {
            const active = eraFilter === e.slug;
            return (
              <button
                key={e.slug}
                type="button"
                onClick={() => setEraFilter(active ? "" : e.slug)}
                style={active ? { borderColor: e.accent, color: e.accent } : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-surface text-text"
                    : "border-line bg-surface/60 text-muted hover:text-text"
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: e.accent }}
                />
                {e.name}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-8">
        {!hasFilters && (
          <div>
            <p className="text-sm text-muted">
              Type anything — a song, event, era or year. Tip: press{" "}
              <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 text-xs">/</kbd>{" "}
              from any page to jump here.
            </p>

            {/* Quick tags */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs uppercase tracking-wider text-muted">Popular:</span>
              {QUICK_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setQuery(tag)}
                  className="rounded-full border border-line bg-surface-2 px-3 py-1 text-xs text-muted transition-colors hover:border-accent hover:text-text"
                >
                  {tag}
                </button>
              ))}
            </div>

            {discoveryPicks.length > 0 && (
              <div className="mt-10">
                <h2 className="mb-4 text-sm font-semibold uppercase tracking-[0.2em] text-muted">
                  Featured picks
                </h2>
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {discoveryPicks.map((v) => (
                    <SearchCard key={v.id} video={v} eraName={eraName} />
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {hasFilters && loaded && (
          <div className="mb-4 flex items-center justify-between text-xs text-muted">
            <span>
              {results.length} {results.length === 1 ? "result" : "results"}
            </span>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setEraFilter("");
                setTypeFilter("");
              }}
              className="text-accent hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}

        {hasFilters && loaded && results.length === 0 && (
          <p className="text-muted">
            Nothing found{query.trim() ? ` for “${query}”` : " with these filters"}. 🐾
          </p>
        )}

        {results.length > 0 && (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {results.map((v) => (
              <SearchCard key={v.id} video={v} eraName={eraName} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function SearchCard({
  video: v,
  eraName,
}: {
  video: Video;
  eraName: Record<string, string>;
}) {
  const thumb = autoThumbnail(v);
  return (
    <li>
      <Link
        href={`/watch/${v.id}`}
        className="group flex gap-3 rounded-lg p-2 ring-1 ring-transparent transition-all hover:bg-surface hover:ring-line"
      >
        <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded bg-surface-2">
          {thumb && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
          )}
        </div>
        <div className="min-w-0 py-1">
          <p className="line-clamp-2 text-sm font-medium">{v.title}</p>
          <p className="mt-1 text-xs text-muted">
            {VIDEO_TYPE_LABELS[v.type]}
            {v.era_slug && eraName[v.era_slug] ? ` · ${eraName[v.era_slug]}` : ""}
            {v.date ? ` · ${v.date.slice(0, 4)}` : ""}
          </p>
        </div>
      </Link>
    </li>
  );
}
