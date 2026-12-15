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
      <Scroller className="flex items-start gap-5 overflow-x-auto px-5 pb-3 no-scrollbar sm:gap-6 sm:px-8">
        {items.slice(0, 10).map((item, i) => {
          const isTwoDigit = i + 1 >= 10;
          return (
            <div
              key={item.key}
              className={`relative flex shrink-0 items-start ${
                isTwoDigit ? "pl-16 sm:pl-20" : "pl-10 sm:pl-13"
              }`}
            >
              <span
                aria-hidden="true"
                className={`top10-num pointer-events-none absolute left-1 top-[86px] select-none font-display leading-none sm:top-[104px] ${
                  isTwoDigit
                    ? "text-[92px] tracking-[-0.06em] sm:text-[112px]"
                    : "text-[110px] sm:text-[132px]"
                }`}
              >
                {i + 1}
              </span>
              <div className="relative z-10 w-36 shrink-0 sm:w-44">
                <PosterCard item={item} />
              </div>
            </div>
          );
        })}
      </Scroller>
    </section>
  );
}
