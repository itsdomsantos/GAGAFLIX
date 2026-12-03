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
  let t = String(raw ?? "").replace(/\bgagaflix\b/gi, "Gah-gah-flix");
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
  const modelId = process.env.ELEVENLABS_MODEL_ID?.trim() || DEFAULT_EL_MODEL;

  if (apiKey) {
    try {
      const isV3 = modelId === "eleven_v3";
      const elText = prepareTtsText(text, { allowAudioTags: isV3 });
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: elText,
          model_id: modelId,
          voice_settings: isV3
            ? { stability: 0.5, similarity_boost: 0.78 }
            : { stability: 0.45, similarity_boost: 0.78, style: 0.35, use_speaker_boost: true },
        }),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 2000) {
          writeFileSync(outAudioPath, buf);
          console.log(`✓ TTS generated via ElevenLabs (${voiceId}, ${modelId})`);
          return { provider: "elevenlabs", path: outAudioPath };
        }
      } else {
        const errTxt = await res.text().catch(() => "");
        console.warn(`⚠ ElevenLabs returned ${res.status} (${errTxt.slice(0, 160)}) — falling back to Edge-TTS`);
      }
    } catch (err) {
      console.warn(`⚠ ElevenLabs error (${err.message}) — falling back to Edge-TTS`);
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
  const fmt =
    "bv*[height>=1080][height<=2160][ext=mp4]+ba[ext=m4a]/bv*[height>=720][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b";

  let cookiesFile = process.env.YT_COOKIES_PATH || "";
  if (!cookiesFile && process.env.YT_COOKIES?.trim()) {
    cookiesFile = join(dirname(outFile), ".yt-cookies.txt");
    writeFileSync(cookiesFile, process.env.YT_COOKIES.trim() + "\n", { mode: 0o600 });
  }

  const clientAttempts = cookiesFile
    ? ["default", "web", "tv_embedded"]
    : ["android_vr", "tv_embedded", "ios", "mweb", "web"];

  for (const client of clientAttempts) {
    const args = [
      "--no-playlist",
      "--no-warnings",
      "--js-runtimes", "node",
      "-f", fmt,
      "--merge-output-format", "mp4",
      "-o", outFile,
    ];
    if (client !== "default") {
      args.push("--extractor-args", `youtube:player_client=${client}`);
    }
    if (cookiesFile && existsSync(cookiesFile)) {
      args.unshift("--cookies", cookiesFile);
    }
    args.push(url);

    try {
      await exec("yt-dlp", args, { maxBuffer: 20 * 1024 * 1024, timeout: 180_000 });
      if (existsSync(outFile)) {
        console.log(`✓ yt-dlp downloaded via client=${client}`);
        return outFile;
      }
    } catch (err) {
      console.warn(`⚠ yt-dlp (${client}) failed for ${url}: ${err.message.slice(0, 140)}`);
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

/** Build clean drawtext overlay filters (Archivo font, subtle drop shadow, NO black boxes). */
function buildTextOverlays({ pill, headlineLines, subtitle }) {
  const font = ffFontPath();
  const filters = [];

  if (pill) {
    filters.push(
      `drawtext=fontfile='${font}':text='${escDrawtext(pill.toUpperCase())}':fontcolor=white@0.95:fontsize=30:x=(w-text_w)/2:y=140:shadowcolor=black@0.85:shadowx=0:shadowy=3:box=1:boxcolor=black@0.42:boxborderw=18`,
    );
  }

  const baseY = 1480 - (headlineLines.length - 1) * 64;
  headlineLines.forEach((line, idx) => {
    filters.push(
      `drawtext=fontfile='${font}':text='${escDrawtext(line.toUpperCase())}':fontcolor=white:fontsize=56:x=(w-text_w)/2:y=${baseY + idx * 66}:shadowcolor=black@0.92:shadowx=0:shadowy=4`,
    );
  });

  if (subtitle) {
    filters.push(
      `drawtext=fontfile='${font}':text='${escDrawtext(subtitle)}':fontcolor=0xDCDCE4:fontsize=30:x=(w-text_w)/2:y=${baseY + headlineLines.length * 66 + 22}:shadowcolor=black@0.9:shadowx=0:shadowy=3`,
    );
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

/**
 * 1. LIVE PERFORMANCE REEL (original live audio, NO voiceover).
 */
export async function renderPerformanceReel({ video, era, outDir }) {
  mkdirSync(outDir, { recursive: true });
  const rawPath = join(outDir, "source.mp4");
  const downloaded = await downloadYoutubeClip(video.url, rawPath);
  if (!downloaded) return null;

  const totalDur = await probeDuration(rawPath);
  // Start ~35% into the performance to hit the chorus/peak moment
  const clipDur = Math.min(22, Math.max(12, totalDur - 10));
  const startSec = totalDur > 60 ? Math.min(Math.round(totalDur * 0.35), totalDur - clipDur - 5) : Math.min(10, Math.max(0, totalDur - clipDur));

  const crop = await detectCropFilter(rawPath, startSec);
  const cleanTitle = video.title.replace(/^Lady Gaga\s*[-—–:]\s*/i, "").replace(/\s*\(Official.*?\)/i, "").trim();
  const lines = wrapLines(cleanTitle, 22, 2);
  const subtitle = [era?.name ? `${era.name} Era` : null, video.date?.slice(0, 4)].filter(Boolean).join(" · ");

  const vfChain = [
    ...(crop ? [crop] : []),
    "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos",
    "crop=1080:1920",
    "fps=30",
    ...buildTextOverlays({ pill: "GAGAFLIX · LIVE ARCHIVE", headlineLines: lines, subtitle }),
    "fade=t=out:st=" + Math.max(1, clipDur - 0.5).toFixed(2) + ":d=0.5",
  ].join(",");

  const mainClip = join(outDir, "main.mp4");
  await runFfmpeg([
    "-ss", String(startSec),
    "-t", String(clipDur),
    "-i", rawPath,
    "-vf", vfChain,
    "-af", `loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.3,afade=t=out:st=${Math.max(1, clipDur - 0.5).toFixed(2)}:d=0.5`,
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "17",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "192k",
    mainClip,
  ]);

  const finalVideo = join(outDir, "reel.mp4");
  const cover = join(outDir, "cover.jpg");
  await appendOutro(mainClip, finalVideo);
  await extractCover(finalVideo, cover, 2.5);
  return { video: finalVideo, cover, mode: "performance" };
}

/**
 * 2. NEWS REEL (ElevenLabs female voiceover + Edge-TTS fallback + real footage or HD photo motion).
 */
export async function renderNewsReel({ story, era, video, imageUrl, outDir }) {
  mkdirSync(outDir, { recursive: true });
  const script = [
    `[excited] ${story.title.replace(/\s+/g, " ").trim()}.`,
    story.summary ? `[curious] ${story.summary.replace(/\s+/g, " ").trim()}` : "",
    "[warmly] Watch every Lady Gaga era and performance free on Gagaflix... link in bio.",
  ]
    .filter(Boolean)
    .join(" ");

  const voPath = join(outDir, "voiceover.mp3");
  const tts = await synthesizeVoiceover(script, voPath);
  const voDur = Math.max(8, (await probeDuration(voPath)) + 0.6);
  const clipDur = Math.min(30, voDur);

  const lines = wrapLines(story.title, 22, 3);
  const subtitle = `Source: ${story.outlet}`;
  const textFilters = buildTextOverlays({ pill: "GAGA NEWS", headlineLines: lines, subtitle });

  const mainClip = join(outDir, "main.mp4");
  const rawPath = join(outDir, "bg-source.mp4");
  // On GitHub Actions without YT_COOKIES, skip slow blocked YouTube attempts and use HD photo motion directly
  const canTryYt = Boolean(video?.url) && (process.env.GITHUB_ACTIONS !== "true" || Boolean(process.env.YT_COOKIES?.trim()));
  const downloaded = canTryYt ? await downloadYoutubeClip(video.url, rawPath) : null;

  if (downloaded) {
    const totalDur = await probeDuration(rawPath);
    const startSec = totalDur > 50 ? Math.min(25, Math.max(0, totalDur - clipDur - 5)) : 0;
    const crop = await detectCropFilter(rawPath, startSec);
    const vf = [
      ...(crop ? [crop] : []),
      "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos",
      "crop=1080:1920",
      "eq=brightness=-0.06:contrast=1.06",
      "fps=30",
      ...textFilters,
      `fade=t=out:st=${Math.max(1, clipDur - 0.4).toFixed(2)}:d=0.4`,
    ].join(",");

    // Voiceover loud (-11 LUFS) + original video audio ducked underneath (-22 dB)
    await runFfmpeg([
      "-ss", String(startSec),
      "-t", String(clipDur),
      "-i", rawPath,
      "-i", voPath,
      "-vf", vf,
      "-filter_complex",
      "[0:a]volume=0.10,aresample=48000[bg];" +
        "[1:a]loudnorm=I=-11:TP=-1.0:LRA=7,aresample=48000[vo];" +
        "[bg][vo]amix=inputs=2:duration=longest:dropout_transition=2,afade=t=out:st=" +
        Math.max(1, clipDur - 0.4).toFixed(2) +
        ":d=0.4[a]",
      "-map", "0:v",
      "-map", "[a]",
      "-t", String(clipDur),
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "17",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "192k",
      mainClip,
    ]);
  } else if (imageUrl) {
    // Graceful cloud fallback: HD photo with smooth Ken Burns zoompan + voiceover
    const imgPath = join(outDir, "bg.jpg");
    const res = await fetch(imageUrl, { headers: { "User-Agent": "gagaflix-autopilot/1.0" } });
    if (!res.ok) return null;
    writeFileSync(imgPath, Buffer.from(await res.arrayBuffer()));
    const frames = Math.round(clipDur * 30);
    const vf = [
      "scale=1280:2276:force_original_aspect_ratio=increase:flags=lanczos",
      "crop=1280:2276",
      `zoompan=z='min(zoom+0.0007,1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=30`,
      "eq=brightness=-0.06:contrast=1.05",
      ...textFilters,
      `fade=t=out:st=${Math.max(1, clipDur - 0.4).toFixed(2)}:d=0.4`,
    ].join(",");

    await runFfmpeg([
      "-loop", "1",
      "-i", imgPath,
      "-i", voPath,
      "-vf", vf,
      "-af", `loudnorm=I=-11:TP=-1.0:LRA=7,aresample=48000`,
      "-t", String(clipDur),
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "17",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "192k",
      mainClip,
    ]);
  } else {
    return null;
  }

  const finalVideo = join(outDir, "reel.mp4");
  const cover = join(outDir, "cover.jpg");
  await appendOutro(mainClip, finalVideo);
  await extractCover(finalVideo, cover, 1.5);
  return { video: finalVideo, cover, mode: "news-reel", ttsProvider: tts.provider };
}
