import Link from "next/link";

export interface PosterItem {
  key: string;
  title: string;
  subtitle?: string | null;
  cover?: string | null;
  /** Destination — internal (/watch/…) or external (a streaming service). */
  href?: string | null;
  /** When true, open the link in a new tab (used for streaming services). */
  external?: boolean;
}

/**
 * A 4:5 poster card. Same chrome-glow hover as the video cards, but portrait —
 * used both for featured videos and for movies that link out to a streaming
 * service. External links open in a new tab.
 *
 * When a featured video only has a landscape YouTube thumbnail (which often
 * carries 4:3 black letterbox bars), we automatically render a Chrome-Gothic
 * 4:5 poster template (edge-to-edge zoom past black bars + cinema gradient +
 * FEATURED pill + bold title + GAGAFLIX wordmark) so every card fills cleanly!
 */
export default function PosterCard({ item }: { item: PosterItem }) {
  const isYtThumb = Boolean(item.cover && /i\.ytimg\.com|img\.youtube\.com/i.test(item.cover));
  const useAutoPoster = !item.cover || isYtThumb;

  const inner = (
    <>
      <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-surface-2 ring-1 ring-line transition-all duration-300 group-hover:ring-accent group-hover:shadow-[0_0_24px_-6px_var(--accent)]">
        {item.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.cover}
            alt={item.title}
            loading="lazy"
            decoding="async"
            className={`h-full w-full object-cover transition-transform duration-300 ${
              isYtThumb
                ? "scale-[1.35] brightness-[0.86] contrast-[1.08] group-hover:scale-[1.42]"
                : "group-hover:scale-105"
            }`}
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-surface-2 via-bg to-black" />
        )}

        {useAutoPoster && (
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-black/95 via-black/35 to-black/45 p-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/95 backdrop-blur-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_6px_var(--accent)]" />
                Featured
              </span>
            </div>
            <div>
              <p className="line-clamp-3 text-xs font-extrabold uppercase leading-tight tracking-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                {item.title}
              </p>
              {item.subtitle && (
                <p className="mt-0.5 line-clamp-1 text-[10px] font-medium text-white/75">
                  {item.subtitle}
                </p>
              )}
              <div className="mt-1.5 flex items-center justify-between border-t border-white/15 pt-1">
                <span className="font-display text-[11px] tracking-wider chrome-text">GAGAFLIX</span>
                <span className="text-[9px] uppercase tracking-wider text-white/60">HD</span>
              </div>
            </div>
          </div>
        )}

        <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-300 group-hover:bg-black/25 group-hover:opacity-100">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-black shadow-lg">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5v14l11-7L8 5Z" />
            </svg>
          </span>
        </div>
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-medium leading-snug">{item.title}</p>
      {item.subtitle && <p className="mt-0.5 line-clamp-1 text-xs text-muted">{item.subtitle}</p>}
    </>
  );

  const cls = "group block w-36 shrink-0 sm:w-44";

  if (!item.href) return <div className={cls}>{inner}</div>;

  if (item.external) {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" className={cls}>
        {inner}
      </a>
    );
  }

  return (
    <Link href={item.href} className={cls}>
      {inner}
    </Link>
  );
}
