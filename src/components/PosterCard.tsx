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
 * used for Featured videos, Top 10 and Movies. External links open in a new tab.
 *
 * Videos with a dedicated 4:5 poster show their artwork edge-to-edge; regular
 * YouTube thumbnails gently zoom past any 4:3 letterbox bars with a subtle
 * bottom vignette — clean and uniform, with no duplicated overlay text.
 */
export default function PosterCard({ item }: { item: PosterItem }) {
  const isYtThumb = Boolean(item.cover && /i\.ytimg\.com|img\.youtube\.com/i.test(item.cover));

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
            referrerPolicy="no-referrer"
            className={`h-full w-full object-cover transition-transform duration-300 ${
              isYtThumb
                ? "scale-[1.35] group-hover:scale-[1.42]"
                : "group-hover:scale-105"
            }`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-surface-2 via-bg to-black">
            <span className="font-display text-2xl chrome-text">GF</span>
          </div>
        )}

        {isYtThumb && (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />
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
