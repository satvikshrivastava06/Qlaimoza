/**
 * QLAIMOZA — Unified LLM Client with 3-Tier Automatic Fallback
 *
 * Fallback chain (text):
 *   1. Gemini          — primary provider
 *   2. Groq            — fallback on Gemini 429 / quota
 *      • Retries up to 2× with exponential back-off on Groq per-minute limits
 *   3. GitHub Models   — tertiary fallback if GITHUB_TOKEN is set in .env.local
 *      • Free for every GitHub account: 150 req/day, 8 req/min
 *      • Set GITHUB_TOKEN=ghp_xxxx in .env.local to enable
 *
 * Fallback chain (vision):
 *   1. Gemini Vision   — primary
 *   2. Groq Llama-4-Scout — fallback on quota errors
 *
 * Fallback triggers on any Gemini error indicating exhaustion:
 *   - HTTP 429  (Too Many Requests / quota)
 *   - HTTP 503  (Service Unavailable)
 *   - Error messages containing: quota, limit, rate, exceeded, unavailable, overloaded
 */

import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";

// ─────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────
export interface GenerateOptions {
  model?: string;
  temperature?: number;
  /** JSON schema for structured output — Gemini-only; Groq/GitHub fall back to unstructured */
  responseSchema?: unknown;
  responseMimeType?: string;
}

export interface GenerateResult {
  text: string;
  /** Which provider actually served the response */
  provider: "gemini" | "groq" | "github";
  /** Model used on the fallback provider (only set when provider !== "gemini") */
  groqModel?: string;
  totalTokens?: number;
}

export type VisionMimeType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

// ─────────────────────────────────────────────────────────────
// GROQ MODEL MAPS
// ─────────────────────────────────────────────────────────────
const GROQ_TEXT_MODEL_MAP: Record<string, string> = {
  "gemini-2.5-flash": "llama-3.3-70b-versatile",
  "gemini-2.5-pro": "llama-3.3-70b-versatile",
  "gemini-2.0-flash": "llama-3.1-8b-instant",   // 128k context
  "gemini-2.0-flash-exp": "llama-3.1-8b-instant",
  "gemini-1.5-flash": "llama-3.1-8b-instant",
  "gemini-1.5-pro": "llama-3.3-70b-versatile",
};

/** Vision fallback — Llama 4 Scout is Groq's best multimodal model (128K ctx, base64 up to 4MB) */
const GROQ_VISION_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";

function toGroqTextModel(geminiModel: string): string {
  return GROQ_TEXT_MODEL_MAP[geminiModel] ?? "llama-3.3-70b-versatile";
}

// ─────────────────────────────────────────────────────────────
// RATE LIMIT DETECTOR
// ─────────────────────────────────────────────────────────────
export function isRateLimitOrQuotaError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("quota") ||
    msg.includes("rate limit") ||
    msg.includes("rate_limit") ||
    msg.includes("exceeded") ||
    msg.includes("too many") ||
    msg.includes("unavailable") ||
    msg.includes("overloaded") ||
    msg.includes("503") ||
    msg.includes("resource_exhausted")
  );
}

// ─────────────────────────────────────────────────────────────
// SLEEP HELPER
// ─────────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// ─────────────────────────────────────────────────────────────
// GROQ KEY HELPER
// ─────────────────────────────────────────────────────────────
function getGroqClient(): Groq {
  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey || groqKey === "your_groq_api_key_here") {
    throw new Error(
      "Groq API key not configured. Add GROQ_API_KEY to .env.local to enable automatic fallback."
    );
  }
  return new Groq({ apiKey: groqKey });
}

// ─────────────────────────────────────────────────────────────
// GROQ TEXT FALLBACK  (with per-minute rate-limit retry)
// Retries up to MAX_GROQ_RETRIES times with exponential back-off
// when Groq returns a per-minute rate-limit error (distinct from
// a full quota exhaustion, where we immediately switch provider).
// ─────────────────────────────────────────────────────────────
const MAX_GROQ_RETRIES = 2;
const GROQ_RETRY_DELAY_MS = 3000; // 3 s between retries

async function generateWithGroq(
  prompt: string,
  geminiModel: string,
  temperature: number
): Promise<GenerateResult> {
  const groq = getGroqClient();
  const groqModel = toGroqTextModel(geminiModel);

  for (let attempt = 0; attempt <= MAX_GROQ_RETRIES; attempt++) {
    try {
      const completion = await groq.chat.completions.create({
        model: groqModel,
        messages: [{ role: "user", content: prompt }],
        temperature,
        max_tokens: 4096,
      });

      const text = completion.choices[0]?.message?.content ?? "";
      const totalTokens =
        (completion.usage?.prompt_tokens ?? 0) +
        (completion.usage?.completion_tokens ?? 0);

      return { text, provider: "groq", groqModel, totalTokens };

    } catch (groqErr: unknown) {
      const isRetryable = isRateLimitOrQuotaError(groqErr);
      if (isRetryable && attempt < MAX_GROQ_RETRIES) {
        const delay = GROQ_RETRY_DELAY_MS * (attempt + 1); // 3 s, 6 s
        console.warn(
          `[Groq Rate Limit] Attempt ${attempt + 1}/${MAX_GROQ_RETRIES + 1} — ` +
          `retrying in ${delay / 1000}s...`
        );
        await sleep(delay);
        continue;
      }
      throw groqErr; // final attempt or non-retriable — propagate
    }
  }

  // TypeScript safety — never reached
  throw new Error("Groq: exceeded retry limit");
}

// ─────────────────────────────────────────────────────────────
// GITHUB MODELS FALLBACK  (tertiary — free for every GitHub acct)
// Uses the Azure AI Inference endpoint that backs GitHub Models.
// Enable by adding GITHUB_TOKEN=ghp_xxxx to .env.local.
// Quota: ~150 req/day, 8 req/min — enough for appeal edge cases.
// ─────────────────────────────────────────────────────────────
const GITHUB_MODELS_ENDPOINT = "https://models.inference.ai.azure.com/chat/completions";
const GITHUB_FALLBACK_MODEL = "meta-llama-3.1-8b-instruct";

async function generateWithGitHubModels(
  prompt: string,
  temperature: number
): Promise<GenerateResult> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    throw new Error(
      "GitHub Models fallback not configured. " +
      "Add GITHUB_TOKEN=ghp_xxxx to .env.local for a free tertiary provider."
    );
  }

  const response = await fetch(GITHUB_MODELS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`,
    },
    body: JSON.stringify({
      model: GITHUB_FALLBACK_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature,
      max_tokens: 4096,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`GitHub Models HTTP ${response.status}: ${body}`);
  }

  const data = await response.json() as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const text = data.choices?.[0]?.message?.content ?? "";
  const totalTokens =
    (data.usage?.prompt_tokens ?? 0) +
    (data.usage?.completion_tokens ?? 0);

  return {
    text,
    provider: "github",
    groqModel: `github/${GITHUB_FALLBACK_MODEL}`,
    totalTokens,
  };
}

// ─────────────────────────────────────────────────────────────
// GROQ VISION FALLBACK
// Sends a base64-encoded image to Llama 4 Scout (Groq's vision
// model). Groq accepts JPEG/PNG/WEBP/GIF as base64, up to 4MB
// per request. PDFs must be pre-converted to images by the caller.
// ─────────────────────────────────────────────────────────────
export async function generateVisionWithGroq(
  base64Image: string,   // raw base64, no data URI prefix
  mimeType: VisionMimeType,
  prompt: string,
  temperature = 0.1
): Promise<GenerateResult> {
  const groq = getGroqClient();

  // Groq expects the full data URI in image_url.url
  const dataUri = `data:${mimeType};base64,${base64Image}`;

  const completion = await groq.chat.completions.create({
    model: GROQ_VISION_MODEL,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: dataUri } },
        ],
      },
    ],
    temperature,
    max_tokens: 2048,
  });

  const text = completion.choices[0]?.message?.content ?? "";
  const totalTokens =
    (completion.usage?.prompt_tokens ?? 0) +
    (completion.usage?.completion_tokens ?? 0);

  return {
    text,
    provider: "groq",
    groqModel: GROQ_VISION_MODEL,
    totalTokens,
  };
}

// ─────────────────────────────────────────────────────────────
// MAIN CLIENT — returned from createLLMClient()
// ─────────────────────────────────────────────────────────────
export interface LLMClient {
  /**
   * Generate text.
   * Fallback chain: Gemini → Groq (with retry) → GitHub Models
   */
  generate(prompt: string, options?: GenerateOptions): Promise<GenerateResult>;

  /**
   * Generate from an image. Tries Gemini Vision first; falls back
   * to Groq Llama-4-Scout on quota/rate-limit errors.
   * Pass raw base64 (no data URI prefix) and the image MIME type.
   */
  generateVision(
    base64Image: string,
    mimeType: VisionMimeType,
    prompt: string,
    temperature?: number
  ): Promise<GenerateResult>;

  /**
   * Low-level access to the underlying GoogleGenAI instance
   * for callers that need Gemini-specific features.
   */
  gemini: GoogleGenAI;
}

export function createLLMClient(geminiApiKey: string): LLMClient {
  const ai = new GoogleGenAI({ apiKey: geminiApiKey });

  return {
    gemini: ai,

    // ── TEXT GENERATION ────────────────────────────────────────
    async generate(
      prompt: string,
      options: GenerateOptions = {}
    ): Promise<GenerateResult> {
      const model = options.model ?? "gemini-2.5-flash";
      const temperature = options.temperature ?? 0.2;

      // ── Tier 1: Gemini ────────────────────────────────────────
      try {
        const config: Record<string, unknown> = { temperature };
        if (options.responseMimeType) config.responseMimeType = options.responseMimeType;
        if (options.responseSchema) config.responseSchema = options.responseSchema;

        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config,
        });

        return {
          text: response.text?.trim() ?? "",
          provider: "gemini",
          totalTokens: response.usageMetadata?.totalTokenCount,
        };

      } catch (geminiErr: unknown) {
        if (!isRateLimitOrQuotaError(geminiErr)) throw geminiErr;

        console.warn(
          `[LLM Fallback] Gemini ${model} hit quota/rate-limit. Switching to Groq.`,
          geminiErr instanceof Error ? geminiErr.message : geminiErr
        );

        // ── Tier 2: Groq (with retry back-off) ───────────────────
        try {
          return await generateWithGroq(prompt, model, temperature);
        } catch (groqErr: unknown) {
          // Groq also exhausted — try GitHub Models if configured
          const isGroqExhausted = isRateLimitOrQuotaError(groqErr);

          if (isGroqExhausted) {
            console.warn(
              `[LLM Fallback] Groq also hit rate-limit. Switching to GitHub Models...`
            );

            // ── Tier 3: GitHub Models (if token present) ──────────
            try {
              const result = await generateWithGitHubModels(prompt, temperature);
              console.log(`[LLM Fallback] GitHub Models served the response (${result.groqModel}).`);
              return result;
            } catch (githubErr: unknown) {
              // All three providers failed — surface a detailed error
              const geminiMsg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
              const groqMsg = groqErr instanceof Error ? groqErr.message : String(groqErr);
              const ghMsg = githubErr instanceof Error ? githubErr.message : String(githubErr);
              throw new Error(
                `All AI providers failed.\n  Gemini: ${geminiMsg}\n  Groq: ${groqMsg}\n  GitHub: ${ghMsg}`
              );
            }
          }

          // Non-quota Groq error — surface Gemini + Groq messages
          const geminiMsg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
          const groqMsg = groqErr instanceof Error ? groqErr.message : String(groqErr);
          throw new Error(
            `Both AI providers failed.\n  Gemini: ${geminiMsg}\n  Groq: ${groqMsg}`
          );
        }
      }
    },

    // ── VISION GENERATION ──────────────────────────────────────
    async generateVision(
      base64Image: string,
      mimeType: VisionMimeType,
      prompt: string,
      temperature = 0.1
    ): Promise<GenerateResult> {
      // ── Attempt 1: Gemini Vision ─────────────────────────────
      try {
        const response = await ai.models.generateContent({
          model: "gemini-2.0-flash",
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64Image } },
              ],
            },
          ],
          config: {
            temperature,
            responseMimeType: "application/json",
          },
        });

        return {
          text: response.text?.trim() ?? "",
          provider: "gemini",
          totalTokens: response.usageMetadata?.totalTokenCount,
        };

      } catch (geminiErr: unknown) {
        if (!isRateLimitOrQuotaError(geminiErr)) throw geminiErr;

        console.warn(
          `[Vision Fallback] Gemini Vision hit quota/rate-limit. Switching to Groq Llama-4-Scout.`,
          geminiErr instanceof Error ? geminiErr.message : geminiErr
        );

        // ── Attempt 2: Groq Vision fallback ─────────────────────
        try {
          return await generateVisionWithGroq(base64Image, mimeType, prompt, temperature);
        } catch (groqErr: unknown) {
          const geminiMsg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
          const groqMsg = groqErr instanceof Error ? groqErr.message : String(groqErr);
          throw new Error(
            `Both vision providers failed.\n  Gemini: ${geminiMsg}\n  Groq: ${groqMsg}`
          );
        }
      }
    },
  };
}
