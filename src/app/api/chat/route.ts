import { buildSystemInstruction } from "@/lib/bot";
import { invalidateModel, resolveModel } from "@/lib/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

interface IncomingMessage {
  role?: string;
  text?: string;
}

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
}

// Lightweight per-IP sliding-window rate limiter (20 requests / 60s)
const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 20;
const rateBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (rateBuckets.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= MAX_REQ_PER_WINDOW) {
    rateBuckets.set(ip, hits);
    return true;
  }
  hits.push(now);
  rateBuckets.set(ip, hits);
  if (rateBuckets.size > 1000) {
    for (const [k, v] of rateBuckets) {
      if (v.every((t) => now - t >= WINDOW_MS)) rateBuckets.delete(k);
    }
  }
  return false;
}

function endpoint(model: string) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

export async function POST(req: Request) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    return new Response("Assistant is temporarily unavailable.", { status: 503 });
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  if (isRateLimited(ip)) {
    return new Response("Too many messages — please wait a moment and try again. 🐾", { status: 429 });
  }

  let body: { messages?: IncomingMessage[] };
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON body.", { status: 400 });
  }

  const messages = (body.messages ?? [])
    .filter(
      (m): m is Required<IncomingMessage> =>
        typeof m?.text === "string" && m.text.trim().length > 0,
    )
    .slice(-16)
    .map((m) => ({
      role: m.role === "model" || m.role === "assistant" ? "model" : "user",
      text: m.text.trim().slice(0, 1500),
    }));

  if (messages.length === 0) {
    return new Response("No messages provided.", { status: 400 });
  }

  const systemInstruction = await buildSystemInstruction();
  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: messages.map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    })),
    generationConfig: { temperature: 0.8, maxOutputTokens: 1024 },
  });

  const call = (model: string) =>
    fetch(endpoint(model), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": key,
      },
      body: payload,
    });

  let model = await resolveModel(key);
  if (!model) {
    return new Response("Assistant is temporarily unavailable. 🐾", { status: 502 });
  }
  let res = await call(model);
  if (res.status === 404 && !process.env.GEMINI_MODEL) {
    invalidateModel();
    const fresh = await resolveModel(key, true);
    if (fresh && fresh !== model) {
      model = fresh;
      res = await call(model);
    }
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[chat] Gemini HTTP ${res.status}:`, detail.slice(0, 200));
    return new Response("Mother Monster's assistant is taking a quick break — try again in a moment! 🐾", {
      status: 502,
    });
  }

  const data = (await res.json()) as GeminiResponse;
  const candidate = data.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

  if (!text.trim()) {
    return new Response("⚠️ No answer right now. Try rephrasing, Little Monster. 🐾", {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  return new Response(text, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
