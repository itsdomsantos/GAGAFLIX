/**
 * Real-media 9:16 Instagram Reel generator for GAGAFLIX (cloud-ready for GitHub Actions).
 *
 * Two modes:
 *  1. renderPerformanceReel({ video, era, outDir })
 *     - Downloads real Lady Gaga footage (1080p+/4K via yt-dlp)
 *     - Auto-crops any cinema letterbox, scales full-bleed 1080x1920 (lanczos, crf 17)
 *     - Keeps 100% ORIGINAL live audio (NO voiceover)
 *     - Clean Archivo text with drop shadow (zero black bars, NO Metal Mania on titles)
 *     - Appends the 2.5s Netflix-style metallic bass GAGAFLIX outro
 *
 *  2. renderNewsReel({ story, era, video, imageUrl, outDir })
 *     - Female English voiceover: ElevenLabs (eleven_turbo_v2_5) primary,
 *       with automatic fallback to edge-tts (en-GB-SoniaNeural) when credits run out
 *     - Pairs with real Lady Gaga footage from the matching era (or HD Ken Burns photo fallback
 *       if YouTube rate-limits a cloud runner IP)
 *     - Loud -11 LUFS voiceover + ducked background audio + 2.5s metallic GAGAFLIX outro
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { renderReelGraphic } from "./render.mjs";

const exec = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const OUTRO_PATH = join(HERE, "assets", "gagaflix-outro.mp4");
const FONT_PATH = join(HERE, "assets", "Archivo.ttf");

// Default ElevenLabs female editorial voice (Sarah - warm, clear English).
// Override anytime via GitHub Secret ELEVENLABS_VOICE_ID.
const DEFAULT_EL_VOICE = "EXAVITQu4vr4xnSDxMaL";
const DEFAULT_EL_MODEL = "eleven_v3";

/** Fix phonetic pronunciation for TTS only (on-screen text & captions stay "GAGAFLIX"). */
function prepareTtsText(raw, { allowAudioTags }) {
  // Two natural words ("Gaga flix") makes ElevenLabs & Edge-TTS pronounce "Gaga" naturally
  // like "Lady Gaga" without the robotic pause caused by hyphenated syllables.
  let t = String(raw ?? "").replace(/\bgagaflix\b/gi, "Gaga flix");
  if (!allowAudioTags) {
    // Strip ElevenLabs v3 [audio tags] so fallback voices never read them aloud
    t = t.replace(/\[[^\]]+\]\s*/g, "");
  }
  return t.replace(/\s+/g, " ").trim();
}

function escDrawtext(str) {
  return String(str ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\u2019")
    .replace(/%/g, "\\%")
    .replace(/[\r\n]+/g, " ")
    .trim();
}

function wrapLines(text, maxChars = 24, maxLines = 3) {
  const words = String(text ?? "").replace(/\s+/g, " ").trim().split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + " " + w).length <= maxChars) cur += " " + w;
    else {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function ffFontPath() {
  // Escape drive letter colon on Windows for ffmpeg drawtext fontfile=...
  return FONT_PATH.replace(/\\/g, "/").replace(/^([A-Za-z]):/, "$1\\:");
}

async function runFfmpeg(args) {
  await exec("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { maxBuffer: 20 * 1024 * 1024 });
}

async function probeDuration(file) {
  const { stdout } = await exec("ffprobe", [
    "-v", "error",
    "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1",
    file,
  ]);
  const d = parseFloat(stdout.trim());
  return Number.isFinite(d) ? d : 0;
}

/**
 * Synthesize female English voiceover.
 * Primary: ElevenLabs API. Automatic fallback: edge-tts (en-GB-SoniaNeural).
 */
export async function synthesizeVoiceover(text, outAudioPath) {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim() || DEFAULT_EL_VOICE;
  const primaryModel = process.env.ELEVENLABS_MODEL_ID?.trim() || DEFAULT_EL_MODEL;

  if (apiKey) {
    // Try primary model (eleven_v3 with audio tags), then retry SAME ElevenLabs voice
    // with eleven_multilingual_v2 if v3 rejects parameters/tier — ONLY fall back to
    // Edge-TTS when credits are exhausted (402/429) or key is invalid (401).
    const attempts =
      primaryModel === "eleven_v3"
        ? [
            { model: "eleven_v3", allowTags: true, bodyExtra: {} },
            {
              model: "eleven_multilingual_v2",
              allowTags: false,
              bodyExtra: { voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true } },
            },
          ]
        : [
            {
              model: primaryModel,
              allowTags: false,
              bodyExtra: { voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true } },
            },
          ];

    for (const att of attempts) {
      try {
        const elText = prepareTtsText(text, { allowAudioTags: att.allowTags });
        const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
          method: "POST",
          headers: {
            "xi-api-key": apiKey,
            "Content-Type": "application/json",
            Accept: "audio/mpeg",
          },
          body: JSON.stringify({ text: elText, model_id: att.model, ...att.bodyExtra }),
        });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 2000) {
            writeFileSync(outAudioPath, buf);
            console.log(`✓ TTS generated via ElevenLabs (voice=${voiceId}, model=${att.model})`);
            return { provider: "elevenlabs", model: att.model, voiceId, path: outAudioPath };
          }
        } else {
          const errTxt = await res.text().catch(() => "");
          console.warn(`⚠ ElevenLabs (${att.model}, voice=${voiceId}) returned ${res.status}: ${errTxt.slice(0, 220)}`);
          // Out of credits or invalid key -> stop retrying ElevenLabs and fall back to Edge-TTS
          if (res.status === 401 || res.status === 402 || res.status === 429) break;
        }
      } catch (err) {
        console.warn(`⚠ ElevenLabs (${att.model}) network error: ${err.message}`);
      }
    }
  } else {
    console.log("ℹ ELEVENLABS_API_KEY not set — using free Edge-TTS female fallback (en-GB-SoniaNeural)");
  }

  // Fallback: edge-tts (installed in GitHub Actions via pip install edge-tts)
  const fallbackVoice = process.env.FALLBACK_TTS_VOICE?.trim() || "en-GB-SoniaNeural";
  const fallbackText = prepareTtsText(text, { allowAudioTags: false });
  await exec("edge-tts", ["--voice", fallbackVoice, "--rate=+4%", "--text", fallbackText, "--write-media", outAudioPath], {
    maxBuffer: 10 * 1024 * 1024,
  });
  console.log(`✓ TTS generated via Edge-TTS fallback (${fallbackVoice})`);
  return { provider: "edge-tts", path: outAudioPath };
}

/**
 * Download highest-quality (4K/1080p) MP4 from YouTube using yt-dlp.
 * Tries multiple YouTube player clients (and optional YT_COOKIES secret) so
 * cloud runners succeed reliably. Returns file path or null if blocked.
 */
async function downloadYoutubeClip(url, outFile) {
  if (!url) return null;
  // Prefer crisp 1080p-4K video streams so vertical 9:16 crops stay sharp
  const fmt = "bv*[height>=1080][height<=2160]+ba/bv*[height>=720]+ba/bv*+ba/b";
  const targetFile = outFile.replace(/\.mp4$/i, ".mkv");

  let cookiesFile = process.env.YT_COOKIES_PATH || "";
  if (!cookiesFile && process.env.YT_COOKIES?.trim()) {
    cookiesFile = join(dirname(outFile), ".yt-cookies.txt");
    writeFileSync(cookiesFile, process.env.YT_COOKIES.trim() + "\n", { mode: 0o600 });
  }

  // Try with YT_COOKIES first, then automatically fall back to cookie-less mobile/VR clients
  // in case YouTube rotated/expired the exported session cookie.
  const attemptPlan = cookiesFile
    ? [
        { client: "default", useCookies: true },
        { client: "web", useCookies: true },
        { client: "mweb", useCookies: true },
        { client: "android_vr", useCookies: false },
        { client: "ios", useCookies: false },
        { client: "tv_embedded", useCookies: false },
      ]
    : [
        { client: "android_vr", useCookies: false },
        { client: "ios", useCookies: false },
        { client: "tv_embedded", useCookies: false },
        { client: "mweb", useCookies: false },
        { client: "web", useCookies: false },
      ];

  for (const { client, useCookies } of attemptPlan) {
    const args = [
      "--no-playlist",
      "--no-warnings",
      "--js-runtimes", "node",
      "--remote-components", "ejs:github",
      "-f", fmt,
      "--merge-output-format", "mkv",
      "-o", targetFile,
    ];
    if (client !== "default") {
      args.push("--extractor-args", `youtube:player_client=${client}`);
    }
    if (useCookies && cookiesFile && existsSync(cookiesFile)) {
      args.unshift("--cookies", cookiesFile);
    }
    args.push(url);

    try {
      await exec("yt-dlp", args, { maxBuffer: 20 * 1024 * 1024, timeout: 180_000 });
      if (existsSync(targetFile)) {
        console.log(`✓ yt-dlp downloaded via client=${client} (cookies=${useCookies})`);
        return targetFile;
      }
      if (existsSync(outFile)) {
        console.log(`✓ yt-dlp downloaded via client=${client} (cookies=${useCookies})`);
        return outFile;
      }
    } catch (err) {
      const detail = (err.stderr || err.message || "").replace(/\s+/g, " ").trim().slice(0, 220);
      console.warn(`⚠ yt-dlp (${client}, cookies=${useCookies}) failed for ${url}: ${detail}`);
    }
  }
  return null;
}

/**
 * Detect cinema letterbox bars in a sample window so 2.39:1 trailers never leave black stripes.
 */
async function detectCropFilter(videoPath, startSec) {
  try {
    const { stderr } = await exec("ffmpeg", [
      "-ss", String(startSec),
      "-t", "3",
      "-i", videoPath,
      "-vf", "cropdetect=24:16:0",
      "-f", "null",
      "-",
    ]);
    const matches = [...stderr.matchAll(/crop=(\d+:\d+:\d+:\d+)/g)];
    if (!matches.length) return null;
    const last = matches[matches.length - 1][1];
    const [w, h] = last.split(":").map(Number);
    // Only apply if crop removes genuine bars while keeping a sensible aspect ratio
    if (w >= 480 && h >= 360) return `crop=${last}`;
  } catch {
    // ignore
  }
  return null;
}

/** Format seconds as ASS timestamp H:MM:SS.cc */
function assTime(sec) {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const cs = Math.min(99, Math.round((rem - whole) * 100));
  return `${h}:${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/**
 * Generate natural, well-timed synced voiceover captions (.ass) for 1080x1920 Reels.
 * Uses clean 46px Archivo so full phrases (5-7 words) fit naturally without lag.
 * Strips [audio tags] and keeps "GAGAFLIX" spelled cleanly on screen.
 */
function writeVoiceoverAss(rawScript, audioDurationSec, assPath) {
  const display = String(rawScript ?? "")
    .replace(/\[[^\]]+\]\s*/g, "")
    .replace(/\bgah-?gah-?flix\b/gi, "GAGAFLIX")
    .replace(/\bgaga\s+flix\b/gi, "GAGAFLIX")
    .replace(/\bgagaflix\b/gi, "GAGAFLIX")
    .replace(/\s+/g, " ")
    .trim();

  const words = display.split(" ").filter(Boolean);
  const chunks = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    const endsSentence = /[.!?—]$/.test(w) || /\.\.\.$/.test(w);
    const endsComma = /[,;:]$/.test(w);
    const curLen = cur.join(" ").length;
    if (cur.length >= 7 || (cur.length >= 3 && endsSentence) || (cur.length >= 4 && endsComma) || curLen >= 38) {
      chunks.push(cur.join(" "));
      cur = [];
    }
  }
  if (cur.length) chunks.push(cur.join(" "));

  const weights = chunks.map((c) => c.length + (/[.!?]$/.test(c) ? 6 : /[,—]$/.test(c) ? 3 : 0));
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  const startOffset = 0.04;
  const usableDur = Math.max(1.5, audioDurationSec - 0.12);

  let cursor = startOffset;
  const events = chunks.map((chunk, i) => {
    const seg = (weights[i] / totalW) * usableDur;
    const t0 = cursor;
    const t1 = i === chunks.length - 1 ? audioDurationSec : cursor + seg;
    cursor = t1;
    const safe = chunk.replace(/\\/g, "").replace(/\{/g, "(").replace(/\}/g, ")");
    return `Dialogue: 0,${assTime(t0)},${assTime(t1)},Caption,,0,0,0,,${safe}`;
  });

  const ass = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1080",
    "PlayResY: 1920",
    "WrapStyle: 2",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Caption,Archivo,46,&H00FFFFFF,&H00FFFFFF,&H000A0A0D,&H80000000,-1,0,0,0,100,100,0.4,0,1,4,2,2,72,72,415,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    "",
  ].join("\n");

  writeFileSync(assPath, ass, "utf8");
  return assPath;
}

function ffEscapePath(p) {
  return p.replace(/\\/g, "/").replace(/^([A-Za-z]):/, "$1\\:").replace(/'/g, "\\'");
}

function hexToFfmpeg(hex, fallback = "0xE04E20") {
  const m = String(hex ?? "").trim().match(/^#?([0-9a-f]{6})$/i);
  return m ? `0x${m[1].toUpperCase()}` : fallback;
}

/**
 * Build editorial GAGAFLIX overlay matching the approved high-contrast layout
 * (clean Archivo font — NEVER Metal Mania):
 *  - Top solid accent bar (era color / #E04E20) with crisp black uppercase label
 *  - Bold 2-tone Archivo headline (Line 1 white, Line 2 accent color, dark outline)
 *  - Bottom framed dark CTA pill with thin accent border (FULL ARCHIVE · GAGAFLIX.COM)
 */
function buildTextOverlays({ pill, headlineLines, subtitle, accent = "#E04E20", topHeadline = false }) {
  const font = ffFontPath();
  const acc = hexToFfmpeg(accent);
  const filters = [];

  if (topHeadline) {
    // Instagram 3:4 profile grid safe zone is y=240..1680 inside 1080x1920!
    // Keep pill, 2-tone headline AND bottom CTA strictly inside y=285..1625 so NOTHING is ever cropped.
    if (pill) {
      filters.push(
        `drawtext=fontfile='${font}':text='${escDrawtext(pill.toUpperCase())}':fontcolor=0x0A0A0D:fontsize=29:x=(w-text_w)/2:y=290:box=1:boxcolor=${acc}@0.96:boxborderw=16`,
      );
    }

    // 2. High-contrast 2-tone Archivo headline (Line 1 white, Line 2+ accent orange/era color)
    const startY = 372;
    headlineLines.forEach((line, idx) => {
      const color = idx === 0 ? "white" : acc;
      filters.push(
        `drawtext=fontfile='${font}':text='${escDrawtext(line.toUpperCase())}':fontcolor=${color}:fontsize=70:x=(w-text_w)/2:y=${startY + idx * 78}:borderw=4:bordercolor=black@0.88:shadowcolor=black@0.85:shadowx=0:shadowy=5`,
      );
    });

    // 3. Bottom framed CTA bar (inside 3:4 grid safe zone AND above IG Reels bottom UI)
    if (subtitle) {
      const boxW = 700;
      const boxH = 62;
      const boxX = Math.round((1080 - boxW) / 2);
      const boxY = 1560;
      filters.push(`drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=black@0.68:t=fill`);
      filters.push(`drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=${acc}@0.95:t=3`);
      filters.push(
        `drawtext=fontfile='${font}':text='${escDrawtext(subtitle.toUpperCase())}':fontcolor=white:fontsize=28:x=(w-text_w)/2:y=${boxY + 18}:shadowcolor=black@0.8:shadowx=0:shadowy=2`,
      );
    }
  } else {
    // Live Performance Reel (no voiceover): strictly inside 3:4 profile grid safe zone (y=290..1620)
    if (pill) {
      filters.push(
        `drawtext=fontfile='${font}':text='${escDrawtext(pill.toUpperCase())}':fontcolor=0x0A0A0D:fontsize=29:x=(w-text_w)/2:y=290:box=1:boxcolor=${acc}@0.96:boxborderw=16`,
      );
    }
    const baseY = 1360 - (headlineLines.length - 1) * 82;
    headlineLines.forEach((line, idx) => {
      const color = idx === 0 ? "white" : acc;
      filters.push(
        `drawtext=fontfile='${font}':text='${escDrawtext(line.toUpperCase())}':fontcolor=${color}:fontsize=74:x=(w-text_w)/2:y=${baseY + idx * 82}:borderw=4:bordercolor=black@0.88:shadowcolor=black@0.85:shadowx=0:shadowy=5`,
      );
    });
    if (subtitle) {
      const boxW = 700;
      const boxH = 62;
      const boxX = Math.round((1080 - boxW) / 2);
      const boxY = 1560;
      filters.push(`drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=black@0.68:t=fill`);
      filters.push(`drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=${acc}@0.95:t=3`);
      filters.push(
        `drawtext=fontfile='${font}':text='${escDrawtext(subtitle.toUpperCase())}':fontcolor=white:fontsize=28:x=(w-text_w)/2:y=${boxY + 18}:shadowcolor=black@0.8:shadowx=0:shadowy=2`,
      );
    }
  }

  return filters;
}

/** Concat main 1080x1920 30fps segment with the 2.5s metallic GAGAFLIX outro. */
async function appendOutro(mainClip, finalOut) {
  if (!existsSync(OUTRO_PATH)) {
    throw new Error(`Missing outro asset: ${OUTRO_PATH}`);
  }
  // Normalize outro stream params (1080x1920, 30fps, 48kHz stereo) and concat cleanly
  await runFfmpeg([
    "-i", mainClip,
    "-i", OUTRO_PATH,
    "-filter_complex",
    "[0:v]fps=30,scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p[v0];" +
      "[1:v]fps=30,scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p[v1];" +
      "[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a0];" +
      "[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a1];" +
      "[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]",
    "-map", "[v]",
    "-map", "[a]",
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "17",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "192k",
    "-movflags", "+faststart",
    finalOut,
  ]);
}

/** Extract a clean JPEG cover frame from the rendered Reel. */
async function extractCover(videoPath, coverPath, sec = 2.0) {
  await runFfmpeg(["-ss", String(sec), "-i", videoPath, "-vframes", "1", "-q:v", "2", coverPath]);
}

/** Clean noisy YouTube tags/dates/emojis from titles so Reel headlines read like magazine copy. */
export function cleanEditorialTitle(raw) {
  return String(raw ?? "")
    .replace(/^Lady Gaga\s*[-—–:]\s*/i, "")
    .replace(/\s*[\(\[]\s*(official\s*(music\s*)?video|full\s*hd|hd|4k|1080p|remastered|audio|lyric video|live\s*hd|january|february|march|april|may|june|july|august|september|october|november|december)[^\)\]]*[\)\]]/gi, "")
    .replace(/\s+\|\s+.*$/, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 1. LIVE PERFORMANCE REEL (original live audio, NO voiceover).
 * Uses the exact Chrome-Gothic template.html transparent PNG overlay + dedicated grid-safe cover.
 */
export async function renderPerformanceReel({ video, era, headline, outDir, browser }) {
  mkdirSync(outDir, { recursive: true });
  const rawPath = join(outDir, "source.mp4");
  const downloaded = await downloadYoutubeClip(video.url, rawPath);
  if (!downloaded) return null;

  const totalDur = await probeDuration(downloaded);
  const clipDur = Math.min(22, Math.max(12, totalDur - 10));
  const startSec = totalDur > 60 ? Math.min(Math.round(totalDur * 0.35), totalDur - clipDur - 5) : Math.min(10, Math.max(0, totalDur - clipDur));

  const crop = await detectCropFilter(downloaded, startSec);
  const cleanTitle = headline || cleanEditorialTitle(video.title);
  const accent = era?.accent || "#E04E20";
  const metaRight = [era?.name ? `${era.name} era` : null, video.date?.slice(0, 4)].filter(Boolean).join(" · ");

  // Render transparent 1080x1920 Chrome-Gothic overlay matching @gagaflixofficial grid
  const overlayPng = join(outDir, "overlay.png");
  await renderReelGraphic(
    "reel-overlay",
    {
      accent,
      pill: "Live archive",
      metaRight,
      title: cleanTitle,
      footRight: "Watch on gagaflix.com",
    },
    overlayPng,
    browser,
  );

  // Prepare cropped full-bleed base video
  const baseClip = join(outDir, "base.mp4");
  const baseVf = [
    ...(crop ? [crop] : []),
    "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos",
    "crop=1080:1920",
    "fps=30",
    "setsar=1",
    "format=yuv420p",
  ].join(",");

  await runFfmpeg([
    "-ss", String(startSec),
    "-t", String(clipDur),
    "-i", downloaded,
    "-vf", baseVf,
    "-af", `loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.3,afade=t=out:st=${Math.max(1, clipDur - 0.5).toFixed(2)}:d=0.5`,
    "-c:v", "libx264",
    "-preset", "fast",
    "-crf", "17",
    "-c:a", "aac",
    "-b:a", "192k",
    baseClip,
  ]);

  // Composite transparent Chrome-Gothic overlay on top of video
  const mainClip = join(outDir, "main.mp4");
  await runFfmpeg([
    "-i", baseClip,
    "-i", overlayPng,
    "-filter_complex",
    `[0:v][1:v]overlay=0:0:format=auto,fade=t=out:st=${Math.max(1, clipDur - 0.5).toFixed(2)}:d=0.5,format=yuv420p[v]`,
    "-map", "[v]",
    "-map", "0:a",
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "17",
    "-c:a", "copy",
    mainClip,
  ]);

  // Dedicated catchy grid-safe cover from clean video frame
  const rawFrame = join(outDir, "cover-raw.jpg");
  await extractCover(baseClip, rawFrame, 2.5);
  const cover = join(outDir, "cover.jpg");
  await renderReelGraphic(
    "reel-cover",
    {
      image: rawFrame,
      accent,
      pill: "From the vault",
      metaRight,
      kicker: "Live performance",
      title: cleanTitle,
      sub: [video.event, video.date?.slice(0, 4), era?.name && `${era.name} era`].filter(Boolean).join("  ·  "),
      footRight: "Watch on gagaflix.com",
    },
    cover,
    browser,
  );

  const finalVideo = join(outDir, "reel.mp4");
  await appendOutro(mainClip, finalVideo);
  return { video: finalVideo, cover, mode: "performance" };
}

/**
 * 2. NEWS / SPOTLIGHT REEL (ElevenLabs v3 voiceover + 3 real matching HD video cuts +
 *    Chrome-Gothic template.html transparent overlay + clean white synced subtitles +
 *    dedicated grid-safe cover + metallic GAGAFLIX outro).
 */
export async function renderNewsReel({ story, era, videos = [], video, headline, voiceoverScript, outDir, browser }) {
  mkdirSync(outDir, { recursive: true });
  const cleanTitle = headline || cleanEditorialTitle(story.title);
  const script =
    voiceoverScript ||
    [
      `[excited] ${cleanTitle}.`,
      story.summary ? `[curious] ${story.summary.replace(/\s+/g, " ").trim()}` : "",
      "[warmly] Watch every Lady Gaga era and performance free on Gagaflix... link in bio.",
    ]
      .filter(Boolean)
      .join(" ");

  const voPath = join(outDir, "voiceover.mp3");
  const tts = await synthesizeVoiceover(script, voPath);
  const voDur = Math.max(9, (await probeDuration(voPath)) + 0.7);
  const totalClipDur = Math.min(32, voDur);

  const pool = [...videos, ...(video ? [video] : [])].filter((v, i, arr) => v?.url && arr.findIndex((x) => x.url === v.url) === i);
  const downloadedClips = [];
  for (const cand of pool) {
    if (downloadedClips.length >= 3) break;
    const rawPath = join(outDir, `bg-${downloadedClips.length + 1}.mp4`);
    console.log(`Downloading matching B-roll (${downloadedClips.length + 1}/3): ${cand.title}`);
    const file = await downloadYoutubeClip(cand.url, rawPath);
    if (file) downloadedClips.push({ file, title: cand.title });
  }

  if (!downloadedClips.length) {
    throw new Error(
      "Não foi possível descarregar vídeos reais do YouTube para este Reel (verifica se o secret YT_COOKIES está atualizado).",
    );
  }

  const fadeDur = 0.4;
  const n = downloadedClips.length;
  const segDur = (totalClipDur + fadeDur * (n - 1)) / n;
  const normClips = [];

  for (let i = 0; i < n; i++) {
    const src = downloadedClips[i].file;
    const dur = await probeDuration(src);
    const ratio = [0.28, 0.48, 0.62][i % 3];
    const startSec = dur > segDur + 20 ? Math.min(Math.round(dur * ratio), dur - segDur - 5) : Math.max(0, Math.min(8, dur - segDur));
    const crop = await detectCropFilter(src, startSec);
    const outSeg = join(outDir, `seg-${i + 1}.mp4`);

    const vf = [
      ...(crop ? [crop] : []),
      "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos",
      "crop=1080:1920",
      "fps=30",
      "setsar=1",
      "format=yuv420p",
    ].join(",");

    await runFfmpeg([
      "-ss", String(startSec),
      "-t", segDur.toFixed(2),
      "-i", src,
      "-vf", vf,
      "-af", "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "17",
      "-c:a", "aac",
      "-b:a", "192k",
      outSeg,
    ]);
    normClips.push(outSeg);
  }

  const stitched = join(outDir, "stitched.mp4");
  if (normClips.length === 1) {
    await runFfmpeg(["-i", normClips[0], "-c", "copy", stitched]);
  } else {
    const inputs = normClips.flatMap((c) => ["-i", c]);
    let vChain = "";
    let aChain = "";
    let curV = "0:v";
    let curA = "0:a";
    for (let i = 1; i < normClips.length; i++) {
      const offset = (segDur * i - fadeDur * i).toFixed(2);
      const nextV = i === normClips.length - 1 ? "vout" : `v${i}`;
      const nextA = i === normClips.length - 1 ? "aout" : `a${i}`;
      vChain += `[${curV}][${i}:v]xfade=transition=fade:duration=${fadeDur}:offset=${offset}[${nextV}];`;
      aChain += `[${curA}][${i}:a]acrossfade=d=${fadeDur}[${nextA}];`;
      curV = nextV;
      curA = nextA;
    }
    await runFfmpeg([
      ...inputs,
      "-filter_complex",
      (vChain + aChain).replace(/;$/, ""),
      "-map", "[vout]",
      "-map", "[aout]",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "17",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "192k",
      stitched,
    ]);
  }

  // Render transparent 1080x1920 Chrome-Gothic overlay matching @gagaflixofficial grid
  const accent = era?.accent || "#E04E20";
  const isArchive = story.outlet === "GAGAFLIX ARCHIVE";
  const pill = isArchive ? "From the archive" : "Gaga news";
  const metaRight = era ? `${era.name} era` : story.outlet;
  const overlayPng = join(outDir, "overlay.png");
  await renderReelGraphic(
    "reel-overlay",
    {
      accent,
      pill,
      metaRight,
      title: cleanTitle,
      footRight: "Watch on gagaflix.com",
    },
    overlayPng,
    browser,
  );

  // Clean white synced voiceover subtitles (positioned cleanly above the GAGAFLIX footer)
  const assPath = writeVoiceoverAss(script, totalClipDur, join(outDir, "captions.ass"));
  const fontsDir = ffEscapePath(join(HERE, "assets"));
  const assFilter = `ass='${ffEscapePath(assPath)}':fontsdir='${fontsDir}'`;

  const mainClip = join(outDir, "main.mp4");
  await runFfmpeg([
    "-i", stitched,
    "-i", overlayPng,
    "-i", voPath,
    "-filter_complex",
    `[0:v][1:v]overlay=0:0:format=auto,${assFilter},fade=t=out:st=${Math.max(1, totalClipDur - 0.4).toFixed(2)}:d=0.4,format=yuv420p[v];` +
      "[0:a]volume=0.12,aresample=48000[bg];" +
      "[2:a]loudnorm=I=-11:TP=-1.0:LRA=7,aresample=48000[vo];" +
      "[bg][vo]amix=inputs=2:duration=longest:dropout_transition=2,afade=t=out:st=" +
      Math.max(1, totalClipDur - 0.4).toFixed(2) +
      ":d=0.4[a]",
    "-map", "[v]",
    "-map", "[a]",
    "-t", totalClipDur.toFixed(2),
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "17",
    "-c:a", "aac",
    "-b:a", "192k",
    mainClip,
  ]);

  // Dedicated catchy subtitle-free Reel cover matching @gagaflixofficial grid (3:4 safe!)
  const rawFrame = join(outDir, "cover-raw.jpg");
  await extractCover(stitched, rawFrame, 1.8);
  const cover = join(outDir, "cover.jpg");
  await renderReelGraphic(
    "reel-cover",
    {
      image: rawFrame,
      accent,
      pill,
      metaRight,
      kicker: isArchive ? (era ? `${era.name} era` : "Gagaflix spotlight") : story.outlet,
      title: cleanTitle,
      sub: isArchive ? "Full archive · gagaflix.com" : `Source: ${story.outlet}`,
      footRight: "Watch on gagaflix.com",
    },
    cover,
    browser,
  );

  const finalVideo = join(outDir, "reel.mp4");
  await appendOutro(mainClip, finalVideo);
  return { video: finalVideo, cover, mode: "news-reel", ttsProvider: tts.provider, clipsUsed: normClips.length };
}

/**
 * 3. TOP 5 COUNTDOWN REEL (#5 -> #1 real HD Lady Gaga clips + ElevenLabs v3 voiceover +
 *    per-clip rank indicator + Chrome-Gothic overlay + synced subtitles + metallic outro).
 */
export async function renderTop5Reel({ themeTitle, items = [], headline, voiceoverScript, accent = "#E04E20", outDir, browser }) {
  mkdirSync(outDir, { recursive: true });
  const cleanTheme = headline || themeTitle || "Top 5 Lady Gaga Moments";
  const downloadedClips = [];

  for (const item of items) {
    if (downloadedClips.length >= 5) break;
    if (!item?.video?.url) continue;
    const rawPath = join(outDir, `top-${downloadedClips.length + 1}.mp4`);
    console.log(`Downloading Top 5 clip (${downloadedClips.length + 1}/5): ${item.cleanTitle}`);
    const file = await downloadYoutubeClip(item.video.url, rawPath);
    if (file) downloadedClips.push({ ...item, file });
  }

  if (downloadedClips.length < 3) {
    throw new Error("Não foi possível descarregar clipes suficientes do YouTube para o Top 5 Reel.");
  }

  const count = downloadedClips.length;
  const fallbackScript = [
    `[excited] ${cleanTheme}.`,
    ...downloadedClips.map((c, idx) => `Number ${count - idx}: ${c.cleanTitle}.`),
    "[curious] Do you agree with number one? [warmly] Watch them all free on Gagaflix... link in bio.",
  ].join(" ");
  const script = voiceoverScript || fallbackScript;

  const voPath = join(outDir, "voiceover.mp3");
  const tts = await synthesizeVoiceover(script, voPath);
  const voDur = Math.max(15, (await probeDuration(voPath)) + 0.8);
  const totalClipDur = Math.min(38, voDur);

  const fadeDur = 0.35;
  const segDur = (totalClipDur + fadeDur * (count - 1)) / count;
  const font = ffFontPath();
  const acc = hexToFfmpeg(accent);
  const normClips = [];

  for (let i = 0; i < count; i++) {
    const entry = downloadedClips[i];
    const rankNum = count - i; // counts down #5 -> #1
    const dur = await probeDuration(entry.file);
    const startSec = dur > segDur + 25 ? Math.min(Math.round(dur * 0.38), dur - segDur - 5) : Math.max(0, Math.min(8, dur - segDur));
    const crop = await detectCropFilter(entry.file, startSec);
    const outSeg = join(outDir, `rank-${rankNum}.mp4`);
    const labelText = escDrawtext(`#${rankNum}  ${entry.cleanTitle.slice(0, 34).toUpperCase()}`);

    const vf = [
      ...(crop ? [crop] : []),
      "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos",
      "crop=1080:1920",
      "fps=30",
      "setsar=1",
      // Crisp countdown badge strictly inside IG 3:4 safe zone (below top headline, above captions)
      `drawtext=fontfile='${font}':text='${labelText}':fontcolor=white:fontsize=34:x=(w-text_w)/2:y=560:box=1:boxcolor=black@0.72:boxborderw=14:borderw=2:bordercolor=${acc}@0.95`,
      "format=yuv420p",
    ].join(",");

    await runFfmpeg([
      "-ss", String(startSec),
      "-t", segDur.toFixed(2),
      "-i", entry.file,
      "-vf", vf,
      "-af", "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "17",
      "-c:a", "aac",
      "-b:a", "192k",
      outSeg,
    ]);
    normClips.push(outSeg);
  }

  const stitched = join(outDir, "stitched.mp4");
  const inputs = normClips.flatMap((c) => ["-i", c]);
  let vChain = "";
  let aChain = "";
  let curV = "0:v";
  let curA = "0:a";
  for (let i = 1; i < normClips.length; i++) {
    const offset = (segDur * i - fadeDur * i).toFixed(2);
    const nextV = i === normClips.length - 1 ? "vout" : `v${i}`;
    const nextA = i === normClips.length - 1 ? "aout" : `a${i}`;
    vChain += `[${curV}][${i}:v]xfade=transition=fade:duration=${fadeDur}:offset=${offset}[${nextV}];`;
    aChain += `[${curA}][${i}:a]acrossfade=d=${fadeDur}[${nextA}];`;
    curV = nextV;
    curA = nextA;
  }
  await runFfmpeg([
    ...inputs,
    "-filter_complex",
    (vChain + aChain).replace(/;$/, ""),
    "-map", "[vout]",
    "-map", "[aout]",
    "-c:v", "libx264",
    "-preset", "fast",
    "-crf", "17",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "192k",
    stitched,
  ]);

  const overlayPng = join(outDir, "overlay.png");
  await renderReelGraphic(
    "reel-overlay",
    {
      accent,
      pill: `Top ${count} countdown`,
      metaRight: "Gagaflix Originals",
      title: cleanTheme,
      footRight: "Watch on gagaflix.com",
    },
    overlayPng,
    browser,
  );

  const assPath = writeVoiceoverAss(script, totalClipDur, join(outDir, "captions.ass"));
  const fontsDir = ffEscapePath(join(HERE, "assets"));
  const assFilter = `ass='${ffEscapePath(assPath)}':fontsdir='${fontsDir}'`;

  const mainClip = join(outDir, "main.mp4");
  await runFfmpeg([
    "-i", stitched,
    "-i", overlayPng,
    "-i", voPath,
    "-filter_complex",
    `[0:v][1:v]overlay=0:0:format=auto,${assFilter},fade=t=out:st=${Math.max(1, totalClipDur - 0.4).toFixed(2)}:d=0.4,format=yuv420p[v];` +
      "[0:a]volume=0.14,aresample=48000[bg];" +
      "[2:a]loudnorm=I=-11:TP=-1.0:LRA=7,aresample=48000[vo];" +
      "[bg][vo]amix=inputs=2:duration=longest:dropout_transition=2,afade=t=out:st=" +
      Math.max(1, totalClipDur - 0.4).toFixed(2) +
      ":d=0.4[a]",
    "-map", "[v]",
    "-map", "[a]",
    "-t", totalClipDur.toFixed(2),
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "17",
    "-c:a", "aac",
    "-b:a", "192k",
    mainClip,
  ]);

  const rawFrame = join(outDir, "cover-raw.jpg");
  await extractCover(normClips[normClips.length - 1], rawFrame, 1.5);
  const cover = join(outDir, "cover.jpg");
  await renderReelGraphic(
    "reel-cover",
    {
      image: rawFrame,
      accent,
      pill: `Top ${count}`,
      metaRight: "Gagaflix Originals",
      kicker: "Countdown",
      title: cleanTheme,
      sub: "Do you agree with #1? · gagaflix.com",
      footRight: "Watch on gagaflix.com",
    },
    cover,
    browser,
  );

  const finalVideo = join(outDir, "reel.mp4");
  await appendOutro(mainClip, finalVideo);
  return { video: finalVideo, cover, mode: "top5-reel", ttsProvider: tts.provider, clipsUsed: normClips.length };
}

/**
 * 4. CUSTOM UPLOADED VIDEO REEL (user uploads a raw clip directly from /admin/automation).
 *    Zero YouTube/yt-dlp dependency! Supports three modes:
 *      - "narrated" with voStartSec > 0 (HYBRID): keeps 100% original audio from 0..voStartSec,
 *        then mutes original audio, AUTO-EXTENDS the final clip to fit Sarah's ElevenLabs v3
 *        voiceover cleanly (never cutting off her voice!), adds white synced captions ONLY
 *        during the voiceover part + Chrome-Gothic overlay + close-up 3:4 cover + GAGAFLIX outro.
 *      - "narrated" with voStartSec = 0: narrates full clip (auto-looping if shorter than VO).
 *      - "original": keeps 100% original video audio (-14 LUFS) + overlay + cover + outro.
 */
export async function renderCustomVideoReel({
  videoUrl,
  title,
  summary,
  mode = "narrated",
  voStartSec = 0,
  headline,
  voiceoverScript,
  accent = "#E04E20",
  outDir,
  browser,
}) {
  mkdirSync(outDir, { recursive: true });
  const rawPath = join(outDir, "custom-source.mp4");
  const res = await fetch(videoUrl);
  if (!res.ok) throw new Error(`Failed to download uploaded video (${res.status}): ${videoUrl}`);
  writeFileSync(rawPath, Buffer.from(await res.arrayBuffer()));

  const srcDur = await probeDuration(rawPath);
  if (!srcDur || srcDur < 1) throw new Error("Uploaded video file could not be read by ffprobe.");

  const { stdout: aProbe } = await exec("ffprobe", [
    "-v", "error",
    "-select_streams", "a",
    "-show_entries", "stream=codec_type",
    "-of", "csv=p=0",
    rawPath,
  ]);
  const hasAudio = Boolean(aProbe.trim());

  const cleanTitle = cleanEditorialTitle(headline || title || "Lady Gaga News");
  const crop = await detectCropFilter(rawPath, Math.min(2, Math.max(0, srcDur / 3)));
  const baseVf = [
    ...(crop ? [crop] : []),
    "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos",
    "crop=1080:1920",
    "fps=30",
    "setsar=1",
    "format=yuv420p",
  ].join(",");

  const isNarrated = mode !== "original";
  const cutSec = isNarrated && Number.isFinite(voStartSec) && voStartSec > 0.5 && voStartSec < srcDur - 0.5 ? voStartSec : 0;
  const pill = isNarrated ? "Gaga news" : "Live archive";
  const metaRight = "";

  const overlayPng = join(outDir, "overlay.png");
  await renderReelGraphic(
    "reel-overlay",
    {
      accent,
      pill,
      metaRight,
      title: cleanTitle,
      footRight: "Watch on gagaflix.com",
    },
    overlayPng,
    browser,
  );

  const mainClip = join(outDir, "main.mp4");
  const baseForCover = join(outDir, "base.mp4");
  let ttsProvider = null;

  if (isNarrated && cutSec > 0) {
    // HYBRID MODE: 0..cutSec keeps 100% original audio; cutSec..end mutes original audio
    // and auto-extends the final clip smoothly to fit the full ElevenLabs v3 voiceover!
    const script =
      voiceoverScript ||
      [
        `[excited] ${cleanTitle}.`,
        summary ? `[curious] ${summary.replace(/\s+/g, " ").trim()}` : "",
        "[warmly] Watch every Lady Gaga era and moment free on Gagaflix... link in bio.",
      ]
        .filter(Boolean)
        .join(" ");

    const voPath = join(outDir, "voiceover.mp3");
    const tts = await synthesizeVoiceover(script, voPath);
    ttsProvider = tts.provider;
    const rawVoDur = Math.max(4.0, await probeDuration(voPath));
    const voDur = rawVoDur + 0.55;

    const part1 = join(outDir, "hybrid-p1.mp4");
    const part2Raw = join(outDir, "hybrid-p2-raw.mp4");
    const part2Ext = join(outDir, "hybrid-p2-ext.mp4");

    // Part 1: original footage + 100% original audio (-14 LUFS)
    await runFfmpeg([
      "-t", cutSec.toFixed(2),
      "-i", rawPath,
      ...(hasAudio ? [] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]),
      "-vf", baseVf,
      ...(hasAudio
        ? ["-af", `loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,afade=t=out:st=${Math.max(0.5, cutSec - 0.25).toFixed(2)}:d=0.25`]
        : ["-map", "0:v", "-map", "1:a"]),
      "-c:v", "libx264", "-preset", "fast", "-crf", "17",
      "-c:a", "aac", "-b:a", "192k",
      part1,
    ]);

    // Extract raw final clip (cutSec..end) video-only, then auto-loop/extend to exact voDur!
    await runFfmpeg([
      "-ss", cutSec.toFixed(2),
      "-i", rawPath,
      "-vf", baseVf,
      "-an",
      "-c:v", "libx264", "-preset", "fast", "-crf", "17",
      part2Raw,
    ]);
    const tailDur = await probeDuration(part2Raw);

    const assPath = writeVoiceoverAss(script, rawVoDur, join(outDir, "captions.ass"));
    const fontsDir = ffEscapePath(join(HERE, "assets"));
    const assFilter = `ass='${ffEscapePath(assPath)}':fontsdir='${fontsDir}'`;

    await runFfmpeg([
      ...(tailDur < voDur ? ["-stream_loop", "-1"] : []),
      "-i", part2Raw,
      "-i", voPath,
      "-t", voDur.toFixed(2),
      "-filter_complex",
      `[0:v]fps=30,${assFilter},fade=t=out:st=${Math.max(0.5, voDur - 0.35).toFixed(2)}:d=0.35,format=yuv420p[v];` +
        `[1:a]loudnorm=I=-11:TP=-1.0:LRA=7,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,afade=t=out:st=${Math.max(0.5, voDur - 0.35).toFixed(2)}:d=0.35[a]`,
      "-map", "[v]", "-map", "[a]",
      "-c:v", "libx264", "-preset", "fast", "-crf", "17",
      "-c:a", "aac", "-b:a", "192k",
      part2Ext,
    ]);

    // Concat Part 1 + Part 2 and apply transparent Chrome-Gothic overlay on top
    await runFfmpeg([
      "-i", part1,
      "-i", part2Ext,
      "-i", overlayPng,
      "-filter_complex",
      "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[cv][ca];" +
        "[cv][2:v]overlay=0:0:format=auto,format=yuv420p[v]",
      "-map", "[v]", "-map", "[ca]",
      "-c:v", "libx264", "-preset", "medium", "-crf", "17",
      "-c:a", "aac", "-b:a", "192k",
      mainClip,
    ]);

    // Use part1 for clean close-up cover frame extraction
    await runFfmpeg(["-i", part1, "-c", "copy", baseForCover]);
  } else if (isNarrated) {
    const script =
      voiceoverScript ||
      [
        `[excited] ${cleanTitle}.`,
        summary ? `[curious] ${summary.replace(/\s+/g, " ").trim()}` : "",
        "[warmly] Watch every Lady Gaga era and moment free on Gagaflix... link in bio.",
      ]
        .filter(Boolean)
        .join(" ");

    const voPath = join(outDir, "voiceover.mp3");
    const tts = await synthesizeVoiceover(script, voPath);
    ttsProvider = tts.provider;
    const voDur = Math.max(8, (await probeDuration(voPath)) + 0.7);
    const targetDur = Math.min(35, voDur);

    await runFfmpeg([
      ...(srcDur < targetDur ? ["-stream_loop", "-1"] : []),
      "-i", rawPath,
      "-t", targetDur.toFixed(2),
      "-vf", baseVf,
      ...(hasAudio ? ["-af", "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo"] : ["-an"]),
      "-c:v", "libx264", "-preset", "fast", "-crf", "17",
      ...(hasAudio ? ["-c:a", "aac", "-b:a", "192k"] : []),
      baseForCover,
    ]);

    const assPath = writeVoiceoverAss(script, targetDur, join(outDir, "captions.ass"));
    const fontsDir = ffEscapePath(join(HERE, "assets"));
    const assFilter = `ass='${ffEscapePath(assPath)}':fontsdir='${fontsDir}'`;

    const audioGraph = hasAudio
      ? `[0:a]volume=0.14,aresample=48000[bg];[2:a]loudnorm=I=-11:TP=-1.0:LRA=7,aresample=48000[vo];[bg][vo]amix=inputs=2:duration=longest:dropout_transition=2,afade=t=out:st=${Math.max(1, targetDur - 0.4).toFixed(2)}:d=0.4[a]`
      : `[2:a]loudnorm=I=-11:TP=-1.0:LRA=7,aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=${Math.max(1, targetDur - 0.4).toFixed(2)}:d=0.4[a]`;

    await runFfmpeg([
      "-i", baseForCover,
      "-i", overlayPng,
      "-i", voPath,
      "-filter_complex",
      `[0:v][1:v]overlay=0:0:format=auto,${assFilter},fade=t=out:st=${Math.max(1, targetDur - 0.4).toFixed(2)}:d=0.4,format=yuv420p[v];${audioGraph}`,
      "-map", "[v]", "-map", "[a]",
      "-t", targetDur.toFixed(2),
      "-c:v", "libx264", "-preset", "medium", "-crf", "17",
      "-c:a", "aac", "-b:a", "192k",
      mainClip,
    ]);
  } else {
    const clipDur = Math.min(35, srcDur);
    await runFfmpeg([
      "-i", rawPath,
      ...(hasAudio ? [] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]),
      "-t", clipDur.toFixed(2),
      "-vf", baseVf,
      ...(hasAudio
        ? ["-af", `loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.25,afade=t=out:st=${Math.max(1, clipDur - 0.4).toFixed(2)}:d=0.4`]
        : ["-map", "0:v", "-map", "1:a"]),
      "-c:v", "libx264", "-preset", "fast", "-crf", "17",
      "-c:a", "aac", "-b:a", "192k",
      baseForCover,
    ]);

    await runFfmpeg([
      "-i", baseForCover,
      "-i", overlayPng,
      "-filter_complex",
      `[0:v][1:v]overlay=0:0:format=auto,fade=t=out:st=${Math.max(1, clipDur - 0.4).toFixed(2)}:d=0.4,format=yuv420p[v]`,
      "-map", "[v]", "-map", "0:a",
      "-c:v", "libx264", "-preset", "medium", "-crf", "17",
      "-c:a", "copy",
      mainClip,
    ]);
  }

  // Extract cover frame from the close-up near the beginning (~1.5s)
  const rawFrame = join(outDir, "cover-raw.jpg");
  await extractCover(baseForCover, rawFrame, Math.min(1.5, Math.max(0.2, srcDur / 4)));
  const cover = join(outDir, "cover.jpg");
  await renderReelGraphic(
    "reel-cover",
    {
      image: rawFrame,
      accent,
      pill,
      metaRight,
      kicker: isNarrated ? "Breaking news" : "Exclusive clip",
      title: cleanTitle,
      sub: "Full archive · gagaflix.com",
      footRight: "Watch on gagaflix.com",
    },
    cover,
    browser,
  );

  const finalVideo = join(outDir, "reel.mp4");
  await appendOutro(mainClip, finalVideo);
  return { video: finalVideo, cover, mode: cutSec > 0 ? "custom-hybrid" : `custom-${mode}`, ttsProvider };
}
