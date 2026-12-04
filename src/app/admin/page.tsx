"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { btnCls, btnGhostCls } from "@/components/admin/AdminShell";
import { getBrowserClient } from "@/lib/supabase";

interface BrokenItem {
  id: string;
  title: string;
  unavailable_reason: string | null;
}

interface SocialItem {
  id: string;
  kind: string;
  title: string;
  status: string;
  error: string | null;
}

interface InsightsSnippet {
  ownerSummaryPt?: string;
  globalTrendsSummaryPt?: string | null;
  globalTrends?: string[];
}

export default function AdminHome() {
  const [counts, setCounts] = useState({
    inbox: 0,
    videos: 0,
    eras: 0,
    moments: 0,
    featured: 0,
    views30d: 0,
    broken: 0,
    socialPending: 0,
    socialFailed: 0,
  });
  const [brokenList, setBrokenList] = useState<BrokenItem[]>([]);
  const [socialPendingList, setSocialPendingList] = useState<SocialItem[]>([]);
  const [insights, setInsights] = useState<InsightsSnippet | null>(null);

  useEffect(() => {
    const supabase = getBrowserClient();
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    Promise.all([
      supabase.from("videos").select("id, title, featured, unavailable_since, unavailable_reason"),
      supabase.from("eras").select("slug"),
      supabase.from("timeline_moments").select("id"),
      supabase.from("page_views").select("id", { count: "exact", head: true }).gte("created_at", since),
      supabase.from("video_inbox").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("social_queue").select("id, kind, title, status, error").in("status", ["pending", "approved"]).order("created_at", { ascending: false }).limit(25),
      supabase.from("site_settings").select("value").eq("key", "instagram_insights").maybeSingle(),
    ]).then(([videos, eras, moments, views, inbox, social, ins]) => {
      const allVids = videos.data ?? [];
      const broken = allVids.filter((v) => v.unavailable_since);
      const socialRows = (social.data as SocialItem[]) ?? [];
      const pendingSocial = socialRows.filter((s) => s.status === "pending");
      const failedSocial = socialRows.filter((s) => s.status === "approved" && s.error);

      setBrokenList(broken.slice(0, 4).map((b) => ({ id: b.id, title: b.title, unavailable_reason: b.unavailable_reason })));
      setSocialPendingList(pendingSocial.slice(0, 4));
      setInsights((ins.data?.value as InsightsSnippet) ?? null);
      setCounts({
        inbox: inbox.count ?? 0,
        videos: allVids.length,
        featured: allVids.filter((v) => v.featured).length,
        eras: eras.data?.length ?? 0,
        moments: moments.data?.length ?? 0,
        views30d: views.count ?? 0,
        broken: broken.length,
        socialPending: pendingSocial.length,
        socialFailed: failedSocial.length,
      });
    });
  }, []);

  const hasAlerts = counts.socialPending > 0 || counts.socialFailed > 0 || counts.broken > 0 || counts.inbox > 0;

  const cards = [
    { href: "/admin/automation", label: "Fila IG / Shorts", value: counts.socialPending, hint: "Reels e posts automáticos prontos para rever e aprovar." },
    { href: "/admin/alerts", label: "Vídeos Partidos", value: counts.broken, hint: "Links mortos ou bloqueados que precisam de substituição." },
    { href: "/admin/inbox", label: "Inbox", value: counts.inbox, hint: "Vídeos novos encontrados pelo robô — aprovar ou rejeitar." },
    { href: "/admin/videos", label: "Videos", value: counts.videos, hint: "Catálogo completo — cola um link e fica logo online." },
    { href: "/admin/videos", label: "Featured", value: counts.featured, hint: "Destaques na homepage (com poster Chrome-Gothic automático)." },
    { href: "/admin/stats", label: "Views (30d)", value: counts.views30d, hint: "Visualizações de páginas nos últimos 30 dias." },
    { href: "/admin/eras", label: "Eras", value: counts.eras, hint: "Nomes, descrições, capas e cores de cada era." },
    { href: "/admin/timeline", label: "Timeline", value: counts.moments, hint: "Marcos históricos da carreira, de 2008 até hoje." },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl chrome-text">Central de Comando</h1>
          <p className="mt-2 text-sm text-muted">
            Tudo o que precisa da tua atenção hoje — aprovações do Instagram, links partidos e inbox num só sítio.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/automation" className={btnCls}>
            📋 Fila de Aprovação
          </Link>
          <Link href="/admin/alerts" className={btnGhostCls}>
            🔍 Verificar Links
          </Link>
        </div>
      </div>

      {/* Central de Notificações */}
      <section className="mt-8 rounded-lg border border-line bg-surface p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">🔔 Central de Notificações</h2>
          <span className="text-xs text-muted">Atualizado em tempo real</span>
        </div>

        {!hasAlerts ? (
          <p className="mt-3 text-sm text-muted">✅ Tudo limpo! Sem posts pendentes nem vídeos partidos neste momento.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {counts.socialFailed > 0 && (
              <li className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-500/40 bg-red-500/10 p-3.5 text-sm">
                <div>
                  <p className="font-semibold text-red-200">
                    ⚠️ {counts.socialFailed} {counts.socialFailed === 1 ? "publicação falhou" : "publicações falharam"} no Instagram
                  </p>
                  <p className="mt-0.5 text-xs text-red-200/80">Abre a fila de automação e clica em «Tentar Publicar Novamente».</p>
                </div>
                <Link href="/admin/automation" className={btnCls}>
                  Resolver agora
                </Link>
              </li>
            )}

            {counts.socialPending > 0 && (
              <li className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent/40 bg-accent/10 p-3.5 text-sm">
                <div>
                  <p className="font-semibold">
                    🎬 {counts.socialPending} {counts.socialPending === 1 ? "novo post/Reel automático" : "novos posts/Reels automáticos"} à espera de aprovação
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {socialPendingList.map((s) => `${s.kind}: ${s.title}`).join(" · ")}
                  </p>
                </div>
                <Link href="/admin/automation" className={btnCls}>
                  Rever e Aprovar
                </Link>
              </li>
            )}

            {counts.broken > 0 && (
              <li className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-500/30 bg-surface-2 p-3.5 text-sm">
                <div>
                  <p className="font-semibold text-red-300">
                    🔴 {counts.broken} {counts.broken === 1 ? "vídeo partido" : "vídeos partidos"} no catálogo
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {brokenList.map((b) => b.title).join(" · ")}
                    {counts.broken > brokenList.length ? ` (+${counts.broken - brokenList.length} mais)` : ""}
                  </p>
                </div>
                <Link href="/admin/alerts" className={btnGhostCls}>
                  Substituir links
                </Link>
              </li>
            )}

            {counts.inbox > 0 && (
              <li className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface-2 p-3.5 text-sm">
                <div>
                  <p className="font-semibold">
                    📥 {counts.inbox} vídeos novos na Inbox para rever
                  </p>
                  <p className="mt-0.5 text-xs text-muted">Aprova os melhores para entrarem no catálogo do gagaflix.com.</p>
                </div>
                <Link href="/admin/inbox" className={btnGhostCls}>
                  Abrir Inbox
                </Link>
              </li>
            )}
          </ul>
        )}
      </section>

      {insights?.globalTrendsSummaryPt && (
        <section className="mt-6 rounded-lg border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-accent">🌍 Em Alta sobre a Lady Gaga esta semana</h2>
            <Link href="/admin/automation" className="text-xs text-muted underline hover:text-text">
              Ver métricas completas →
            </Link>
          </div>
          <p className="mt-2 text-sm text-text/90">{insights.globalTrendsSummaryPt}</p>
        </section>
      )}

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            className="rounded-lg border border-line bg-surface p-5 transition-colors hover:border-accent"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">{c.label}</p>
            <p className="mt-2 text-4xl font-semibold tabular-nums">{c.value}</p>
            <p className="mt-2 text-xs leading-relaxed text-muted">{c.hint}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
