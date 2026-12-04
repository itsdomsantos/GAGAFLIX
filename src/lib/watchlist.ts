"use client";

/**
 * Client-side My List & Continue Watching persistence (localStorage, zero login needed).
 */
const LIST_KEY = "gagaflix:mylist:v1";
const WATCH_KEY = "gagaflix:continue:v1";
const EVENT_NAME = "gagaflix:library-changed";

export interface ContinueEntry {
  id: string;
  updatedAt: number;
  progress: number; // 0..100 visual progress bar
}

function emit() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT_NAME));
}

export function subscribeLibrary(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb();
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
  };
}

export function getMyListIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(LIST_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function toggleMyList(id: string): boolean {
  const cur = getMyListIds();
  const exists = cur.includes(id);
  const next = exists ? cur.filter((x) => x !== id) : [id, ...cur].slice(0, 40);
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(next));
  } catch {}
  emit();
  return !exists;
}

export function getContinueWatching(): ContinueEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(WATCH_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function recordWatchProgress(id: string, progress = 25) {
  if (typeof window === "undefined" || !id) return;
  const cur = getContinueWatching().filter((e) => e.id !== id);
  const next: ContinueEntry[] = [{ id, updatedAt: Date.now(), progress: Math.max(8, Math.min(95, Math.round(progress))) }, ...cur].slice(0, 12);
  try {
    localStorage.setItem(WATCH_KEY, JSON.stringify(next));
  } catch {}
  emit();
}
