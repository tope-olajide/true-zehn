import "server-only";

export const AI_MODEL = process.env.TRUEZEHN_AI_MODEL ?? "claude-haiku-5-5";
const TIMEOUT_MS = 25_000;

export class AiUnavailableError extends Error {}

/** True when Netlify AI Gateway has injected its Anthropic settings (credit-based plans, after a deploy). */
export function aiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_BASE_URL);
}

/** One Messages API call through Netlify AI Gateway (no provider key: Netlify injects it). */
export async function callModel(input: { system: string; user: string; maxTokens: number }) {
  if (!aiConfigured()) throw new AiUnavailableError("AI Gateway isn't active on this deploy.");
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  const res = await client.messages.create({
    model: AI_MODEL,
    max_tokens: input.maxTokens,
    system: input.system,
    messages: [{ role: "user", content: input.user }],
  });
  return {
    model: AI_MODEL,
    text: res.content.map((b) => (b.type === "text" ? b.text : "")).join(""),
    inputTokens: res.usage.input_tokens,
    outputTokens: res.usage.output_tokens,
  };
}

/** Streams a Messages API answer through Netlify AI Gateway, text delta by delta, then usage. */
export async function* streamModel(input: { system: string; user: string; maxTokens: number }): AsyncGenerator<{ text: string } | { done: true; model: string; inputTokens: number; outputTokens: number }> {
  if (!aiConfigured()) throw new AiUnavailableError("AI Gateway isn't active on this deploy.");
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  const stream = client.messages.stream({ model: AI_MODEL, max_tokens: input.maxTokens, system: input.system, messages: [{ role: "user", content: input.user }] });
  for await (const ev of stream) {
    if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") yield { text: ev.delta.text };
  }
  const final = await stream.finalMessage();
  yield { done: true, model: AI_MODEL, inputTokens: final.usage.input_tokens, outputTokens: final.usage.output_tokens };
}
