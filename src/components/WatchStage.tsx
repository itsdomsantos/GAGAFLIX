"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import BackButton from "@/components/BackButton";
import Player from "@/components/Player";
import {
  getMyListIds,
  recordWatchProgress,
  subscribeLibrary,
  toggleMyList,
} from "@/lib/watchlist";
import { VIDEO_TYPE_LABELS, type Era, type Tour, type Video } from "@/lib/types";

export interface SetlistNavItem {
  song: string;
  position: number;
  videoId: string;
  startSeconds?: number | null;
}

function parseQueryTime(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/s$/i, "");
  if (!/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function setlistHref(item: SetlistNavItem): string {
  if (typeof item.startSeconds === "number" && item.startSeconds >= 0) {
    return `/watch/${item.videoId}?t=${Math.floor(item.startSeconds)}`;
  }
  return `/watch/${item.videoId}`;
}

function QueryTimeSync({ onTime }: { onTime: (t: number | null) => void }) {
  const searchParams = useSearchParams();
  const raw = searchParams.get("t");
  useEffect(() => {
    onTime(parseQueryTime(raw));
  }, [raw, onTime]);
  return null;
}

export default function WatchStage({
  video,
  era,
  tour,
  setlistItems = [],
}: {
  video: Video;
  era: Era | null;
  tour: Tour | null;
  setlistItems?: SetlistNavItem[];
}) {
  const [theater, setTheater] = useState(false);
  const [inList, setInList] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reportState, setReportState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [queryStart, setQueryStart] = useState<number | null>(null);

  // Match the active setlist row (supports both 1-video-per-song and shared full-concert chapters)
  const matchingIdx = (() => {
    if (!setlistItems.length) return -1;
    if (queryStart != null) {
      const exact = setlistItems.findIndex(
        (s) => s.videoId === video.id && s.startSeconds === queryStart,
      );
      if (exact >= 0) return exact;
    }
    return setlistItems.findIndex((s) => s.videoId === video.id);
  })();
  const currentSong = matchingIdx >= 0 ? setlistItems[matchingIdx] : null;
  const prevSong = matchingIdx > 0 ? setlistItems[matchingIdx - 1] : null;
  const nextSong =
    matchingIdx >= 0 && matchingIdx < setlistItems.length - 1
      ? setlistItems[matchingIdx + 1]
      : null;

  // Sync My List state & track real visibility-aware playback progress
  useEffect(() => {
    const sync = () => setInList(getMyListIds().includes(video.id));
    sync();
    const unsub = subscribeLibrary(sync);

    try {
      if (sessionStorage.getItem(`gf-reported:${video.id}`) === "1") {
        setReportState("done");
      }
    } catch {
      /* ignore */
    }

    let watchedSec = 0;
    recordWatchProgress(video.id, 10);
    const iv = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      watchedSec += 10;
      // Smoothly advance from 10% up to 92% over ~4 minutes of active viewing
      const pct = Math.min(92, 10 + Math.round((watchedSec / 240) * 82));
      recordWatchProgress(video.id, pct);
    }, 10_000);

    return () => {
      clearInterval(iv);
      unsub();
    };
  }, [video.id]);

  // Also capture exact progress from native <video> elements if playing direct files
  useEffect(() => {
    const onTimeUpdate = (e: Event) => {
      const el = e.target as HTMLVideoElement | null;
      if (el && el.tagName === "VIDEO" && el.duration > 0) {
        recordWatchProgress(video.id, (el.currentTime / el.duration) * 100);
      }
    };
    document.addEventListener("timeupdate", onTimeUpdate, true);
    return () => document.removeEventListener("timeupdate", onTimeUpdate, true);
  }, [video.id]);

  async function handleShare() {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${video.title} — GAGAFLIX`, url: shareUrl });
        return;
      } catch {
        /* user cancelled or unsupported — fall through to clipboard */
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      /* ignore */
    }
  }

  async function handleReport() {
    if (reportState === "sending" || reportState === "done") return;
    setReportState("sending");
    try {
      const res = await fetch("/api/report-video", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ videoId: video.id }),
      });
      if (!res.ok) throw new Error("failed");
      setReportState("done");
      try {
        sessionStorage.setItem(`gf-reported:${video.id}`, "1");
      } catch {
        /* ignore */
      }
    } catch {
      setReportState("error");
    }
  }

  return (
    <>
      <Suspense fallback={null}>
        <QueryTimeSync onTime={setQueryStart} />
      </Suspense>

      {theater && (
        <div
          onClick={() => setTheater(false)}
          className="fixed inset-0 z-30 bg-black/85 backdrop-blur-sm transition-opacity"
          aria-hidden="true"
        />
      )}

      <div
        className={`relative mx-auto px-4 transition-all duration-300 sm:px-6 ${
          theater ? "z-30 max-w-7xl pb-6" : "z-10 max-w-5xl"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <BackButton />
          <button
            type="button"
            onClick={() => setTheater((t) => !t)}
            className={`mb-4 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              theater
                ? "border-accent bg-accent/20 text-text"
                : "border-line bg-surface/70 text-muted hover:border-accent hover:text-text"
            }`}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="2" y="5" width="20" height="14" rx="2" />
            </svg>
            {theater ? "Exit Cinema" : "Cinema Mode"}
          </button>
        </div>

        <Player url={video.url} title={video.title} startSeconds={queryStart} />

        {/* Tour Setlist Continuity Bar (Previous / Next song) */}
        {tour && (prevSong || nextSong) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface/90 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: tour.accent }}
              />
              <Link
                href={`/tours/${tour.slug}`}
                className="font-semibold text-text hover:underline"
              >
                {tour.name}
              </Link>
              <span>· Setlist</span>
              {currentSong && (
                <span className="text-text/80">
                  · #{currentSong.position} {currentSong.song}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {prevSong && (
                <Link
                  href={setlistHref(prevSong)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs text-muted transition-colors hover:border-accent hover:text-text"
                >
                  ‹ #{prevSong.position} {prevSong.song}
                </Link>
              )}
              {nextSong && (
                <Link
                  href={setlistHref(nextSong)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-black transition-transform hover:scale-[1.02]"
                >
                  Next: #{nextSong.position} {nextSong.song} ›
                </Link>
              )}
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-4xl chrome-text sm:text-5xl [text-wrap:balance]">
              {video.title}
            </h1>
            <p className="mt-2 text-sm text-muted">
              {VIDEO_TYPE_LABELS[video.type]}
              {video.event ? ` · ${video.event}` : ""}
              {video.date ? ` · ${video.date}` : ""}
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <button
              type="button"
              onClick={() => setInList(toggleMyList(video.id))}
              className={`rounded-full border px-3.5 py-2 text-xs font-medium transition-colors sm:px-4 sm:text-sm ${
                inList
                  ? "border-accent bg-accent/15 text-text"
                  : "border-line text-muted hover:border-accent hover:text-text"
              }`}
            >
              {inList ? "✓ In My List" : "+ My List"}
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="rounded-full border border-line px-3.5 py-2 text-xs font-medium text-muted transition-colors hover:border-accent hover:text-text sm:px-4 sm:text-sm"
            >
              {copied ? "✓ Link copied" : "Share"}
            </button>

            {era && (
              <Link
                href={`/eras/${era.slug}`}
                className="rounded-full border border-line px-3.5 py-2 text-xs transition-colors hover:border-era sm:px-4 sm:text-sm"
                style={{ color: era.accent }}
              >
                {era.name} Era →
              </Link>
            )}

            <button
              type="button"
              onClick={handleReport}
              disabled={reportState === "sending" || reportState === "done"}
              title="Flag this video if it no longer plays"
              className={`rounded-full border px-3.5 py-2 text-xs transition-colors ${
                reportState === "done"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-line text-muted hover:border-red-500/50 hover:text-red-300"
              }`}
            >
              {reportState === "done"
                ? "✓ Reported — thank you"
                : reportState === "sending"
                  ? "Reporting…"
                  : reportState === "error"
                    ? "Try again"
                    : "Report broken"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
