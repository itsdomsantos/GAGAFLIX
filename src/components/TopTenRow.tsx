import PosterCard, { type PosterItem } from "@/components/PosterCard";
import Scroller from "@/components/Scroller";

/**
 * Netflix-style "Top 10 on GAGAFLIX" row with giant hollow chrome-gothic
 * rank numerals (1..10) behind each 4:5 poster card.
 */
export default function TopTenRow({ title, items }: { title: string; items: PosterItem[] }) {
  if (items.length === 0) return null;

  return (
    <section className="mt-12">
      <div className="mb-3 flex items-center gap-3 px-4 sm:px-6">
        <h2 className="text-lg font-semibold tracking-wide">{title}</h2>
        <span className="h-px flex-1 bg-gradient-to-r from-accent/50 via-line to-transparent" />
      </div>
      <Scroller className="flex items-start gap-4 overflow-x-auto px-4 pb-3 no-scrollbar sm:px-6">
        {items.slice(0, 10).map((item, i) => (
          <div key={item.key} className="relative flex shrink-0 items-start pl-9 sm:pl-12">
            <span
              aria-hidden="true"
              className="top10-num pointer-events-none absolute left-0 top-[86px] select-none font-display text-[110px] leading-none sm:top-[104px] sm:text-[132px]"
            >
              {i + 1}
            </span>
            <div className="relative z-10 w-36 shrink-0 sm:w-44">
              <PosterCard item={item} />
            </div>
          </div>
        ))}
      </Scroller>
    </section>
  );
}
