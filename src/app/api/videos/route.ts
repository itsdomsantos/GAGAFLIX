import { NextResponse } from "next/server";
import { getEras, getVideos } from "@/lib/data";

export const revalidate = 3600;

/** Alimenta a pesquisa instantânea no cliente (cache CDN de 1h). */
export async function GET() {
  const [videos, eras] = await Promise.all([getVideos(), getEras()]);
  return NextResponse.json(
    { videos, eras },
    {
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
