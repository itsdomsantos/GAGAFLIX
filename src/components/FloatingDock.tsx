"use client";

import { usePathname } from "next/navigation";
import ChatBot from "@/components/ChatBot";
import InstallDock from "@/components/InstallDock";
import MusicPlayer from "@/components/MusicPlayer";

/**
 * Unified floating action dock so Install, Gaga Radio and Chat never overlap
 * on narrow mobile screens (360–375px). MusicPlayer stays mounted on /admin
 * (hidden off-screen) so its audio element persists across navigation.
 */
export default function FloatingDock() {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith("/admin");

  return (
    <div
      className={
        isAdmin
          ? "pointer-events-none fixed bottom-0 left-0 h-px w-px overflow-hidden opacity-0"
          : "fixed bottom-20 right-3 z-50 flex items-center gap-2.5 sm:right-4 md:bottom-6 md:right-6"
      }
    >
      {!isAdmin && <InstallDock docked />}
      <MusicPlayer docked />
      {!isAdmin && <ChatBot docked />}
    </div>
  );
}
