/**
 * AI model catalog rules (pure, testable). The list itself comes live from Netlify's AI Gateway
 * providers endpoint (see catalog.ts); this file decides which models suit TrueZehn's text work,
 * how costly each one is (1 to 5 stars) and what a typical call costs in credits.
 */

export const PROVIDERS = ["anthropic", "openai", "gemini"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_LABEL: Record<Provider, string> = { anthropic: "Anthropic", openai: "OpenAI", gemini: "Google Gemini" };

export const DEFAULT_MODEL = "claude-haiku-5-5";
export const DEFAULT_MAX_STARS = 3;
export const CREDITS_PER_USD = 180;

/** A typical TrueZehn call (a Morning Brief): about 3,000 tokens in and 400 out. */
const TYPICAL_IN = 3000;
const TYPICAL_OUT = 400;

export type ModelInfo = { id: string; provider: Provider; input: number; output: number; stars: 1 | 2 | 3 | 4 | 5; creditsPerCall: number };

/** Image, audio and dated snapshot ids are left out: they duplicate another entry or don't write text. */
export function isTextModel(id: string): boolean {
  if (/image|banana|customtools|codex|audio|realtime|tts|embed/i.test(id)) return false;
  if (/-\d{4}-\d{2}-\d{2}$|-\d{8}$/.test(id)) return false;
  if (/^chat-latest$|-latest$/.test(id)) return false;
  return true;
}

/** Cost per million tokens, weighted the way TrueZehn uses models (mostly input). */
export function weightedPrice(input: number, output: number): number {
  return (input * TYPICAL_IN + output * TYPICAL_OUT) / (TYPICAL_IN + TYPICAL_OUT);
}

/** 1 star is the lightest; 5 stars uses credits fastest. Thresholds are USD per million weighted tokens. */
export function starsFor(input: number, output: number): ModelInfo["stars"] {
  const p = weightedPrice(input, output);
  if (p <= 0.5) return 1;
  if (p <= 1.5) return 2;
  if (p <= 4) return 3;
  if (p <= 10) return 4;
  return 5;
}

export function creditsFor(inputTokens: number, outputTokens: number, input: number, output: number): number {
  return ((inputTokens * input + outputTokens * output) / 1_000_000) * CREDITS_PER_USD;
}

type Raw = { providers?: Record<string, { models?: Record<string, { pricing?: { input?: unknown; output?: unknown } }> }> };

/** Turns the providers/detailed response into TrueZehn's catalog, cheapest first within each provider. */
export function parseCatalog(json: unknown): ModelInfo[] {
  const providers = (json as Raw)?.providers;
  if (!providers || typeof providers !== "object") return [];
  const out: ModelInfo[] = [];
  for (const provider of PROVIDERS) {
    const models = providers[provider]?.models;
    if (!models || typeof models !== "object") continue;
    for (const [id, m] of Object.entries(models)) {
      const input = Number(m?.pricing?.input);
      const output = Number(m?.pricing?.output);
      if (!/^[a-z0-9][a-z0-9.-]{1,60}$/.test(id) || !isTextModel(id) || !Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0) continue;
      out.push({ id, provider, input, output, stars: starsFor(input, output), creditsPerCall: creditsFor(TYPICAL_IN, TYPICAL_OUT, input, output) });
    }
  }
  return out.sort((a, b) => PROVIDERS.indexOf(a.provider) - PROVIDERS.indexOf(b.provider) || weightedPrice(a.input, a.output) - weightedPrice(b.input, b.output) || a.id.localeCompare(b.id));
}

export function providerOf(id: string): Provider | null {
  if (id.startsWith("claude")) return "anthropic";
  if (id.startsWith("gemini")) return "gemini";
  if (/^(gpt|o\d)/.test(id)) return "openai";
  return null;
}

/**
 * The model a person's AI call uses: their pick if it's still offered and within the owner's cost
 * limit, otherwise the instance default (and if that's gone too, the cheapest model offered).
 */
export function chooseModel(catalog: ModelInfo[], pick: string | null | undefined, policy: { defaultModel: string; maxStars: number }): ModelInfo | null {
  const byId = new Map(catalog.map((m) => [m.id, m]));
  const picked = pick ? byId.get(pick) : undefined;
  if (picked && picked.stars <= policy.maxStars) return picked;
  const def = byId.get(policy.defaultModel);
  if (def) return def;
  return [...catalog].sort((a, b) => weightedPrice(a.input, a.output) - weightedPrice(b.input, b.output))[0] ?? null;
}

/** "Claude Haiku 5.5", "GPT 6 Luna", "Gemini 3.1 Flash Lite": readable names from model ids. */
export function modelLabel(id: string): string {
  const words = id.replace(/^gpt-/, "GPT ").split("-");
  const merged: string[] = [];
  for (const w of words) {
    if (/^\d+$/.test(w) && merged.length && /^\d+(\.\d+)?$/.test(merged[merged.length - 1]!)) merged[merged.length - 1] += `.${w}`;
    else merged.push(w);
  }
  return merged.map((w) => (w.startsWith("GPT") ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}
