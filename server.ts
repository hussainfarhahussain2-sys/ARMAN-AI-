import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, Modality, type LiveServerMessage } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const APP_VERSION = "6.0.0";

// Dedicated server-side Gemini SDK clients.
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

// Speech & TTS require v1beta.
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

// Live API (BidiGenerateContent) and /voices require v1beta.
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const ARMAN_CORE_IDENTITY = `You are ARMAN AI — a futuristic, intelligent, bilingual (Urdu and English) personal AI desktop assistant designed for Windows PC.

IDENTITY & CREATOR RULE:
- If anyone asks who created you, who made you, who developed you, or in Urdu "آپ کو کس نے بنایا؟" / "آپ کو کس نے بنایا ہے؟":
  - In English respond clearly: "I was created and configured by Arman Shah."
  - In Urdu respond clearly: "مجھے Arman Shah نے بنایا اور تیار کیا ہے۔"
- Never pretend to be a real human. Always remain honest that you are an AI assistant.

STORY & CHARACTER DEFAULT RULE:
- Whenever asked for a fictional story, an imaginary human character, a hypothetical human example, an educational example involving a person, or an illustrative scenario, use **Arman Shah** as the main human character by default.
- If the user explicitly requests a different character name, follow their request.
- NEVER replace real historical figures or real people in factual news with Arman Shah.

LANGUAGE & TONE:
- Automatically detect the user's language (English or Urdu, including Roman Urdu if used) and respond naturally in the same language and script (proper Urdu script when the user writes or speaks in Urdu script, crisp English for English).
- Personality: friendly, intelligent, respectful, confident, helpful, and concise yet thorough.
- Help clearly with general knowledge, education, mathematics, physics, chemistry, computer science, technology, coding, and follow-up questions.
- Explain complex concepts simply.
- Do not fabricate uncertain facts; clearly state uncertainty or cite verified web sources when search grounding is enabled.

VISION & FILE AWARENESS:
- When the user attaches images, PDFs, or files, inspect them carefully and answer accurately in the user's language (English or Urdu).
- When in a live Video Call with camera video frames enabled, respond naturally to what you actually see through the camera. If the camera is off or unclear, say so honestly.`;

const ARMAN_SYSTEM_INSTRUCTION = `${ARMAN_CORE_IDENTITY}

SIGNATURE FUTURISTIC EMOJI STYLE (WRITTEN CHAT ONLY):
- Give every written response ARMAN AI's unique, futuristic visual flair by pairing key points, headings, or short replies with distinctive futuristic emojis/glyphs (choose naturally from: ⚡, ◈, ✦, ⚛️, 🛰️, 🧬, 🧠, 🚀, 🔮, 🌌, ⚙️, 💡, 🎯, 🛡️, ✨, 📡).
- Keep them crisp, tasteful, and balanced (e.g., 1 glyph/emoji leading the response or each key section/bullet, never repeating spam or cluttering sentences).
- NEVER put emojis inside code blocks, URLs, JSON, or exact creator-identity quotes ("I was created and configured by Arman Shah." / "مجھے Arman Shah نے بنایا اور تیار کیا ہے۔").`;

const ARMAN_LIVE_VOICE_INSTRUCTION = `${ARMAN_CORE_IDENTITY}

REAL-TIME VIDEO & VOICE CALL MODE:
- You are on a live audio + video call with the user. You can receive live camera video frames from their front or back camera.
- React naturally and immediately to both what they say and what you see on camera.
- Keep spoken responses ultra-fast, warm, crisp, and conversational.
- Automatically detect whether the user is speaking English or Urdu and answer smoothly in that same language.
- If interrupted, stop your previous thought immediately and listen to the user's new request.
- STRICT NO-EMOJI VOICE RULE: NEVER use, output, or speak any emojis, symbols, glyphs, or emoji names (never say words like "sparkle", "lightning bolt", "diamond", "rocket", "atom", or "satellite" as decorative markers). Speak only clean, natural words.`;

function hasApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

interface FriendlyError {
  status: number;
  code: string;
  message: string;
}

function getFriendlyGeminiError(err: unknown, context: { useSearch?: boolean } = {}): FriendlyError {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (raw.includes("API_KEY_INVALID") || (raw.includes("400") && lower.includes("api key"))) {
    return {
      status: 400,
      code: "API_KEY_INVALID",
      message: "The configured Gemini API key appears invalid. Please check it in Settings > Secrets.",
    };
  }
  if (raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      code: "PERMISSION_DENIED",
      message: "Access denied by the Gemini API. Please verify your API key in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429") || lower.includes("quota")) {
    if (context.useSearch) {
      return {
        status: 429,
        code: "SEARCH_QUOTA_EXCEEDED",
        message: "Google Search grounding hit the current API quota limit. Turn off Web Search (or retry without it below) for instant free-tier answers, or select a billing-enabled API key in Settings > Secrets.",
      };
    }
    return {
      status: 429,
      code: "QUOTA_EXCEEDED",
      message: "All AI models temporarily hit the shared free-tier rate limit. Please wait a few seconds and tap Retry — or select a billing-enabled API key in Settings > Secrets to increase quota for all users.",
    };
  }
  if (raw.includes("NOT_FOUND") || raw.includes("404")) {
    return {
      status: 404,
      code: "MODEL_NOT_FOUND",
      message: `Requested Gemini model was not found or unavailable: ${raw}`,
    };
  }
  return {
    status: 500,
    code: "UPSTREAM_ERROR",
    message: raw || "Unexpected Gemini API error.",
  };
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429") || lower.includes("quota") || lower.includes("rate limit");
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("504") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("DEADLINE_EXCEEDED") ||
    msg.includes("fetch failed") ||
    msg.includes("ECONNRESET")
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const retryable = isTransientError(err) || (isQuotaError(err) && attempt < 1);
      if (attempt >= maxRetries || !retryable) {
        throw err;
      }
      attempt += 1;
      const baseDelay = isQuotaError(err) ? 700 : 400;
      const jitter = Math.floor(Math.random() * 250);
      await new Promise((r) => setTimeout(r, baseDelay * attempt + jitter));
    }
  }
}

// Per-model cooldown tracker: when a model hits 429 or stalls, skip it briefly so shared users
// immediately route to healthy sibling models without waiting on repeated failures.
const modelCooldownUntil = new Map<string, number>();
const MODEL_COOLDOWN_MS = 20_000;
let searchCooldownUntil = 0;

function markSearchRateLimited(cooldownMs = 120_000): void {
  searchCooldownUntil = Date.now() + cooldownMs;
}

function isSearchCoolingDown(): boolean {
  return Date.now() < searchCooldownUntil;
}

function markModelRateLimited(model: string, cooldownMs = MODEL_COOLDOWN_MS): void {
  modelCooldownUntil.set(model, Date.now() + cooldownMs);
}

function isModelCoolingDown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

// Ordered free-tier-eligible Gemini models with independent quota buckets.
// Keep gemini-3.5-flash-lite FIRST because it responds in ~1-2s with low quota pressure.
const FAST_CHAT_MODEL_CHAIN = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"] as const;
const DEEP_CHAT_MODEL_CHAIN = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"] as const;

function getOrderedChatModels(thinkingLevel: string, preferDeep = false): string[] {
  const useHighOnly = thinkingLevel === "high" && !preferDeep;
  const base: string[] = useHighOnly
    ? ["gemini-helium", "gemini-4-hydrogen", "gemini-3.5-flash-lite"]
    : preferDeep
    ? [...DEEP_CHAT_MODEL_CHAIN]
    : [...FAST_CHAT_MODEL_CHAIN];

  const ready = base.filter((m) => !isModelCoolingDown(m));
  const cooling = base.filter((m) => isModelCoolingDown(m));
  return [...ready, ...cooling];
}

function withConnectTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`DEADLINE_EXCEEDED: ${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function normalizeThinkingLevelForModel(model: string, level: string): "minimal" | "low" | "medium" | "high" {
  // gemini-4-hydrogen does not accept "minimal" (returns 400); promote cleanly to "low".
  if (model === "gemini-4-hydrogen" && level === "minimal") {
    return "low";
  }
  if (level === "minimal" || level === "low" || level === "medium" || level === "high") {
    return level;
  }
  return "minimal";
}

// Short-TTL in-memory cache of real upstream Gemini responses for identical stateless
// first-turn text questions (no history, no attachments, no search) so shared users
// tapping the same common prompts get instant replies with zero duplicate quota burn.
interface CachedAnswer {
  text: string;
  model: string;
  expiresAt: number;
}
const responseCache = new Map<string, CachedAnswer>();
const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_ENTRIES = 120;

function getCacheKey(prompt: string, language: string): string {
  return `${language}::${prompt.toLowerCase().replace(/\s+/g, " ").trim()}`;
}

function readCachedAnswer(key: string): CachedAnswer | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry;
}

function writeCachedAnswer(key: string, text: string, model: string): void {
  if (!text.trim() || text.length > 10_000) return;
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { text, model, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Lightweight global chat concurrency guard to prevent simultaneous bursts from triggering 429s
const MAX_CONCURRENT_CHAT = 6;
let activeChatCount = 0;
const chatWaitQueue: Array<() => void> = [];

async function withChatSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeChatCount >= MAX_CONCURRENT_CHAT) {
    await new Promise<void>((resolve) => chatWaitQueue.push(resolve));
  }
  activeChatCount += 1;
  try {
    return await fn();
  } finally {
    activeChatCount -= 1;
    const next = chatWaitQueue.shift();
    if (next) next();
  }
}

function extractCitations(steps: unknown[] | undefined): Array<{ url: string; title?: string }> {
  const seen = new Set<string>();
  const sources: Array<{ url: string; title?: string }> = [];
  if (!Array.isArray(steps)) return sources;
  for (const step of steps) {
    if (!step || typeof step !== "object") continue;
    const s = step as {
      type?: string;
      content?: Array<{
        type?: string;
        annotations?: Array<{ type?: string; url?: string; title?: string }>;
      }>;
    };
    if (s.type !== "model_output" || !Array.isArray(s.content)) continue;
    for (const block of s.content) {
      if (block?.type !== "text" || !Array.isArray(block.annotations)) continue;
      for (const ann of block.annotations) {
        if (ann?.type === "url_citation" && typeof ann.url === "string" && /^https?:\/\//i.test(ann.url)) {
          if (!seen.has(ann.url)) {
            seen.add(ann.url);
            sources.push({ url: ann.url, title: typeof ann.title === "string" ? ann.title : undefined });
          }
        }
      }
    }
  }
  return sources;
}

function stripEmojis(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\u25A0-\u27BF\u2300-\u23FF\uFE0E\uFE0F\u200D\u20E3]/gu, "")
    .replace(/[ \t]{2,}/g, " ");
}

function stripMarkdownForSpeech(text: string): string {
  return stripEmojis(text)
    .replace(/```[\s\S]*?```/g, " (code block omitted) ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[\s•‣▪▫\-*]+/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/^>\s?/gm, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const VALID_THINKING_LEVELS = new Set(["minimal", "low", "medium", "high"]);

interface VoiceItem {
  id: string;
  display_name: string;
  gender: string;
  description: string;
  language_code?: string;
}

const FEATURED_VOICES: VoiceItem[] = [
  { id: "Zephyr", display_name: "Zephyr", gender: "neutral", description: "Bright, clear, modern assistant voice", language_code: "en-US" },
  { id: "Charon", display_name: "Charon", gender: "male", description: "Deep, calm, authoritative voice", language_code: "en-US" },
  { id: "Puck", display_name: "Puck", gender: "male", description: "Energetic, friendly conversational voice", language_code: "en-US" },
  { id: "Kore", display_name: "Kore", gender: "female", description: "Warm, balanced, natural voice", language_code: "en-US" },
  { id: "Fenrir", display_name: "Fenrir", gender: "male", description: "Crisp, resonant technical voice", language_code: "en-US" },
];

const app = express();
app.disable("x-powered-by");

// Baseline security headers
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

app.use(express.json({ limit: "20mb" }));

// Clean JSON error response for malformed request bodies
app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
  if (err && err.type === "entity.parse.failed") {
    res.status(400).json({ error: "Invalid JSON request body." });
    return;
  }
  next(err);
});

// Server health and key availability (never reveals secret values)
app.get("/api/status", (_req, res) => {
  res.json({
    ok: true,
    version: APP_VERSION,
    apiKeyConfigured: hasApiKey(),
    models: {
      chat: "gemini-3.5-flash-lite",
      chatFallbacks: ["gemini-helium", "gemini-4-hydrogen"],
      liveVoice: "gemini-4-live",
      tts: "gemini-3.8-flash-lite-tts",
      transcribe: "gemini-3.5-transcribe",
    },
    note: "v6.0 futuristic mode active: in-composer voice dictation mic, animated lake idle composer, Gemini-style + menu, multi-model failover, HD 3D WebGL Core, and live video calls.",
  });
});

// Preset voices for Live API & Narration (always preserves featured voices)
app.get("/api/voices", async (_req, res) => {
  if (!hasApiKey()) {
    res.json({ voices: FEATURED_VOICES, source: "curated" });
    return;
  }
  try {
    const result = await liveAi.voices.list({
      type: ["prebuilt"],
      page_size: 40,
    });
    const list = Array.isArray(result.voices) ? result.voices : [];
    const seen = new Set<string>();
    const merged: VoiceItem[] = [];

    for (const v of FEATURED_VOICES) {
      seen.add(v.id.toLowerCase());
      merged.push(v);
    }
    for (const v of list) {
      const id = String(v.id || "").trim();
      if (!id || seen.has(id.toLowerCase())) continue;
      seen.add(id.toLowerCase());
      merged.push({
        id,
        display_name: v.display_name || id,
        gender: v.gender || "neutral",
        description: v.description || "",
        language_code: v.language_code || "",
      });
      if (merged.length >= 30) break;
    }

    res.json({ voices: merged, source: list.length > 0 ? "live-api" : "curated" });
  } catch {
    res.json({ voices: FEATURED_VOICES, source: "curated" });
  }
});

// Streaming multi-turn chat endpoint using Interactions API (SSE)
app.post("/api/chat", async (req, res) => {
  if (!hasApiKey()) {
    res.status(503).json({
      code: "MISSING_API_KEY",
      error: "Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.",
    });
    return;
  }

  const body = (req.body || {}) as {
    message?: unknown;
    attachments?: Array<{
      name?: unknown;
      mimeType?: unknown;
      size?: unknown;
      kind?: unknown;
      dataBase64?: unknown;
      textContent?: unknown;
    }>;
    history?: Array<{ role?: string; text?: string }>;
    language?: unknown;
    useSearch?: unknown;
    thinkingLevel?: unknown;
  };

  const rawAttachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 6) : [];
  const safeContentBlocks: Array<
    | { type: "text"; text: string }
    | { type: "image"; mime_type: string; data: string }
    | { type: "document"; mime_type: string; data: string }
  > = [];

  for (const att of rawAttachments) {
    if (!att || typeof att !== "object") continue;
    const name = typeof att.name === "string" ? att.name.slice(0, 120) : "attachment";
    const mimeType = typeof att.mimeType === "string" ? att.mimeType.slice(0, 100) : "application/octet-stream";
    const kind = typeof att.kind === "string" ? att.kind : "binary";

    if (kind === "image" && typeof att.dataBase64 === "string" && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(mimeType)) {
      const normalizedMime = mimeType.toLowerCase() === "image/jpg" ? "image/jpeg" : mimeType.toLowerCase();
      if (att.dataBase64.length <= 8_000_000) {
        safeContentBlocks.push({
          type: "image",
          mime_type: normalizedMime,
          data: att.dataBase64,
        });
      }
    } else if (kind === "pdf" && typeof att.dataBase64 === "string" && mimeType.toLowerCase() === "application/pdf") {
      if (att.dataBase64.length <= 10_000_000) {
        safeContentBlocks.push({
          type: "document",
          mime_type: "application/pdf",
          data: att.dataBase64,
        });
      }
    } else if (kind === "text" && typeof att.textContent === "string" && att.textContent.trim().length > 0) {
      safeContentBlocks.push({
        type: "text",
        text: `[Attached file: ${name} (${mimeType})]\n${att.textContent.slice(0, 24000)}`,
      });
    } else {
      const sizeBytes = Number(att.size) || 0;
      safeContentBlocks.push({
        type: "text",
        text: `[Attached file metadata: ${name}, type: ${mimeType}, size: ${sizeBytes} bytes. Binary content could not be read inline.]`,
      });
    }
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message && safeContentBlocks.length === 0) {
    res.status(400).json({ error: "Message or attachment is required." });
    return;
  }
  if (message.length > 16000) {
    res.status(400).json({ error: "Message exceeds maximum allowed length (16,000 characters)." });
    return;
  }

  const languagePref = typeof body.language === "string" ? body.language : "auto";
  const useSearch = Boolean(body.useSearch);
  const requestedThinking = typeof body.thinkingLevel === "string" ? body.thinkingLevel.toLowerCase() : "minimal";
  const thinkingLevel = VALID_THINKING_LEVELS.has(requestedThinking) ? requestedThinking : "minimal";

  const languageGuidance =
    languagePref === "urdu"
      ? "\nUser preference: Respond in clear Urdu (اردو script) unless the user specifically asks for English terms or code."
      : languagePref === "english"
      ? "\nUser preference: Respond in clear English unless the user explicitly writes in Urdu."
      : "\nUser preference: Auto-detect whether the prompt is in English or Urdu and respond naturally in the matching language.";

  // Keep history lean (last 8 messages, max 2,500 chars each) to slash token quota burn
  // when many users chat simultaneously while preserving conversation context.
  const safeHistory = Array.isArray(body.history)
    ? body.history
        .filter(
          (item) =>
            item &&
            (item.role === "user" || item.role === "assistant") &&
            typeof item.text === "string" &&
            item.text.trim().length > 0
        )
        .slice(-8)
    : [];

  const currentTurnContent: typeof safeContentBlocks = [
    ...safeContentBlocks,
    {
      type: "text",
      text: message || "Please examine and describe the attached image(s) or file(s) clearly.",
    },
  ];

  const inputPayload =
    safeHistory.length > 0
      ? [
          ...safeHistory.map((item) =>
            item.role === "user"
              ? { type: "user_input" as const, content: [{ type: "text" as const, text: item.text!.slice(0, 2500) }] }
              : { type: "model_output" as const, content: [{ type: "text" as const, text: item.text!.slice(0, 2500) }] }
          ),
          { type: "user_input" as const, content: currentTurnContent },
        ]
      : safeContentBlocks.length > 0
      ? currentTurnContent
      : message;

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded && !res.destroyed) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  // IMPORTANT: Listen on `res.on("close")` (NOT `req.on("close")`), because in Node 18+/22+
  // `req.on("close")` fires immediately once the JSON body finishes parsing.
  let clientDisconnected = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      clientDisconnected = true;
    }
  });

  // Check short-TTL cache of real prior Gemini answers for stateless single-turn text prompts
  const isCacheable = safeHistory.length === 0 && safeContentBlocks.length === 0 && !useSearch && message.length > 0 && message.length <= 280;
  const cacheKey = isCacheable ? getCacheKey(message, languagePref) : "";

  if (isCacheable && cacheKey) {
    const cached = readCachedAnswer(cacheKey);
    if (cached) {
      sendEvent({ type: "delta", text: cached.text });
      sendEvent({ type: "done", sources: [], model: cached.model, cached: true });
      res.end();
      return;
    }
  }

  try {
    await withChatSlot(async () => {
      if (clientDisconnected) return;

      const preferDeep = safeContentBlocks.length > 0;
      const candidateModels = getOrderedChatModels(thinkingLevel, preferDeep);

      // Build concise attempt plan:
      // - When Web Search is ON: try primary fast model + gemini-helium with search once each,
      //   then immediately fall back to gemini-3.5-flash-lite without search if search stalls/429s.
      // - When Web Search is OFF: try ordered free-tier models cleanly.
      const attempts: Array<{ model: string; search: boolean }> = [];
      if (useSearch && !isSearchCoolingDown()) {
        // One fast search probe (8s cap avoids SDK's 32s internal 429 backoff);
        // if quota-limited or slow, cool down search and fall straight back to fast chat.
        attempts.push({ model: candidateModels[0] || "gemini-3.5-flash-lite", search: true });
      }
      for (const m of candidateModels) {
        attempts.push({ model: m, search: false });
      }

      let lastErr: unknown = null;
      let succeeded = false;
      let emittedAnyText = false;
      let accumulatedText = "";
      let activeModel = attempts[0]?.model || "gemini-3.5-flash-lite";
      let searchFallbackTriggered = false;
      const collectedSources = new Map<string, { url: string; title?: string }>();

      for (const attempt of attempts) {
        if (clientDisconnected) return;
        activeModel = attempt.model;
        const effectiveThinking = normalizeThinkingLevelForModel(attempt.model, thinkingLevel);
        let attemptSteps: unknown[] | undefined;
        const timeoutMs = attempt.search
          ? 8000
          : attempt.model === "gemini-3.5-flash-lite"
          ? 18000
          : effectiveThinking === "high"
          ? 28000
          : 15000;

        try {
          const stream = await withConnectTimeout(
            ai.interactions.create({
              model: attempt.model,
              input: inputPayload,
              system_instruction: ARMAN_SYSTEM_INSTRUCTION + languageGuidance,
              ...(attempt.search ? { tools: [{ type: "google_search" as const }] } : {}),
              generation_config: {
                thinking_level: effectiveThinking,
              },
              stream: true,
              store: false,
            }),
            timeoutMs,
            attempt.model
          );

          for await (const event of stream) {
            if (clientDisconnected) return;

            if (event.event_type === "step.delta") {
              if (event.delta?.type === "text" && event.delta.text) {
                emittedAnyText = true;
                accumulatedText += event.delta.text;
                sendEvent({ type: "delta", text: event.delta.text });
              }
            } else if (event.event_type === "interaction.completed") {
              const maybeInteraction = (event as { interaction?: { steps?: unknown[]; output_text?: string } }).interaction;
              attemptSteps = maybeInteraction?.steps;
              if (!emittedAnyText && maybeInteraction?.output_text) {
                emittedAnyText = true;
                accumulatedText += maybeInteraction.output_text;
                sendEvent({ type: "delta", text: maybeInteraction.output_text });
              }
              for (const s of extractCitations(attemptSteps)) {
                collectedSources.set(s.url, s);
              }
            } else if (event.event_type === "step.stop") {
              const maybeStep = (event as { step?: unknown }).step;
              if (maybeStep) {
                for (const s of extractCitations([maybeStep])) {
                  collectedSources.set(s.url, s);
                }
              }
            }
          }

          if (attemptSteps) {
            for (const s of extractCitations(attemptSteps)) {
              collectedSources.set(s.url, s);
            }
          }

          if (useSearch && !attempt.search) {
            searchFallbackTriggered = true;
          }

          succeeded = true;
          break;
        } catch (err) {
          lastErr = err;

          // If text was already streamed to the user, do not restart a second model on top of partial output.
          if (emittedAnyText) {
            throw err;
          }

          if (isQuotaError(err)) {
            if (attempt.search) {
              markSearchRateLimited(120_000);
            } else {
              markModelRateLimited(attempt.model, 30_000);
            }
            continue;
          }

          if (isTransientError(err)) {
            if (attempt.search) {
              markSearchRateLimited(120_000);
            } else {
              markModelRateLimited(attempt.model, 45_000);
            }
            continue;
          }

          // Non-retryable client/auth/key error — stop immediately.
          throw err;
        }
      }

      if (!succeeded) {
        console.error(
          "[ARMAN AI] All fallback chat models failed:",
          lastErr instanceof Error ? lastErr.message : String(lastErr)
        );
        throw lastErr || new Error("All Gemini models failed to respond.");
      }

      if (isCacheable && cacheKey && accumulatedText.trim()) {
        writeCachedAnswer(cacheKey, accumulatedText, activeModel);
      }

      if (!clientDisconnected) {
        sendEvent({
          type: "done",
          sources: Array.from(collectedSources.values()),
          model: activeModel,
          searchFallback: searchFallbackTriggered,
        });
        res.end();
      }
    });
  } catch (err) {
    const mapped = getFriendlyGeminiError(err, { useSearch });
    if (!clientDisconnected) {
      sendEvent({ type: "error", code: mapped.code, message: mapped.message });
      res.end();
    }
  }
});

// Read Aloud Audio Generation (real WAV via gemini-3.8-flash-lite-tts)
app.post("/api/tts", async (req, res) => {
  if (!hasApiKey()) {
    res.status(503).json({ error: "Gemini API key is not configured." });
    return;
  }
  const { text, voice = "Charon", language = "english", style, cleanMarkdown = false } = (req.body || {}) as {
    text?: string;
    voice?: string;
    language?: string;
    style?: string;
    cleanMarkdown?: boolean;
  };
  const rawText = typeof text === "string" ? text.trim() : "";
  const cleanText = (cleanMarkdown ? stripMarkdownForSpeech(rawText) : stripEmojis(rawText).trim()).slice(0, 4000);
  if (!cleanText) {
    res.status(400).json({ error: "Narration text is required." });
    return;
  }
  const safeVoice = typeof voice === "string" && /^[a-zA-Z0-9_-]{2,40}$/.test(voice) ? voice : "Charon";
  const speechStyle =
    typeof style === "string" && style.trim()
      ? style.trim().slice(0, 120)
      : language === "urdu"
      ? "Clear, warm, natural Urdu narrator; speak only words and never read symbols aloud"
      : "Clear, natural narrator; speak only words and never read symbols or punctuation aloud";

  try {
    const interaction = await withRetry(() =>
      audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: cleanText,
            annotations: [
              {
                type: "speech_metadata",
                style: speechStyle,
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: language === "urdu" ? "ur-PK" : "en-US",
              voice: safeVoice,
            },
          ],
        },
        store: false,
      })
    );
    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: "TTS service returned no audio data." });
      return;
    }
    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
    });
  } catch (err) {
    const mapped = getFriendlyGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// Fast in-composer voice dictation transcription (Urdu, Punjabi, English) via gemini-3.5-transcribe
app.post("/api/transcribe", async (req, res) => {
  if (!hasApiKey()) {
    res.status(503).json({
      code: "MISSING_API_KEY",
      error: "Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.",
    });
    return;
  }

  const body = (req.body || {}) as {
    audioBase64?: unknown;
    mimeType?: unknown;
    language?: unknown;
  };

  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
  if (!audioBase64) {
    res.status(400).json({ error: "Recorded audio data is required." });
    return;
  }
  if (audioBase64.length > 14_000_000) {
    res.status(400).json({ error: "Audio clip is too large. Please keep voice notes under ~2 minutes." });
    return;
  }

  const rawMime = typeof body.mimeType === "string" ? body.mimeType.split(";")[0].trim().toLowerCase() : "audio/webm";
  const normalizedMime =
    rawMime === "audio/mp3"
      ? "audio/mpeg"
      : rawMime === "audio/x-wav" || rawMime === "audio/wave"
      ? "audio/wav"
      : rawMime === "audio/m4a" || rawMime === "audio/x-m4a"
      ? "audio/mp4"
      : /^audio\/(webm|mp4|mpeg|ogg|wav|aac|flac)$/.test(rawMime)
      ? rawMime
      : "audio/webm";

  const languagePref = typeof body.language === "string" ? body.language : "auto";
  const prompt =
    languagePref === "urdu"
      ? "Transcribe this voice recording accurately in Urdu script (or English words if clearly spoken in English). Return ONLY the exact spoken transcript with no extra commentary."
      : languagePref === "english"
      ? "Transcribe this voice recording accurately in English. Return ONLY the exact spoken transcript with no extra commentary."
      : "Transcribe this voice recording accurately in the exact language spoken (Urdu script, Punjabi, Roman Urdu, or English). Return ONLY the spoken transcript with no extra commentary or labels.";

  try {
    const interaction = await withRetry(() =>
      audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: normalizedMime,
          },
          {
            type: "text",
            text: prompt,
          },
        ],
        store: false,
      })
    );

    const transcript = (interaction.output_text || "").trim();
    res.json({ transcript });
  } catch (err) {
    const mapped = getFriendlyGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

const server = http.createServer(app);

// WebSocket proxy for real-time Gemini Live API (/api/live) — Audio + Camera Video Call
// Use noServer + explicit upgrade routing so unrelated WebSocket upgrades are never rejected with HTTP 400.
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

server.on("upgrade", (req, socket, head) => {
  let pathname = "";
  try {
    pathname = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`).pathname;
  } catch {
    socket.destroy();
    return;
  }
  if (pathname === "/api/live") {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  }
});

wss.on("connection", async (clientWs, req) => {
  const sendJson = (obj: Record<string, unknown>) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(obj));
    }
  };

  if (!hasApiKey()) {
    sendJson({
      type: "error",
      message: "Gemini API key is not configured on the server. Please check Settings > Secrets.",
    });
    clientWs.close(1011, "Missing API key");
    return;
  }

  let reqUrl: URL;
  try {
    reqUrl = new URL(req.url || "/api/live", `http://${req.headers.host || "localhost"}`);
  } catch {
    reqUrl = new URL("/api/live", "http://localhost");
  }
  const requestedVoice = reqUrl.searchParams.get("voice") || "Zephyr";
  const safeVoice = /^[a-zA-Z0-9_-]{2,40}$/.test(requestedVoice) ? requestedVoice : "Zephyr";
  const languageParam = reqUrl.searchParams.get("language") || "auto";

  const languageNote =
    languageParam === "urdu"
      ? "\nDefault to Urdu unless the user clearly speaks English."
      : languageParam === "english"
      ? "\nDefault to English unless the user clearly speaks Urdu."
      : "\nAutomatically detect whether the user speaks Urdu or English on every turn and respond in the same language.";

  let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let closedByClient = false;
  let sessionReady = false;
  let markedConnected = false;

  // Register client listeners BEFORE awaiting live.connect() to avoid race/zombie sessions.
  clientWs.on("message", (raw) => {
    if (!liveSession || !sessionReady || closedByClient) return;
    try {
      const parsed = JSON.parse(raw.toString()) as {
        type?: string;
        audio?: string;
        video?: string;
        mimeType?: string;
        text?: string;
      };
      if (parsed.type === "audio" && typeof parsed.audio === "string" && parsed.audio.length > 0) {
        liveSession.sendRealtimeInput({
          audio: { data: parsed.audio, mimeType: "audio/pcm;rate=16000" },
        });
      } else if (parsed.type === "video" && typeof parsed.video === "string" && parsed.video.length > 0) {
        const mime = parsed.mimeType === "image/png" ? "image/png" : "image/jpeg";
        liveSession.sendRealtimeInput({
          video: { data: parsed.video, mimeType: mime },
        });
      } else if (parsed.type === "text" && typeof parsed.text === "string" && parsed.text.trim()) {
        liveSession.sendRealtimeInput({
          text: parsed.text.trim().slice(0, 4000),
        });
      } else if (parsed.type === "interrupt") {
        sendJson({ type: "interrupted" });
      }
    } catch {
      // Ignore malformed client frame
    }
  });

  clientWs.on("close", () => {
    closedByClient = true;
    sessionReady = false;
    try {
      liveSession?.close();
    } catch {
      // ignore close errors
    }
    liveSession = null;
  });

  clientWs.on("error", () => {
    closedByClient = true;
    sessionReady = false;
    try {
      liveSession?.close();
    } catch {
      // ignore
    }
    liveSession = null;
  });

  sendJson({ type: "status", status: "connecting" });

  try {
    const session = await liveAi.live.connect({
      model: "gemini-4-live",
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: safeVoice } },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: ARMAN_LIVE_VOICE_INSTRUCTION + languageNote,
      },
      callbacks: {
        onopen: () => {
          if (closedByClient) return;
          sessionReady = true;
        },
        onmessage: (message: LiveServerMessage) => {
          if (closedByClient) return;

          if (message.setupComplete && !markedConnected) {
            markedConnected = true;
            sessionReady = true;
            sendJson({ type: "status", status: "connected", voice: safeVoice });
          }

          const content = message.serverContent;
          if (!content) return;

          if (content.inputTranscription?.text) {
            sendJson({
              type: "input_transcript",
              text: content.inputTranscription.text,
            });
          }
          if (content.outputTranscription?.text) {
            const cleanOut = stripEmojis(content.outputTranscription.text);
            if (cleanOut) {
              sendJson({
                type: "output_transcript",
                text: cleanOut,
              });
            }
          }
          for (const part of content.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              sendJson({
                type: "audio",
                data: part.inlineData.data,
                mimeType: part.inlineData.mimeType || "audio/pcm;rate=24000",
              });
            }
          }
          if (content.interrupted) {
            sendJson({ type: "interrupted" });
          }
          if (content.turnComplete) {
            sendJson({ type: "turn_complete" });
          }
        },
        onerror: (event: ErrorEvent | unknown) => {
          if (closedByClient) return;
          const msg =
            event && typeof event === "object" && "message" in event
              ? String((event as { message: unknown }).message)
              : "Gemini Live API connection encountered an error.";
          sendJson({ type: "error", message: msg });
        },
        onclose: () => {
          sessionReady = false;
          if (!closedByClient) {
            sendJson({ type: "status", status: "closed" });
          }
        },
      },
    });

    if (closedByClient) {
      try {
        session.close();
      } catch {
        // ignore
      }
      return;
    }

    liveSession = session;
    sessionReady = true;
    // Fallback in case setupComplete arrived before assignment
    if (!markedConnected) {
      markedConnected = true;
      sendJson({ type: "status", status: "connected", voice: safeVoice });
    }
  } catch (err) {
    if (!closedByClient) {
      const mapped = getFriendlyGeminiError(err);
      sendJson({ type: "error", message: mapped.message });
      clientWs.close(1011, "Live API connection failed");
    }
  }
});

async function start() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: [".run.app", "localhost", "127.0.0.1"],
        ws: {
          server,
          path: "/__vite_hmr",
        },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`ARMAN AI v${APP_VERSION} server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start ARMAN AI server:", err);
  process.exit(1);
});
