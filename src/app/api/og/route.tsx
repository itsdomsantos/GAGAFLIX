import { ImageResponse } from "next/og";

export const runtime = "edge";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = (searchParams.get("title") ?? "The Ultimate Lady Gaga Experience").slice(0, 90);
  const subtitle = (
    searchParams.get("subtitle") ??
    "Live performances, music videos, tours, interviews & every era in one dark cinema archive."
  ).slice(0, 140);
  const tag = (searchParams.get("tag") ?? "GAGAFLIX ARCHIVE").slice(0, 40).toUpperCase();
  const rawAccent = searchParams.get("accent") ?? "#e04e20";
  const accent = /^#[0-9a-fA-F]{3,8}$/.test(rawAccent) ? rawAccent : "#e04e20";

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          backgroundColor: "#0a0a0d",
          backgroundImage: `radial-gradient(circle at 82% 18%, ${accent}44, transparent 52%), radial-gradient(circle at 12% 92%, ${accent}26, transparent 48%)`,
          color: "#f5f5f7",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "8px 18px",
              borderRadius: "999px",
              border: `1px solid ${accent}88`,
              backgroundColor: "rgba(0,0,0,0.45)",
              fontSize: "18px",
              fontWeight: 700,
              letterSpacing: "0.22em",
              color: accent,
            }}
          >
            <div
              style={{
                width: "10px",
                height: "10px",
                borderRadius: "999px",
                backgroundColor: accent,
              }}
            />
            {tag}
          </div>
          <div
            style={{
              fontSize: "34px",
              fontWeight: 900,
              letterSpacing: "0.14em",
              color: "#e8e8ee",
            }}
          >
            GAGAFLIX
          </div>
        </div>

        {/* Center headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "980px" }}>
          <div
            style={{
              fontSize: title.length > 48 ? "56px" : "68px",
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: "-0.02em",
              color: "#ffffff",
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.4,
              color: "#a1a1aa",
              maxWidth: "880px",
            }}
          >
            {subtitle}
          </div>
        </div>

        {/* Bottom signature */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.12)",
            paddingTop: "22px",
            fontSize: "18px",
            letterSpacing: "0.18em",
            color: "#8e8e98",
          }}
        >
          <span>BY LITTLE MONSTERS, TO LITTLE MONSTERS</span>
          <span style={{ color: accent, fontWeight: 700 }}>GAGAFLIX.COM</span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
      },
    },
  );
}
