"use client";

import { useEffect, useState } from "react";
import { getMyListIds, recordWatchProgress, subscribeLibrary, toggleMyList } from "@/lib/watchlist";

export default function WatchLibraryControls({ videoId }: { videoId: string }) {
  const [inList, setInList] = useState(false);

  useEffect(() => {
    recordWatchProgress(videoId, 28);
    const t = setTimeout(() => recordWatchProgress(videoId, 68), 45_000);
    const sync = () => setInList(getMyListIds().includes(videoId));
    sync();
    const unsub = subscribeLibrary(sync);
    return () => {
      clearTimeout(t);
      unsub();
    };
  }, [videoId]);

  return (
    <button
      type="button"
      onClick={() => setInList(toggleMyList(videoId))}
      className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
        inList
          ? "border-accent bg-accent/15 text-text"
          : "border-line text-muted hover:border-accent hover:text-text"
      }`}
    >
      {inList ? "✓ In My List" : "+ My List"}
    </button>
  );
}
