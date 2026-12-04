import { NextResponse } from "next/server";
import { getVideos } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Redirects straight to a random live/MV/iconic Lady Gaga video in the catalog. */
export async function GET(request: Request) {
  const videos = await getVideos();
  const pool = videos.filter((v) => v.type === "live" || v.type === "mv");
  const list = pool.length > 0 ? pool : videos;
  if (list.length === 0) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  const pick = list[Math.floor(Math.random() * list.length)];
  return NextResponse.redirect(new URL(`/watch/${pick.id}`, request.url));
}
