import type { Metadata, Viewport } from "next";
import { Archivo, Metal_Mania } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import BottomBar from "@/components/BottomBar";
import InstallDock from "@/components/InstallDock";
import KeyboardShortcuts from "@/components/KeyboardShortcuts";
import ChatBot from "@/components/ChatBot";
import EraTransition from "@/components/EraTransition";
import Analytics from "@/components/Analytics";
import MusicPlayer from "@/components/MusicPlayer";
import { getHiddenPages } from "@/lib/data";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
});

const metalMania = Metal_Mania({
  variable: "--font-metal",
  weight: "400",
  subsets: ["latin"],
});

const description =
  "The whole Lady Gaga universe in one place: live performances, music videos, interviews and more. By Little Monsters, to Little Monsters.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "GAGAFLIX — The Ultimate Lady Gaga Experience",
    template: "%s — GAGAFLIX",
  },
  description,
  applicationName: SITE_NAME,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: "GAGAFLIX — The Ultimate Lady Gaga Experience",
    description,
    url: "/",
    images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "GAGAFLIX" }],
  },
  twitter: { card: "summary_large_image" },
  manifest: "/manifest.webmanifest",
  // Makes the iOS home-screen shortcut open full-screen and show just "GAGAFLIX".
  appleWebApp: {
    capable: true,
    title: "GAGAFLIX",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0d",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const hidden = await getHiddenPages();
  return (
    <html lang="en" className={`${archivo.variable} ${metalMania.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col pb-16 md:pb-0">
        <KeyboardShortcuts />
        <Header hidden={hidden} />
        <main className="flex-1">{children}</main>
        <footer className="border-t border-line px-6 pt-8 pb-24 text-center text-sm text-muted md:pb-12">
          <div className="mx-auto flex max-w-5xl flex-col items-center gap-3">
            <p>
              <span className="font-display text-lg chrome-text align-middle mr-2">GAGAFLIX</span>
              by Little Monsters, to Little Monsters. Every video plays from its original platform.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs uppercase tracking-[0.16em]">
              <a
                href="https://www.instagram.com/gagaflixofficial/"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-accent"
              >
                Instagram
              </a>
              <span className="text-line">·</span>
              <a
                href="https://x.com/gagaflix"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-accent"
              >
                X / Twitter
              </a>
              <span className="text-line">·</span>
              <a href="/eras" className="transition-colors hover:text-text">
                Eras
              </a>
              <span className="text-line">·</span>
              <a href="/submit" className="underline decoration-line underline-offset-4 hover:text-text">
                Suggest a video
              </a>
            </div>
          </div>
        </footer>
        <BottomBar hidden={hidden} />
        <InstallDock />
        <ChatBot />
        <MusicPlayer />
        <EraTransition />
        <Analytics />
      </body>
    </html>
  );
}
