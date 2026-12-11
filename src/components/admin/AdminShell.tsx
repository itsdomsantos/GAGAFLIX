"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getBrowserClient, hasSupabase } from "@/lib/supabase";

export const inputCls =
  "w-full rounded-md border border-line bg-surface-2 px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted focus:border-accent";
export const labelCls = "mb-1 block text-xs font-semibold uppercase tracking-wider text-muted";
export const btnCls =
  "inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-black transition-transform hover:scale-[1.03] disabled:opacity-50";
export const btnGhostCls =
  "inline-flex items-center gap-2 rounded-md border border-line px-4 py-2 text-sm transition-colors hover:border-accent";

const nav = [
  { href: "/admin", label: "Painel" },
  { href: "/admin/automation", label: "Automação", badgeKey: "social" as const },
  { href: "/admin/alerts", label: "Alertas", badgeKey: "broken" as const },
  { href: "/admin/inbox", label: "Inbox", badgeKey: "inbox" as const },
  { href: "/admin/videos", label: "Vídeos" },
  { href: "/admin/movies", label: "Filmes" },
  { href: "/admin/import", label: "Importar" },
  { href: "/admin/eras", label: "Eras" },
  { href: "/admin/tours", label: "Tours" },
  { href: "/admin/timeline", label: "Timeline" },
  { href: "/admin/stats", label: "Estatísticas" },
  { href: "/admin/pages", label: "Páginas" },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [badges, setBadges] = useState({ social: 0, broken: 0, inbox: 0 });

  useEffect(() => {
    if (!hasSupabase) {
      setChecking(false);
      return;
    }
    const supabase = getBrowserClient();
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setChecking(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    const supabase = getBrowserClient();
    Promise.all([
      supabase.from("social_queue").select("id", { count: "exact", head: true }).or("status.eq.pending,and(status.eq.approved,error.not.is.null)"),
      supabase.from("videos").select("id", { count: "exact", head: true }).not("unavailable_since", "is", null),
      supabase.from("video_inbox").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]).then(([s, b, i]) => {
      setBadges({
        social: s.count ?? 0,
        broken: b.count ?? 0,
        inbox: i.count ?? 0,
      });
    });
  }, [session, pathname]);

  if (!hasSupabase) return <SetupCard />;
  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted">
        A verificar sessão…
      </div>
    );
  }
  if (!session) return <LoginCard />;

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="shrink-0 font-display text-2xl chrome-text">
            GAGAFLIX
          </Link>
          <span className="hidden shrink-0 rounded bg-surface-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-muted xl:inline-block">
            Admin
          </span>
          <nav className="no-scrollbar flex flex-1 items-center gap-3 overflow-x-auto whitespace-nowrap py-1 text-[13px]">
            {nav.map((n) => {
              const count = n.badgeKey ? badges[n.badgeKey] : 0;
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`inline-flex items-center gap-1.5 transition-colors ${
                    pathname === n.href ? "font-semibold text-text" : "text-muted hover:text-text"
                  }`}
                >
                  {n.label}
                  {count > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums ${
                        n.badgeKey === "broken"
                          ? "bg-red-500/20 text-red-300 ring-1 ring-red-500/40"
                          : n.badgeKey === "social"
                            ? "bg-accent/20 text-accent ring-1 ring-accent/50"
                            : "bg-surface-2 text-muted ring-1 ring-line"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
          <div className="flex shrink-0 items-center gap-2.5">
            <AdminPushButton accessToken={session.access_token} />
            <button
              onClick={() => getBrowserClient().auth.signOut()}
              className="shrink-0 text-sm text-muted transition-colors hover:text-accent"
            >
              Sair
            </button>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</div>
    </div>
  );
}

function SetupCard() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-lg rounded-lg border border-line bg-surface p-8">
        <h1 className="font-display text-3xl chrome-text">Admin not connected yet</h1>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          The panel needs Supabase to work. Follow the checklist in{" "}
          <code className="rounded bg-surface-2 px-1.5 py-0.5">README.md</code> (the
          “Your part” section): create the Supabase project, run{" "}
          <code className="rounded bg-surface-2 px-1.5 py-0.5">supabase/schema.sql</code> and
          set the two variables{" "}
          <code className="rounded bg-surface-2 px-1.5 py-0.5">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="rounded bg-surface-2 px-1.5 py-0.5">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
          Meanwhile, the public site keeps running on the starter content.
        </p>
      </div>
    </div>
  );
}

function LoginCard() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getBrowserClient().auth.signInWithPassword({ email, password });
    if (error) setError("Falha ao entrar — verifica o email e a palavra-passe.");
    setBusy(false);
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-lg border border-line bg-surface p-8">
        <h1 className="font-display text-3xl chrome-text">Entrar no Admin</h1>
        <div className="mt-6">
          <label htmlFor="email" className={labelCls}>
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputCls}
            autoComplete="email"
          />
        </div>
        <div className="mt-4">
          <label htmlFor="password" className={labelCls}>
            Palavra-passe
          </label>
          <input
            id="password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputCls}
            autoComplete="current-password"
          />
        </div>
        {error && <p className="mt-4 text-sm text-accent">{error}</p>}
        <button type="submit" disabled={busy} className={`${btnCls} mt-6 w-full justify-center`}>
          {busy ? "A entrar…" : "Entrar"}
        </button>
      </form>
    </div>
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function AdminPushButton({ accessToken }: { accessToken: string }) {
  const [status, setStatus] = useState<"idle" | "subscribed" | "unsupported" | "busy">("idle");
  const [note, setNote] = useState<string | null>(null);
  const vapidPublicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setStatus("unsupported");
      return;
    }
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setStatus("subscribed");
      })
      .catch(() => {});
  }, []);

  async function enablePush() {
    if (!vapidPublicKey) {
      setNote("Falta configurar NEXT_PUBLIC_VAPID_PUBLIC_KEY no Vercel.");
      return;
    }
    if (status === "unsupported") {
      setNote("No iPhone, adiciona primeiro /admin ao Ecrã Principal (Partilhar → Adicionar ao Ecrã Principal).");
      return;
    }
    setStatus("busy");
    setNote(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setStatus("idle");
        setNote("Permissão de notificações recusada.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
      const res = await fetch("/api/admin/push", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action: "subscribe", subscription: sub.toJSON() }),
      });
      if (!res.ok) throw new Error("Falha ao registar subscrição.");
      setStatus("subscribed");
      setNote("Notificações ativadas! A enviar teste…");
      await fetch("/api/admin/push", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action: "test" }),
      }).catch(() => {});
    } catch (err) {
      setStatus("idle");
      setNote(err instanceof Error ? err.message : "Erro ao ativar notificações.");
    }
  }

  async function sendTestOrDisable() {
    setStatus("busy");
    try {
      const res = await fetch("/api/admin/push", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action: "test" }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        sent?: number;
        failed?: number;
        reason?: string;
      };
      if (json.sent && json.sent > 0) {
        setNote(`✓ Notificação enviada para ${json.sent} dispositivo(s)!`);
      } else {
        setNote(`⚠ Não enviada: ${json.reason || "verifica as chaves VAPID no Vercel."}`);
      }
    } finally {
      setStatus("subscribed");
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        disabled={status === "busy"}
        onClick={status === "subscribed" ? sendTestOrDisable : enablePush}
        title={
          status === "subscribed"
            ? "Push ativo — clica para enviar teste"
            : "Ativar notificações push neste dispositivo"
        }
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
          status === "subscribed"
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
            : "border-line bg-surface-2 text-muted hover:border-accent hover:text-text"
        }`}
      >
        <span aria-hidden="true">🔔</span>
        <span className="hidden sm:inline">
          {status === "busy" ? "…" : status === "subscribed" ? "Push ativo" : "Ativar Push"}
        </span>
      </button>
      {note && (
        <div
          onClick={() => setNote(null)}
          className="absolute right-0 top-10 z-50 w-64 cursor-pointer rounded-lg border border-line bg-surface p-3 text-xs text-muted shadow-xl"
        >
          {note}
        </div>
      )}
    </div>
  );
}
