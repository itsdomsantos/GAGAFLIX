"use client";

import { useEffect, useState } from "react";
import { btnCls, btnGhostCls, inputCls, labelCls } from "@/components/admin/AdminShell";
import { automationApi, type AutomationAction, type Run } from "@/lib/automation-client";
import { getBrowserClient } from "@/lib/supabase";

interface QueueItem {
  id: string;
  kind: string;
  title: string;
  caption: string;
  media_url: string;
  media_type: string;
  source_url?: string | null;
  status: "pending" | "approved" | "published" | "rejected";
  error?: string | null;
  created_at: string;
}

interface ShortsPack {
  title: string;
  description: string;
  tags?: string[];
}

interface InsightsReport {
  updatedAt: string;
  ownerSummaryPt?: string;
  summary?: string;
  totals?: { posts: number; views: number; reach: number; saved: number; shares: number; likes: number; comments: number };
  topPosts?: { id: string; mediaType: string; caption: string; reach: number; views: number; saved: number; shares: number; permalink?: string }[];
  nextWeekIdeas?: string[];
  globalTrendsSummaryPt?: string | null;
  globalTrends?: string[];
}

const ACTIONS: { action: AutomationAction; label: string; hint: string; instagram: boolean }[] = [
  { action: "news-reel", label: "🎙️ Gerar News Reel (Fila)", hint: "Cria um Reel 9:16 com Cérebro Gemini + voz ElevenLabs v3 + outro GAGAFLIX + YouTube Shorts Pack (~2 min).", instagram: false },
  { action: "live-reel", label: "🎬 Gerar Performance Reel (Fila)", hint: "Cria um Reel 9:16 com atuação real da Lady Gaga (áudio original + overlay Chrome-Gothic + outro GAGAFLIX).", instagram: false },
  { action: "top5-reel", label: "🏆 Gerar Top 5 Reel (Fila)", hint: "Countdown #5 → #1 com 5 clipes HD reais + narração Sarah + YouTube Shorts Pack pronto a copiar (~3 min).", instagram: false },
  { action: "news", label: "📰 Gerar News Card (Fila)", hint: "Cria um card full-bleed com a notícia mais recente da Lady Gaga e mete-o na Fila de Aprovação (~2 min).", instagram: false },
  { action: "extra", label: "✨ Gerar Extra / Aniversário (Fila)", hint: "Aniversário do dia, novos vídeos no catálogo ou destaque de Era — tudo vai para a Fila de Aprovação (~2 min).", instagram: false },
  { action: "insights", label: "📊 Atualizar Métricas IG", hint: "Lê os últimos 25 posts do @gagaflixofficial, atualiza o resumo abaixo e alimenta o Cérebro Gemini (~30s).", instagram: false },
  { action: "catalog", label: "🔎 Find new videos now", hint: "Reads the YouTube channels right now. New videos land in the Inbox for you to approve (~1 min).", instagram: false },
  { action: "trailer", label: "🎞️ Make the YouTube trailer", hint: "Renders the 60 s 4K trailer from the live site (~30 min). Download it from the run's Artifacts — nothing is uploaded to YouTube.", instagram: false },
];

function badge(r: Run) {
  if (r.status !== "completed") return { text: r.status === "queued" ? "Queued" : "Running…", cls: "border-amber-400/50 text-amber-300" };
  if (r.conclusion === "success") return { text: "Done ✓", cls: "border-emerald-400/50 text-emerald-300" };
  if (r.conclusion === "cancelled" || r.conclusion === "skipped") return { text: "Cancelled", cls: "border-line text-muted" };
  return { text: "Failed ✗", cls: "border-accent/60 text-accent" };
}

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

/**
 * One-click buttons for the GitHub Actions automations (the same jobs that run
 * on their own every day), plus their latest runs.
 */
export default function AdminAutomation() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<AutomationAction | null>(null);
  const [test, setTest] = useState(false);
  const [tick, setTick] = useState(0);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [shortsPacks, setShortsPacks] = useState<Record<string, ShortsPack>>({});
  const [insights, setInsights] = useState<InsightsReport | null>(null);
  const [captions, setCaptions] = useState<Record<string, string>>({});
  const [queueBusy, setQueueBusy] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customFile, setCustomFile] = useState<File | null>(null);
  const [customTitle, setCustomTitle] = useState("");
  const [customSummary, setCustomSummary] = useState("");
  const [customMode, setCustomMode] = useState<"narrated" | "original">("narrated");
  const [customVoStart, setCustomVoStart] = useState("");
  const [uploadingCustom, setUploadingCustom] = useState(false);

  async function submitCustomReel(e: React.FormEvent) {
    e.preventDefault();
    if (!customFile || !customTitle.trim()) {
      setError("Escolhe um ficheiro de vídeo e escreve um título para o Reel.");
      return;
    }
    setUploadingCustom(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = getBrowserClient();
      const ext = (customFile.name.split(".").pop() || "mp4").replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "mp4";
      const storagePath = `uploads/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const { error: upErr } = await supabase.storage.from("social").upload(storagePath, customFile, {
        contentType: customFile.type || "video/mp4",
        upsert: true,
      });
      if (upErr) throw new Error(`Upload falhou: ${upErr.message}`);
      const publicUrl = supabase.storage.from("social").getPublicUrl(storagePath).data.publicUrl;

      const res = await automationApi("POST", {
        action: "custom-reel",
        test,
        inputs: {
          custom_video_url: publicUrl,
          custom_title: customTitle.trim(),
          custom_summary: customSummary.trim(),
          custom_mode: customMode,
          custom_vo_start: customVoStart.trim().replace(",", ".") || "0",
        },
      });
      if (!res.ok) throw new Error(res.error ?? "Falha ao iniciar edição na cloud.");

      setCustomFile(null);
      setCustomTitle("");
      setCustomSummary("");
      setCustomVoStart("");
      setNotice("Vídeo enviado! A editar na cloud — o Reel pronto vai aparecer na Fila de Aprovação acima em ~90 segundos.");
      setTimeout(() => setTick((n) => n + 1), 4000);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingCustom(false);
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      setError("Não foi possível copiar para a área de transferência.");
    }
  }

  async function loadQueue() {
    const { data } = await getBrowserClient().auth.getSession();
    const res = await fetch("/api/admin/social-queue", {
      headers: { authorization: `Bearer ${data.session?.access_token ?? ""}` },
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      items?: QueueItem[];
      shortsPacks?: Record<string, ShortsPack>;
      insights?: InsightsReport | null;
    };
    if (json.ok && json.items) {
      setQueue(json.items);
      setShortsPacks(json.shortsPacks ?? {});
      setInsights(json.insights ?? null);
      setCaptions(Object.fromEntries(json.items.map((it) => [it.id, it.caption])));
    }
  }

  useEffect(() => {
    loadQueue();
  }, [tick]);

  async function handleQueue(id: string, action: "authorize" | "reject") {
    if (action === "authorize" && !confirm("Autorizar e publicar este conteúdo no Instagram agora?")) return;
    setQueueBusy(id);
    setError(null);
    setNotice(null);
    const { data } = await getBrowserClient().auth.getSession();
    const res = await fetch("/api/admin/social-queue", {
      method: "POST",
      headers: {
        authorization: `Bearer ${data.session?.access_token ?? ""}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ action, id, caption: captions[id] }),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; published?: boolean; note?: string };
    setQueueBusy(null);
    if (!json.ok) {
      setError(json.error ?? "Falha ao atualizar fila.");
      return;
    }
    setNotice(
      action === "reject"
        ? "Item rejeitado."
        : json.published
          ? "Publicado no Instagram com sucesso! ✓"
          : (json.note ?? "Autorizado na fila!"),
    );
    loadQueue();
  }

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    automationApi("GET").then((res) => {
      if (!alive) return;
      if (res.ok) {
        setRuns(res.runs ?? []);
        setError(null);
      } else setError(res.error ?? "Couldn't load the runs.");
      // refresh every 10 s while something is running, otherwise every minute
      const running = (res.runs ?? []).some((r) => r.status !== "completed");
      timer = setTimeout(() => setTick((n) => n + 1), running ? 10_000 : 60_000);
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [tick]);

  async function start(action: AutomationAction, instagram: boolean) {
    if (instagram && !test && !confirm("Post this on Instagram now?")) return;
    setBusy(action);
    setNotice(null);
    const res = await automationApi("POST", { action, test });
    setBusy(null);
    if (!res.ok) {
      setError(res.error ?? "Couldn't start it.");
      return;
    }
    setError(null);
    setNotice(
      action === "catalog"
        ? "Started — new videos will appear in the Inbox in about a minute."
        : action === "trailer"
          ? "Rendering — in ~30 min open the run below → Artifacts → gagaflix-trailer."
        : test
          ? "Test run started — rendered only (not staged to the approval queue)."
          : "A gerar na cloud — vai aparecer na Fila de Aprovação acima em ~2-3 min.",
    );
    setTimeout(() => setTick((n) => n + 1), 4000); // GitHub needs a moment to list the new run
  }

  return (
    <div>
      <h1 className="font-display text-4xl chrome-text">Automation</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Corre 24/7 na cloud via GitHub Actions (vídeos 05:23 UTC · Instagram 10:30, 17:30 e 21:00 UTC). Nada vai para o
        Instagram sem a tua aprovação na fila abaixo.
      </p>

      <label className="mt-6 inline-flex cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" checked={test} onChange={(e) => setTest(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
        Test only — render the Instagram post, don&apos;t publish it
      </label>

      {error && <p className="mt-4 rounded-md border border-accent/40 bg-accent/10 p-3 text-sm">{error}</p>}
      {notice && <p className="mt-4 rounded-md border border-line bg-surface p-3 text-sm">{notice}</p>}

      {/* Fila de Aprovação Instagram */}
      <section className="mt-8">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">📋 Fila de Aprovação Instagram</h2>
            <p className="text-xs text-muted">
              Os Reels e posts novos chegam aqui para reveres antes de irem para o @gagaflixofficial.
            </p>
          </div>
          <button onClick={loadQueue} className={btnGhostCls}>
            Refresh
          </button>
        </div>

        {queue.filter((q) => q.status === "pending" || (q.status === "approved" && q.error)).length === 0 ? (
          <p className="mt-3 rounded-lg border border-line bg-surface p-4 text-sm text-muted">
            Sem posts pendentes de aprovação. (Se ainda não criaste a tabela, corre <code>supabase/social_queue.sql</code> no Supabase.)
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {queue
              .filter((q) => q.status === "pending" || (q.status === "approved" && q.error))
              .map((item) => (
                <div key={item.id} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-accent/50 px-2.5 py-0.5 text-[11px] uppercase tracking-wider text-accent">
                      {item.kind}
                    </span>
                    <span className="text-xs text-muted">{ago(item.created_at)}</span>
                  </div>
                  <p className="font-semibold">{item.title}</p>
                  {item.media_type === "video" ? (
                    <video
                      src={item.media_url}
                      controls
                      playsInline
                      className="max-h-80 w-full rounded-md bg-black object-contain"
                    />
                  ) : item.media_type === "carousel" ? (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {(() => {
                        try {
                          return (JSON.parse(item.media_url) as string[]).map((u, idx) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={idx} src={u} alt={`${item.title} ${idx + 1}`} className="h-72 w-auto shrink-0 rounded-md bg-black object-contain" />
                          ));
                        } catch {
                          return null;
                        }
                      })()}
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.media_url} alt={item.title} className="max-h-80 w-full rounded-md bg-black object-contain" />
                  )}
                  <textarea
                    rows={4}
                    value={captions[item.id] ?? item.caption}
                    onChange={(e) => setCaptions((c) => ({ ...c, [item.id]: e.target.value }))}
                    className="w-full rounded-md border border-line bg-surface-2 p-2.5 text-xs leading-relaxed outline-none focus:border-accent"
                  />
                  {item.media_type === "video" && (
                    <div className="rounded-md border border-line/80 bg-surface-2/70 p-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-text">📺 YouTube Shorts Pack</span>
                        <div className="flex flex-wrap gap-1.5">
                          {shortsPacks[item.id] && (
                            <>
                              <button
                                type="button"
                                onClick={() => copyText(`${item.id}-title`, shortsPacks[item.id].title)}
                                className="rounded border border-line px-2 py-0.5 text-[11px] hover:border-accent"
                              >
                                {copiedId === `${item.id}-title` ? "Copiado ✓" : "Copiar Título"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  copyText(
                                    `${item.id}-desc`,
                                    [
                                      shortsPacks[item.id].description,
                                      shortsPacks[item.id].tags?.length ? `\nTags: ${shortsPacks[item.id].tags!.join(", ")}` : "",
                                    ]
                                      .filter(Boolean)
                                      .join("\n"),
                                  )
                                }
                                className="rounded border border-line px-2 py-0.5 text-[11px] hover:border-accent"
                              >
                                {copiedId === `${item.id}-desc` ? "Copiado ✓" : "Copiar Descrição + Tags"}
                              </button>
                            </>
                          )}
                          {item.source_url && (
                            <a
                              href={item.source_url}
                              download={`${item.kind}-${item.id.slice(0, 6)}-cover.jpg`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded border border-line px-2 py-0.5 text-[11px] hover:border-accent"
                            >
                              🖼️ Capa
                            </a>
                          )}
                          <a
                            href={item.media_url}
                            download={`${item.kind}-${item.id.slice(0, 6)}.mp4`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded border border-accent/60 px-2 py-0.5 text-[11px] text-accent hover:bg-accent/10"
                          >
                            ⬇️ MP4
                          </a>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-2.5">
                        {item.source_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.source_url}
                            alt={`Capa ${item.title}`}
                            className="h-14 w-10 shrink-0 rounded border border-line object-cover"
                          />
                        )}
                        {shortsPacks[item.id] && (
                          <p className="line-clamp-2 text-[11px] text-muted">{shortsPacks[item.id].title}</p>
                        )}
                      </div>
                    </div>
                  )}
                  {item.error && <p className="text-xs text-accent">{item.error}</p>}
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleQueue(item.id, "authorize")}
                      disabled={queueBusy !== null}
                      className={btnCls}
                    >
                      {queueBusy === item.id
                        ? "A publicar…"
                        : item.status === "approved"
                          ? "🔁 Tentar Publicar Novamente"
                          : "✅ Autorizar e Postar"}
                    </button>
                    <button
                      onClick={() => handleQueue(item.id, "reject")}
                      disabled={queueBusy !== null}
                      className={btnGhostCls}
                    >
                      Rejeitar
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}
      </section>

      {insights && (
        <section className="mt-8 rounded-lg border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">📊 Métricas Semanais (@gagaflixofficial)</h2>
            <span className="text-xs text-muted">Atualizado {ago(insights.updatedAt)}</span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-text/90">
            {insights.ownerSummaryPt || insights.summary}
          </p>
          {insights.totals && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border border-line bg-surface-2 p-3">
                <div className="text-[11px] uppercase tracking-wider text-muted">Alcance</div>
                <div className="mt-1 text-xl font-bold">{insights.totals.reach.toLocaleString()}</div>
              </div>
              <div className="rounded-md border border-line bg-surface-2 p-3">
                <div className="text-[11px] uppercase tracking-wider text-muted">Views</div>
                <div className="mt-1 text-xl font-bold">{insights.totals.views.toLocaleString()}</div>
              </div>
              <div className="rounded-md border border-line bg-surface-2 p-3">
                <div className="text-[11px] uppercase tracking-wider text-muted">Saves</div>
                <div className="mt-1 text-xl font-bold text-accent">{insights.totals.saved.toLocaleString()}</div>
              </div>
              <div className="rounded-md border border-line bg-surface-2 p-3">
                <div className="text-[11px] uppercase tracking-wider text-muted">Shares</div>
                <div className="mt-1 text-xl font-bold text-accent">{insights.totals.shares.toLocaleString()}</div>
              </div>
            </div>
          )}
          {(insights.globalTrendsSummaryPt || (insights.globalTrends && insights.globalTrends.length > 0)) && (
            <div className="mt-4 rounded-md border border-line bg-surface-2/70 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-accent">🌍 Em Alta sobre a Lady Gaga esta semana</div>
              {insights.globalTrendsSummaryPt && (
                <p className="mt-1 text-xs leading-relaxed text-text/90">{insights.globalTrendsSummaryPt}</p>
              )}
              {insights.globalTrends && insights.globalTrends.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {insights.globalTrends.map((t, i) => (
                    <span key={i} className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-muted">
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
          {insights.nextWeekIdeas && insights.nextWeekIdeas.length > 0 && (
            <div className="mt-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">Ideias Gemini para esta semana</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-text/90">
                {insights.nextWeekIdeas.map((idea, i) => (
                  <li key={i}>{idea}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Criar Reel com Vídeo Próprio */}
      <section className="mt-8 rounded-lg border border-accent/35 bg-surface p-5">
        <h2 className="text-lg font-semibold">📤 Criar Reel com o Meu Vídeo</h2>
        <p className="mt-1 text-xs text-muted">
          Envia qualquer vídeo do telemóvel ou PC (ex: notícia, clipe raro, atuação) — a cloud corta sem barras pretas em 9:16,
          mete o overlay Chrome-Gothic, gera capa 3:4, narração Sarah + legendas (se escolheres Notícia) e cola o outro GAGAFLIX.
        </p>
        <form onSubmit={submitCustomReel} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="custom-video-file" className={labelCls}>Ficheiro de Vídeo (.mp4 / .mov)</label>
            <input
              id="custom-video-file"
              type="file"
              accept="video/*"
              onChange={(e) => setCustomFile(e.target.files?.[0] ?? null)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="custom-mode" className={labelCls}>Estilo de Edição</label>
            <select
              id="custom-mode"
              value={customMode}
              onChange={(e) => setCustomMode(e.target.value as "narrated" | "original")}
              className={inputCls}
            >
              <option value="narrated">🎙️ Notícia / Narrado (Cérebro Gemini + Voz Sarah + Legendas)</option>
              <option value="original">🎬 Áudio Original (mantém 100% o som do vídeo)</option>
            </select>
          </div>
          <div>
            <label htmlFor="custom-title" className={labelCls}>Título / Tema da Notícia</label>
            <input
              id="custom-title"
              type="text"
              required
              placeholder="Ex: Lady Gaga joins The Witcher IV"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="custom-vo-start" className={labelCls}>Narração começa aos X seg (opcional)</label>
            <input
              id="custom-vo-start"
              type="number"
              step="0.1"
              min="0"
              placeholder="Ex: 19.1 (mantém som da Gaga até aí e estende o fim)"
              value={customVoStart}
              onChange={(e) => setCustomVoStart(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="custom-summary" className={labelCls}>Notas (opcional — se deixares vazio, o Gemini pesquisa a notícia real!)</label>
            <textarea
              id="custom-summary"
              rows={2}
              placeholder="Deixa vazio para o bot pesquisar automaticamente a notícia real na net, ou escreve factos específicos."
              value={customSummary}
              onChange={(e) => setCustomSummary(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2 flex items-center gap-3">
            <button type="submit" disabled={uploadingCustom || !customFile || !customTitle.trim()} className={btnCls}>
              {uploadingCustom ? "A enviar vídeo e iniciar edição…" : "✨ Enviar e Gerar Reel (Fila)"}
            </button>
            {customFile && (
              <span className="text-xs text-muted">
                {customFile.name} ({(customFile.size / 1024 / 1024).toFixed(1)} MB)
              </span>
            )}
          </div>
        </form>
      </section>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {ACTIONS.map((a) => (
          <div key={a.action} className="rounded-lg border border-line bg-surface p-5">
            <button onClick={() => start(a.action, a.instagram)} disabled={busy !== null} className={btnCls}>
              {busy === a.action ? "Starting…" : a.label}
            </button>
            <p className="mt-3 text-xs leading-relaxed text-muted">{a.hint}</p>
          </div>
        ))}
      </div>

      <div className="mt-10 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Latest runs</h2>
        <button onClick={() => setTick((n) => n + 1)} className={btnGhostCls}>
          Refresh
        </button>
      </div>
      <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
        {runs.length === 0 && <li className="p-4 text-sm text-muted">No runs yet.</li>}
        {runs.map((r) => {
          const b = badge(r);
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${b.cls}`}>{b.text}</span>
              <span className="font-medium">{r.name}</span>
              <span className="text-muted">
                {r.event === "schedule" ? "scheduled" : "manual"} · {ago(r.createdAt)}
              </span>
              <a href={r.url} target="_blank" rel="noreferrer" className="ml-auto text-muted underline hover:text-text">
                Open on GitHub
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
