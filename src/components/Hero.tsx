"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import FilmGrain from "@/components/FilmGrain";
import { autoThumbnail, heroThumbnail, youtubeId } from "@/lib/player";
import { getMyListIds, subscribeLibrary, toggleMyList } from "@/lib/watchlist";
import { loadYouTubeAPI } from "@/lib/youtube";
import { VIDEO_TYPE_LABELS, type Era, type Video } from "@/lib/types";

export interface HeroSlide {
  video: Video;
  era: Era | null;
}

const LOOP_SECONDS = 22;

export default function Hero({
  video,
  era,
  slides,
}: {
  video: Video;
  era: Era | null;
  slides?: HeroSlide[];
}) {
  const list: HeroSlide[] = slides && slides.length > 0 ? slides : [{ video, era }];
  const [idx, setIdx] = useState(0);
  const active = list[idx % list.length];
  const curVideo = active.video;
  const curEra = active.era;

  const poster = heroThumbnail(curVideo);
  const fallbackPoster = autoThumbnail(curVideo);
  const yt = youtubeId(curVideo.url);

  const sectionRef = useRef<HTMLElement>(null);
  const mediaRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const cueRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const playerRef = useRef<any>(null);

  const [revealed, setRevealed] = useState(false);
  const [muted, setMuted] = useState(true);
  const [inList, setInList] = useState(false);

  useEffect(() => {
    const sync = () => setInList(getMyListIds().includes(curVideo.id));
    sync();
    return subscribeLibrary(sync);
  }, [curVideo.id]);

  // Parallax on scroll
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;

    let raf = 0;
    const update = () => {
      raf = 0;
      const section = sectionRef.current;
      if (!section) return;
      const height = section.offsetHeight || 1;
      const p = Math.min(Math.max(-section.getBoundingClientRect().top / height, 0), 1);

      if (mediaRef.current) {
        mediaRef.current.style.transform = `scale(${1 + p * 0.14}) translateY(${p * 48}px)`;
        mediaRef.current.style.filter = `brightness(${1 - p * 0.35})`;
      }
      if (contentRef.current) {
        contentRef.current.style.transform = `translateY(${p * -64}px)`;
        contentRef.current.style.opacity = `${Math.max(1 - p * 1.35, 0)}`;
      }
      if (veilRef.current) veilRef.current.style.opacity = `${Math.min(p * 1.2, 1)}`;
      if (cueRef.current) cueRef.current.style.opacity = `${Math.max(1 - p * 4, 0)}`;
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  // Smart YouTube autoplay preview: respects custom hero_start_seconds when set,
  // otherwise auto-detects duration safely (even if getDuration() is 0 onReady).
  const customStart =
    typeof curVideo.hero_start_seconds === "number" &&
    Number.isFinite(curVideo.hero_start_seconds) &&
    curVideo.hero_start_seconds >= 0
      ? Math.floor(curVideo.hero_start_seconds)
      : null;

  useEffect(() => {
    setRevealed(false);
    setMuted(true);
    if (!yt) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let alive = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let player: any;
    let iv: ReturnType<typeof setInterval> | undefined;
    let startSec = customStart ?? 0;
    let startResolved = customStart !== null;

    const computeSmartStart = (dur: number) => {
      if (dur > 2400) return Math.min(1625, Math.floor(dur * 0.32));
      if (dur > 90) return Math.floor(dur * 0.25);
      return 0;
    };

    loadYouTubeAPI().then((YT) => {
      if (!alive || !document.getElementById("hero-yt")) return;
      player = new YT.Player("hero-yt", {
        videoId: yt,
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1,
          mute: 1,
          controls: 0,
          playsinline: 1,
          modestbranding: 1,
          rel: 0,
          fs: 0,
          disablekb: 1,
          iv_load_policy: 3,
          ...(customStart !== null && customStart > 0 ? { start: customStart } : {}),
        },
        events: {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          onReady: (e: any) => {
            try {
              const dur = Number(e.target.getDuration?.() ?? 0);
              if (customStart !== null) {
                startSec = dur > 0 ? Math.min(customStart, Math.max(0, Math.floor(dur - 8))) : customStart;
                startResolved = true;
              } else if (dur > 0) {
                startSec = computeSmartStart(dur);
                startResolved = true;
              }
              e.target.mute();
              if (startSec > 0) e.target.seekTo(startSec, true);
              e.target.playVideo();
            } catch {
              /* ignore */
            }
          },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          onStateChange: (e: any) => {
            if (e.data === YT.PlayerState.PLAYING && !startResolved) {
              try {
                const dur = Number(e.target.getDuration?.() ?? 0);
                if (dur > 0) {
                  startSec = computeSmartStart(dur);
                  startResolved = true;
                  if (startSec > 0) e.target.seekTo(startSec, true);
                }
              } catch {
                /* ignore */
              }
            }
            if (e.data === YT.PlayerState.ENDED) {
              try {
                e.target.seekTo(startSec, true);
                e.target.playVideo();
              } catch {
                /* ignore */
              }
            }
          },
        },
      });
      playerRef.current = player;

      let lastT = -1;
      iv = setInterval(() => {
        try {
          const t = player?.getCurrentTime ? player.getCurrentTime() : 0;
          const state = player?.getPlayerState ? player.getPlayerState() : -1;
          if (state === YT.PlayerState.PLAYING && t >= Math.max(0, startSec - 1) && t > lastT + 0.05) {
            setRevealed(true);
          }
          lastT = t;
          if (startResolved && t >= startSec + LOOP_SECONDS) player.seekTo(startSec, true);
        } catch {
          /* ignore */
        }
      }, 300);
    });

    return () => {
      alive = false;
      if (iv) clearInterval(iv);
      playerRef.current = null;
      try {
        player?.destroy?.();
      } catch {
        /* ignore */
      }
      setRevealed(false);
    };
  }, [yt, customStart]);

  // Cross-mute: if Gaga Radio or another player starts, mute the Hero preview.
  useEffect(() => {
    const onAudio = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== "hero") {
        try {
          playerRef.current?.mute?.();
        } catch {
          /* ignore */
        }
        setMuted(true);
      }
    };
    window.addEventListener("gf:audio", onAudio);
    return () => window.removeEventListener("gf:audio", onAudio);
  }, []);

  function toggleSound() {
    const p = playerRef.current;
    if (!p) return;
    try {
      if (muted) {
        window.dispatchEvent(new CustomEvent("gf:audio", { detail: "hero" }));
        p.unMute();
        p.setVolume?.(70);
        setMuted(false);
      } else {
        p.mute();
        setMuted(true);
      }
    } catch {
      /* ignore */
    }
  }

  function stepSlide(delta: number) {
    setIdx((cur) => (cur + delta + list.length) % list.length);
  }

  const accent = curEra?.accent || "var(--accent)";

  return (
    <section ref={sectionRef} className="relative flex min-h-[76vh] items-end overflow-hidden">
      <div ref={mediaRef} className="absolute inset-0 overflow-hidden will-change-transform">
        {yt && (
          <div
            key={yt}
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{
              width: "100vw",
              height: "56.25vw",
              minWidth: "177.78vh",
              minHeight: "100vh",
            }}
          >
            <div id="hero-yt" className="h-full w-full" />
          </div>
        )}

        {poster && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={poster}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-1000"
            style={{ opacity: revealed ? 0 : 1 }}
            onError={(e) => {
              if (fallbackPoster && e.currentTarget.src !== fallbackPoster) {
                e.currentTarget.src = fallbackPoster;
              }
            }}
          />
        )}
      </div>

      {/* Cinematic veils + dynamic era radial atmosphere */}
      <div
        className="pointer-events-none absolute inset-0 opacity-30 transition-colors duration-700"
        style={{ background: `radial-gradient(ellipse 70% 55% at 20% 85%, ${accent}, transparent 70%)` }}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-bg/90 via-bg/40 to-transparent" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-bg via-bg/45 to-bg/25" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-bg/85 via-bg/25 to-transparent" />
      <FilmGrain />
      <div ref={veilRef} className="pointer-events-none absolute inset-0 bg-bg opacity-0" />

      <div
        ref={contentRef}
        className="relative mx-auto w-full max-w-7xl px-4 pb-14 pt-40 will-change-transform sm:px-6"
      >
        {curEra && (
          <p
            className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] backdrop-blur-md"
            style={{ color: curEra.accent }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: curEra.accent }} />
            {curEra.name} Era
          </p>
        )}
        <h1 className="font-display max-w-2xl text-3xl leading-[1.06] chrome-text sm:text-5xl lg:text-[3.25rem] [text-wrap:balance]">
          {curVideo.title}
        </h1>
        <p className="mt-4 max-w-xl text-sm text-muted">
          {VIDEO_TYPE_LABELS[curVideo.type]}
          {curVideo.event ? ` · ${curVideo.event}` : ""}
          {curVideo.date ? ` · ${curVideo.date.slice(0, 4)}` : ""}
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link
            href={`/watch/${curVideo.id}`}
            className="inline-flex items-center gap-2 rounded-md bg-accent px-6 py-3 font-semibold text-black shadow-[0_0_24px_-4px_var(--accent)] transition-transform hover:scale-105"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5v14l11-7L8 5Z" />
            </svg>
            Watch
          </Link>

          <button
            type="button"
            onClick={() => setInList(toggleMyList(curVideo.id))}
            className={`inline-flex items-center gap-2 rounded-md border px-5 py-3 text-sm font-semibold backdrop-blur transition-colors ${
              inList
                ? "border-accent bg-accent/20 text-text"
                : "border-line bg-surface/60 text-text hover:border-accent"
            }`}
          >
            {inList ? "✓ In My List" : "+ My List"}
          </button>

          {curEra && (
            <Link
              href={`/eras/${curEra.slug}`}
              className="inline-flex items-center gap-2 rounded-md border border-line bg-surface/60 px-5 py-3 text-sm font-semibold backdrop-blur transition-colors hover:border-era"
            >
              Explore era
            </Link>
          )}

          {yt && (
            <button
              type="button"
              onClick={toggleSound}
              aria-label={muted ? "Unmute preview" : "Mute preview"}
              className="ml-auto inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/50 text-text backdrop-blur transition-colors hover:border-accent"
            >
              {muted ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                  <line x1="22" y1="9" x2="16" y2="15" />
                  <line x1="16" y1="9" x2="22" y2="15" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              )}
            </button>
          )}
        </div>

        {/* Featured Carousel controls */}
        {list.length > 1 && (
          <div className="mt-8 flex items-center gap-3">
            <button
              type="button"
              onClick={() => stepSlide(-1)}
              aria-label="Previous featured"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/45 text-muted backdrop-blur transition-colors hover:border-accent hover:text-text"
            >
              ‹
            </button>
            <div className="flex items-center gap-1.5">
              {list.map((s, i) => (
                <button
                  key={s.video.id}
                  type="button"
                  onClick={() => setIdx(i)}
                  aria-label={`Featured ${i + 1}: ${s.video.title}`}
                  className={`h-1.5 rounded-full transition-all ${
                    i === idx % list.length ? "w-7 bg-accent" : "w-2 bg-white/30 hover:bg-white/60"
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => stepSlide(1)}
              aria-label="Next featured"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/45 text-muted backdrop-blur transition-colors hover:border-accent hover:text-text"
            >
              ›
            </button>
          </div>
        )}
      </div>

      {/* Scroll cue */}
      <div
        ref={cueRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center"
      >
        <span className="hero-scroll-cue text-muted">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </div>
    </section>
  );
}
