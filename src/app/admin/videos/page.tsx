"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { btnCls, btnGhostCls, inputCls, labelCls } from "@/components/admin/AdminShell";
import { autoThumbnail, parseSource, youtubeId } from "@/lib/player";
import { getBrowserClient } from "@/lib/supabase";
import {
  VIDEO_TYPES,
  VIDEO_TYPE_LABELS,
  type Era,
  type Tour,
  type Video,
  type VideoType,
} from "@/lib/types";

interface FormState {
  id: string | null;
  title: string;
  url: string;
  type: VideoType;
  era_slug: string;
  tour_slug: string;
  event: string;
  date: string;
  thumbnail_url: string;
  poster_url: string;
  featured: boolean;
  is_hero: boolean;
  hero_start_input: string;
}

const empty: FormState = {
  id: null,
  title: "",
  url: "",
  type: "live",
  era_slug: "",
  tour_slug: "",
  event: "",
  date: "",
  thumbnail_url: "",
  poster_url: "",
  featured: false,
  is_hero: false,
  hero_start_input: "",
};

type QuickFilter = "all" | "hero" | "featured" | "broken" | "no_poster";

/** Parses "95", "1:35", or "1:02:44" into non-negative integer seconds, or null if empty/invalid. */
function parseTimeToSeconds(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);
  const parts = s.split(":").map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  if (nums.length === 2) return nums[0] * 60 + nums[1];
  return nums[0] * 3600 + nums[1] * 60 + nums[2];
}

function formatSeconds(sec: number | null | undefined): string {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec < 0) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function AdminVideos() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [eras, setEras] = useState<Era[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [cleaningTitle, setCleaningTitle] = useState(false);
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<QuickFilter>("all");
  const [eraFilter, setEraFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkEra, setBulkEra] = useState("");
  const [bulkTour, setBulkTour] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async () => {
    const supabase = getBrowserClient();
    const [v, e, t] = await Promise.all([
      supabase.from("videos").select("*").order("date", { ascending: false }),
      supabase.from("eras").select("*").order("sort"),
      supabase.from("tours").select("*").order("sort"),
    ]);
    setVideos((v.data as Video[]) ?? []);
    setEras((e.data as Era[]) ?? []);
    setTours((t.data as Tour[]) ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function edit(v: Video) {
    setForm({
      id: v.id,
      title: v.title,
      url: v.url,
      type: v.type,
      era_slug: v.era_slug ?? "",
      tour_slug: v.tour_slug ?? "",
      event: v.event ?? "",
      date: v.date ?? "",
      thumbnail_url: v.thumbnail_url ?? "",
      poster_url: v.poster_url ?? "",
      featured: v.featured,
      is_hero: v.is_hero,
      hero_start_input:
        typeof v.hero_start_seconds === "number" ? formatSeconds(v.hero_start_seconds) : "",
    });
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function autoFillFromUrl() {
    if (!form?.url.trim()) return;
    setAutoFilling(true);
    setError(null);
    try {
      const res = await fetch(`/api/oembed?url=${encodeURIComponent(form.url.trim())}`);
      const json = await res.json();
      if (json.ok) {
        setForm((cur) =>
          cur
            ? {
                ...cur,
                title: cur.title.trim() ? cur.title : (json.title ?? cur.title),
                thumbnail_url: cur.thumbnail_url.trim()
                  ? cur.thumbnail_url
                  : (json.thumbnail ?? cur.thumbnail_url),
              }
            : cur,
        );
      }
    } catch {
      setError("Não foi possível obter os dados automáticos deste link.");
    } finally {
      setAutoFilling(false);
    }
  }

  async function cleanFormTitleWithAI() {
    if (!form?.title.trim()) return;
    setCleaningTitle(true);
    setError(null);
    try {
      const { data } = await getBrowserClient().auth.getSession();
      const res = await fetch("/api/admin/clean-title", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          items: [{ title: form.title, type: form.type, event: form.event || null, date: form.date || null }],
        }),
      });
      const json = (await res.json()) as { ok?: boolean; results?: { cleaned: string }[]; error?: string };
      if (!res.ok || !json.results?.[0]?.cleaned) throw new Error(json.error || "Falha ao limpar título.");
      setForm((cur) => (cur ? { ...cur, title: json.results![0].cleaned } : cur));
    } catch (err) {
      setError(`Erro na IA de títulos: ${err instanceof Error ? err.message : "tenta novamente"}`);
    } finally {
      setCleaningTitle(false);
    }
  }

  async function bulkCleanTitlesWithAI() {
    if (selected.size === 0) return;
    const targets = videos.filter((v) => selected.has(v.id)).slice(0, 40);
    if (!window.confirm(`Melhorar ${targets.length} título(s) com IA agora?`)) return;
    setBulkBusy(true);
    setError(null);
    try {
      const supabase = getBrowserClient();
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/admin/clean-title", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          items: targets.map((v) => ({ id: v.id, title: v.title, type: v.type, event: v.event, date: v.date })),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        results?: { id: string; original: string; cleaned: string }[];
        error?: string;
      };
      if (!res.ok || !json.results) throw new Error(json.error || "Falha na IA de títulos.");
      const changed = json.results.filter((r) => r.cleaned && r.cleaned !== r.original);
      for (const r of changed) {
        await supabase.from("videos").update({ title: r.cleaned }).eq("id", r.id);
      }
      setSelected(new Set());
      await load();
    } catch (err) {
      setError(`Erro ao melhorar títulos em massa: ${err instanceof Error ? err.message : "tenta novamente"}`);
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleUploadPoster(file: File) {
    if (!form) return;
    setUploadingPoster(true);
    setError(null);
    try {
      const supabase = getBrowserClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const storagePath = `uploads/posters/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("social")
        .upload(storagePath, file, { upsert: true, contentType: file.type || "image/jpeg" });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from("social").getPublicUrl(storagePath);
      setForm((cur) => (cur ? { ...cur, poster_url: data.publicUrl } : cur));
    } catch (err) {
      setError(`Erro ao carregar poster: ${err instanceof Error ? err.message : "tenta novamente"}`);
    } finally {
      setUploadingPoster(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const rawStart = form.hero_start_input.trim();
    const parsedStart = parseTimeToSeconds(rawStart);
    if (rawStart && parsedStart === null) {
      setError("Formato de tempo inválido no início do Hero. Usa segundos (ex: 95) ou mm:ss (ex: 1:35).");
      return;
    }

    setBusy(true);
    setError(null);
    const supabase = getBrowserClient();
    const payload = {
      title: form.title.trim(),
      url: form.url.trim(),
      type: form.type,
      era_slug: form.era_slug || null,
      tour_slug: form.tour_slug || null,
      event: form.event.trim() || null,
      date: form.date || null,
      thumbnail_url: form.thumbnail_url.trim() || null,
      poster_url: form.poster_url.trim() || null,
      featured: form.featured,
      is_hero: form.is_hero,
      hero_start_seconds: parsedStart,
    };

    if (payload.is_hero) {
      let clear = supabase.from("videos").update({ is_hero: false }).eq("is_hero", true);
      if (form.id) clear = clear.neq("id", form.id);
      const { error: clearError } = await clear;
      if (clearError) {
        setError(`Não foi possível atualizar o Hero: ${clearError.message}`);
        setBusy(false);
        return;
      }
    }

    const result = form.id
      ? await supabase.from("videos").update(payload).eq("id", form.id)
      : await supabase.from("videos").insert(payload);
    if (result.error) {
      setError(`Não foi possível guardar: ${result.error.message}`);
    } else {
      setForm(null);
      await load();
    }
    setBusy(false);
  }

  async function quickToggleFeatured(v: Video) {
    const supabase = getBrowserClient();
    const { error } = await supabase
      .from("videos")
      .update({ featured: !v.featured })
      .eq("id", v.id);
    if (error) setError(`Erro ao alterar Destaque: ${error.message}`);
    else setVideos((cur) => cur.map((x) => (x.id === v.id ? { ...x, featured: !v.featured } : x)));
  }

  async function quickToggleHero(v: Video) {
    const supabase = getBrowserClient();
    const next = !v.is_hero;
    if (next) {
      await supabase.from("videos").update({ is_hero: false }).eq("is_hero", true).neq("id", v.id);
    }
    const { error } = await supabase.from("videos").update({ is_hero: next }).eq("id", v.id);
    if (error) setError(`Erro ao alterar Hero: ${error.message}`);
    else {
      setVideos((cur) =>
        cur.map((x) => (x.id === v.id ? { ...x, is_hero: next } : next ? { ...x, is_hero: false } : x)),
      );
    }
  }

  async function remove(v: Video) {
    if (!window.confirm(`Apagar “${v.title}”? Esta ação não pode ser desfeita.`)) return;
    const { error } = await getBrowserClient().from("videos").delete().eq("id", v.id);
    if (error) setError(`Não foi possível apagar: ${error.message}`);
    else {
      setSelected((s) => {
        const next = new Set(s);
        next.delete(v.id);
        return next;
      });
      await load();
    }
  }

  async function applyBulk(patch: Partial<Video>) {
    if (selected.size === 0) return;
    setBulkBusy(true);
    setError(null);
    const ids = [...selected];
    const { error } = await getBrowserClient().from("videos").update(patch).in("id", ids);
    if (error) setError(`Erro na atualização em massa: ${error.message}`);
    else {
      setSelected(new Set());
      setBulkEra("");
      setBulkTour("");
      await load();
    }
    setBulkBusy(false);
  }

  async function bulkDelete() {
    if (selected.size === 0) return;
    if (!window.confirm(`Apagar ${selected.size} vídeo(s) selecionados? Esta ação é irreversível.`)) return;
    setBulkBusy(true);
    setError(null);
    const { error } = await getBrowserClient().from("videos").delete().in("id", [...selected]);
    if (error) setError(`Erro ao apagar selecionados: ${error.message}`);
    else {
      setSelected(new Set());
      await load();
    }
    setBulkBusy(false);
  }

  const previewThumb = form
    ? autoThumbnail({ url: form.url, thumbnail_url: form.thumbnail_url || null })
    : null;
  const sourceKind = form && form.url ? parseSource(form.url).kind : null;
  const formYt = form?.url ? youtubeId(form.url) : null;
  const parsedHeroStart = form ? parseTimeToSeconds(form.hero_start_input) : null;

  const counts = useMemo(() => {
    return {
      all: videos.length,
      hero: videos.filter((v) => v.is_hero).length,
      featured: videos.filter((v) => v.featured).length,
      broken: videos.filter((v) => Boolean(v.unavailable_since)).length,
      no_poster: videos.filter((v) => v.featured && !v.poster_url).length,
    };
  }, [videos]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos.filter((v) => {
      if (filter === "hero" && !v.is_hero) return false;
      if (filter === "featured" && !v.featured) return false;
      if (filter === "broken" && !v.unavailable_since) return false;
      if (filter === "no_poster" && (!v.featured || Boolean(v.poster_url))) return false;
      if (eraFilter && v.era_slug !== eraFilter) return false;
      if (typeFilter && v.type !== typeFilter) return false;
      if (!q) return true;
      const eraName = v.era_slug
        ? eras.find((e) => e.slug === v.era_slug)?.name ?? v.era_slug
        : "";
      const tourName = v.tour_slug
        ? tours.find((t) => t.slug === v.tour_slug)?.name ?? v.tour_slug
        : "";
      const haystack = [
        v.title,
        v.event ?? "",
        eraName,
        tourName,
        VIDEO_TYPE_LABELS[v.type],
        v.date ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return q.split(/\s+/).every((term) => haystack.includes(term));
    });
  }, [videos, query, filter, eraFilter, typeFilter, eras, tours]);

  const allShownSelected = shown.length > 0 && shown.every((v) => selected.has(v.id));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-4xl chrome-text">Vídeos</h1>
        {!form && (
          <button className={btnCls} onClick={() => setForm(empty)}>
            + Novo vídeo
          </button>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-md border border-accent/40 bg-accent/10 px-4 py-2 text-sm">
          {error}
        </p>
      )}

      {form && (
        <form onSubmit={save} className="mt-6 rounded-lg border border-line bg-surface p-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label htmlFor="v-url" className={labelCls}>
                Link do vídeo{" "}
                {sourceKind && (
                  <span className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 text-[10px] normal-case text-accent">
                    player: {sourceKind}
                  </span>
                )}
              </label>
              <div className="flex gap-2">
                <input
                  id="v-url"
                  required
                  type="url"
                  className={inputCls}
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder="youtube · dailymotion · vimeo · x.com · drive.google · streamable · archive.org · .mp4"
                />
                <button
                  type="button"
                  onClick={autoFillFromUrl}
                  disabled={autoFilling || !form.url.trim()}
                  className={`${btnGhostCls} shrink-0 whitespace-nowrap`}
                >
                  {autoFilling ? "A obter…" : "✨ Auto-preencher"}
                </button>
              </div>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="v-title" className={labelCls}>Título</label>
              <div className="flex gap-2">
                <input
                  id="v-title"
                  required
                  className={inputCls}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Abracadabra (Live at Coachella 2025)"
                />
                <button
                  type="button"
                  onClick={cleanFormTitleWithAI}
                  disabled={cleaningTitle || !form.title.trim()}
                  title="Melhorar título com IA (estilo Netflix/Apple)"
                  className={`${btnGhostCls} shrink-0 whitespace-nowrap`}
                >
                  {cleaningTitle ? "A melhorar…" : "✨ Melhorar título"}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="v-type" className={labelCls}>Tipo</label>
              <select
                id="v-type"
                className={inputCls}
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as VideoType })}
              >
                {VIDEO_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {VIDEO_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="v-era" className={labelCls}>Era</label>
              <select
                id="v-era"
                className={inputCls}
                value={form.era_slug}
                onChange={(e) => setForm({ ...form, era_slug: e.target.value })}
              >
                <option value="">— sem era —</option>
                {eras.map((er) => (
                  <option key={er.slug} value={er.slug}>
                    {er.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="v-tour" className={labelCls}>Tour (opcional)</label>
              <select
                id="v-tour"
                className={inputCls}
                value={form.tour_slug}
                onChange={(e) => setForm({ ...form, tour_slug: e.target.value })}
              >
                <option value="">— sem tour —</option>
                {tours.map((tr) => (
                  <option key={tr.slug} value={tr.slug}>
                    {tr.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="v-date" className={labelCls}>Data</label>
              <input
                id="v-date"
                type="date"
                className={inputCls}
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </div>

            <div>
              <label htmlFor="v-event" className={labelCls}>Evento (opcional)</label>
              <input
                id="v-event"
                className={inputCls}
                value={form.event}
                onChange={(e) => setForm({ ...form, event: e.target.value })}
                placeholder="Coachella, SNL, VMAs…"
              />
            </div>

            <div>
              <label htmlFor="v-hero-start" className={labelCls}>
                Início no Hero (opcional — mm:ss ou segundos)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="v-hero-start"
                  className={inputCls}
                  value={form.hero_start_input}
                  onChange={(e) => setForm({ ...form, hero_start_input: e.target.value })}
                  placeholder="Ex: 1:35 ou 95 (vazio = automático)"
                />
                {formYt && parsedHeroStart !== null && (
                  <a
                    href={`https://youtu.be/${formYt}?t=${parsedHeroStart}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${btnGhostCls} shrink-0 whitespace-nowrap text-xs`}
                    title="Abrir no YouTube exatamente neste segundo"
                  >
                    Testar {formatSeconds(parsedHeroStart)} ↗
                  </a>
                )}
              </div>
              <p className="mt-1 text-[11px] text-muted">
                {parsedHeroStart !== null
                  ? `O preview do Hero arranca aos ${parsedHeroStart}s (${formatSeconds(parsedHeroStart)}) e faz loop de 22s.`
                  : "Se deixares vazio, o Hero calcula automaticamente o melhor ponto de entrada."}
              </p>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="v-thumb" className={labelCls}>
                Thumbnail (opcional — automática no YouTube)
              </label>
              <input
                id="v-thumb"
                type="url"
                className={inputCls}
                value={form.thumbnail_url}
                onChange={(e) => setForm({ ...form, thumbnail_url: e.target.value })}
                placeholder="https://…/imagem.jpg"
              />
            </div>

            {previewThumb && (
              <div className="md:col-span-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewThumb}
                  alt="Pré-visualização da thumbnail"
                  className="h-28 rounded-md object-cover ring-1 ring-line"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-sm md:col-span-2">
              <input
                type="checkbox"
                checked={form.is_hero}
                onChange={(e) => setForm({ ...form, is_hero: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Definir como <strong>Hero principal</strong> da página inicial (o banner grande no topo)
            </label>

            <label className="flex items-center gap-2 text-sm md:col-span-2">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Mostrar na fila “Featured” da página inicial (cartazes 4:5 e carrossel do Hero)
            </label>

            {form.featured && (
              <>
                <div className="md:col-span-2">
                  <label htmlFor="v-poster" className={labelCls}>
                    Poster Featured 4:5 (upload direto ou link)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      id="v-poster"
                      type="text"
                      className={`${inputCls} flex-1`}
                      value={form.poster_url}
                      onChange={(e) => setForm({ ...form, poster_url: e.target.value })}
                      placeholder="/media/videos/poster.webp ou https://…"
                    />
                    <label className={`${btnGhostCls} cursor-pointer whitespace-nowrap`}>
                      {uploadingPoster ? "A enviar…" : "📤 Carregar poster"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingPoster}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadPoster(f);
                        }}
                      />
                    </label>
                  </div>
                </div>
                {form.poster_url.trim() && (
                  <div className="md:col-span-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={form.poster_url.trim()}
                      alt="Pré-visualização do poster"
                      referrerPolicy="no-referrer"
                      className="aspect-[4/5] w-40 rounded-md object-cover ring-1 ring-line"
                    />
                  </div>
                )}
              </>
            )}
          </div>

          <div className="mt-6 flex gap-3">
            <button type="submit" disabled={busy} className={btnCls}>
              {busy ? "A guardar…" : form.id ? "Guardar alterações" : "Adicionar vídeo"}
            </button>
            <button type="button" className={btnGhostCls} onClick={() => setForm(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {!form && videos.length > 0 && (
        <div className="mt-6 space-y-3">
          {/* Filter pills */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", `Todos (${counts.all})`],
                ["hero", `Hero (${counts.hero})`],
                ["featured", `Destaques (${counts.featured})`],
                ["broken", `Partidos (${counts.broken})`],
                ["no_poster", `Destaques s/ capa (${counts.no_poster})`],
              ] as [QuickFilter, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  filter === k
                    ? "border-accent bg-accent/15 text-text"
                    : "border-line bg-surface text-muted hover:border-accent/60 hover:text-text"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Search + Era + Type selects */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pesquisar vídeos — título, evento, era, tour, ano…"
              className={`${inputCls} sm:col-span-6`}
            />
            <select
              value={eraFilter}
              onChange={(e) => setEraFilter(e.target.value)}
              className={`${inputCls} sm:col-span-3`}
            >
              <option value="">Todas as eras</option>
              {eras.map((e) => (
                <option key={e.slug} value={e.slug}>
                  {e.name}
                </option>
              ))}
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className={`${inputCls} sm:col-span-3`}
            >
              <option value="">Todos os tipos</option>
              {VIDEO_TYPES.map((t) => (
                <option key={t} value={t}>
                  {VIDEO_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          {/* Bulk action bar */}
          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-sm">
              <span className="font-semibold text-accent">{selected.size} selecionado(s)</span>
              <select
                value={bulkEra}
                onChange={(e) => setBulkEra(e.target.value)}
                className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs"
              >
                <option value="">Atribuir Era…</option>
                {eras.map((e) => (
                  <option key={e.slug} value={e.slug}>
                    {e.name}
                  </option>
                ))}
              </select>
              {bulkEra && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => applyBulk({ era_slug: bulkEra })}
                  className={`${btnCls} py-1.5 text-xs`}
                >
                  Aplicar Era
                </button>
              )}
              <select
                value={bulkTour}
                onChange={(e) => setBulkTour(e.target.value)}
                className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs"
              >
                <option value="">Atribuir Tour…</option>
                {tours.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name}
                  </option>
                ))}
              </select>
              {bulkTour && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => applyBulk({ tour_slug: bulkTour })}
                  className={`${btnCls} py-1.5 text-xs`}
                >
                  Aplicar Tour
                </button>
              )}
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => applyBulk({ featured: true })}
                className={`${btnGhostCls} py-1.5 text-xs`}
              >
                ★ Destacar
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={bulkCleanTitlesWithAI}
                className={`${btnGhostCls} py-1.5 text-xs`}
              >
                ✨ Melhorar títulos (IA)
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={bulkDelete}
                className="ml-auto rounded-md border border-red-500/40 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/15"
              >
                Apagar selecionados
              </button>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-muted">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={allShownSelected}
                onChange={(e) => {
                  if (e.target.checked) setSelected(new Set(shown.map((v) => v.id)));
                  else setSelected(new Set());
                }}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              Selecionar visíveis ({shown.length})
            </label>
            <span className="tabular-nums">
              A mostrar {shown.length} de {videos.length}
            </span>
          </div>
        </div>
      )}

      <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
        {shown.map((v) => {
          const thumb = autoThumbnail(v);
          const isChecked = selected.has(v.id);
          return (
            <li key={v.id} className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
              <input
                type="checkbox"
                checked={isChecked}
                onChange={(e) => {
                  setSelected((cur) => {
                    const next = new Set(cur);
                    if (e.target.checked) next.add(v.id);
                    else next.delete(v.id);
                    return next;
                  });
                }}
                aria-label={`Selecionar ${v.title}`}
                className="h-4 w-4 shrink-0 accent-[var(--accent)]"
              />
              <div className="aspect-video w-24 shrink-0 overflow-hidden rounded bg-surface-2 sm:w-28">
                {thumb && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {v.is_hero && (
                    <span className="mr-1.5 rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold uppercase text-black">
                      Hero
                    </span>
                  )}
                  {v.featured && (
                    <span className="mr-1.5 rounded bg-accent/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-accent">
                      Destaque
                    </span>
                  )}
                  {v.unavailable_since && (
                    <span className="mr-1.5 rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-300">
                      Partido
                    </span>
                  )}
                  {typeof v.hero_start_seconds === "number" && (
                    <span className="mr-1.5 rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-mono text-muted">
                      ⏱ {formatSeconds(v.hero_start_seconds)}
                    </span>
                  )}
                  {v.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {VIDEO_TYPE_LABELS[v.type]}
                  {v.era_slug ? ` · ${eras.find((e) => e.slug === v.era_slug)?.name ?? v.era_slug}` : ""}
                  {v.tour_slug ? ` · 🎤 ${tours.find((t) => t.slug === v.tour_slug)?.name ?? v.tour_slug}` : ""}
                  {v.date ? ` · ${v.date}` : ""} · {parseSource(v.url).kind}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => quickToggleHero(v)}
                  title={v.is_hero ? "Remover de Hero" : "Definir como Hero principal"}
                  className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                    v.is_hero
                      ? "border-accent bg-accent/20 text-accent"
                      : "border-line text-muted hover:border-accent hover:text-text"
                  }`}
                >
                  🎬
                </button>
                <button
                  type="button"
                  onClick={() => quickToggleFeatured(v)}
                  title={v.featured ? "Remover de Destaques" : "Adicionar a Destaques"}
                  className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                    v.featured
                      ? "border-accent bg-accent/20 text-accent"
                      : "border-line text-muted hover:border-accent hover:text-text"
                  }`}
                >
                  ★
                </button>
                <button className={btnGhostCls} onClick={() => edit(v)}>
                  Editar
                </button>
                <button
                  className="rounded-md border border-line px-3 py-2 text-sm text-muted transition-colors hover:border-accent hover:text-accent"
                  onClick={() => remove(v)}
                >
                  Apagar
                </button>
              </div>
            </li>
          );
        })}
        {videos.length === 0 && (
          <li className="p-6 text-sm text-muted">
            Ainda sem vídeos — carrega em “+ Novo vídeo” e cola o primeiro link. 🐾
          </li>
        )}
        {videos.length > 0 && shown.length === 0 && (
          <li className="p-6 text-sm text-muted">Nenhum vídeo corresponde aos filtros atuais.</li>
        )}
      </ul>
    </div>
  );
}
