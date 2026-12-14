import "server-only";
import { modelFor, providerReady } from "./catalog";
import type { ModelInfo } from "./models";

const TIMEOUT_MS = 25_000;

export class AiUnavailableError extends Error {}

/** True when Netlify AI Gateway has injected provider settings (credit-based plans, after a deploy). */
export function aiConfigured(): boolean {
  return providerReady("anthropic") || providerReady("openai") || providerReady("gemini");
}

type Input = { system: string; user: string; maxTokens: number; userId?: string | null };
type Result = { model: string; text: string; inputTokens: number; outputTokens: number };

/** 400s that mean "this model doesn't take that option": retried once without it. */
const unsupportedOption = (e: unknown) => {
  const s = e as { status?: number; message?: string };
  return (s?.status === 400 || /\b400\b/.test(String(s?.message))) && /reasoning|effort|thinking|budget|unsupported|not supported/i.test(String(s?.message));
};

async function pick(userId: string | null | undefined): Promise<ModelInfo> {
  if (!aiConfigured()) throw new AiUnavailableError("AI Gateway isn't active on this deploy.");
  return modelFor(userId);
}

/**
 * One call through Netlify AI Gateway with the person's chosen model, using each provider's own
 * SDK with the credentials Netlify injects (no keys in TrueZehn).
 */
export async function callModel(input: Input): Promise<Result> {
  const m = await pick(input.userId);
  if (m.provider === "openai") return openaiCall(m.id, input);
  if (m.provider === "gemini") return geminiCall(m.id, input);
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const res = await new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 }).messages.create({ model: m.id, max_tokens: input.maxTokens, system: input.system, messages: [{ role: "user", content: input.user }] });
  return { model: m.id, text: res.content.map((b) => (b.type === "text" ? b.text : "")).join(""), inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
}

async function openaiCall(model: string, input: Input): Promise<Result> {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ timeout: TIMEOUT_MS, maxRetries: 1 });
  const base = { model, instructions: input.system, input: input.user };
  let res;
  try {
    res = await client.responses.create({ ...base, max_output_tokens: input.maxTokens, ...(/^gpt-4/.test(model) ? {} : { reasoning: { effort: "none" as const } }) });
  } catch (e) {
    if (!unsupportedOption(e)) throw e;
    // Reasoning-only models: let them think, with room for it in the output budget.
    res = await client.responses.create({ ...base, max_output_tokens: input.maxTokens * 4 });
  }
  return { model, text: res.output_text ?? "", inputTokens: res.usage?.input_tokens ?? 0, outputTokens: res.usage?.output_tokens ?? 0 };
}

async function geminiCall(model: string, input: Input): Promise<Result> {
  const { GoogleGenAI } = await import("@google/genai");
  const client = new GoogleGenAI({});
  const base = { model, contents: input.user };
  let res;
  try {
    res = await client.models.generateContent({ ...base, config: { systemInstruction: input.system, maxOutputTokens: input.maxTokens, thinkingConfig: { thinkingBudget: 0 }, abortSignal: AbortSignal.timeout(TIMEOUT_MS) } });
  } catch (e) {
    if (!unsupportedOption(e)) throw e;
    res = await client.models.generateContent({ ...base, config: { systemInstruction: input.system, maxOutputTokens: input.maxTokens * 4, abortSignal: AbortSignal.timeout(TIMEOUT_MS) } });
  }
  const u = res.usageMetadata;
  return { model, text: res.text ?? "", inputTokens: u?.promptTokenCount ?? 0, outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0) };
}

type StreamEv = { text: string } | { done: true; model: string; inputTokens: number; outputTokens: number };

/** Streams an answer through Netlify AI Gateway, text delta by delta, then usage. */
export async function* streamModel(input: Input): AsyncGenerator<StreamEv> {
  const m = await pick(input.userId);
  if (m.provider === "openai") {
    yield* openaiStream(m.id, input);
    return;
  }
  if (m.provider === "gemini") {
    yield* geminiStream(m.id, input);
    return;
  }
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const stream = new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 }).messages.stream({ model: m.id, max_tokens: input.maxTokens, system: input.system, messages: [{ role: "user", content: input.user }] });
  for await (const ev of stream) {
    if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") yield { text: ev.delta.text };
  }
  const final = await stream.finalMessage();
  yield { done: true, model: m.id, inputTokens: final.usage.input_tokens, outputTokens: final.usage.output_tokens };
}

async function* openaiStream(model: string, input: Input): AsyncGenerator<StreamEv> {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ timeout: TIMEOUT_MS, maxRetries: 1 });
  const base = { model, instructions: input.system, input: input.user, stream: true as const };
  let stream;
  try {
    stream = await client.responses.create({ ...base, max_output_tokens: input.maxTokens, ...(/^gpt-4/.test(model) ? {} : { reasoning: { effort: "none" as const } }) });
  } catch (e) {
    if (!unsupportedOption(e)) throw e;
    stream = await client.responses.create({ ...base, max_output_tokens: input.maxTokens * 4 });
  }
  let usage = { input: 0, output: 0 };
  for await (const ev of stream) {
    if (ev.type === "response.output_text.delta") yield { text: ev.delta };
    else if (ev.type === "response.completed") usage = { input: ev.response.usage?.input_tokens ?? 0, output: ev.response.usage?.output_tokens ?? 0 };
  }
  yield { done: true, model, inputTokens: usage.input, outputTokens: usage.output };
}

async function* geminiStream(model: string, input: Input): AsyncGenerator<StreamEv> {
  const { GoogleGenAI } = await import("@google/genai");
  const client = new GoogleGenAI({});
  const base = { model, contents: input.user };
  let stream;
  try {
    stream = await client.models.generateContentStream({ ...base, config: { systemInstruction: input.system, maxOutputTokens: input.maxTokens, thinkingConfig: { thinkingBudget: 0 }, abortSignal: AbortSignal.timeout(TIMEOUT_MS) } });
  } catch (e) {
    if (!unsupportedOption(e)) throw e;
    stream = await client.models.generateContentStream({ ...base, config: { systemInstruction: input.system, maxOutputTokens: input.maxTokens * 4, abortSignal: AbortSignal.timeout(TIMEOUT_MS) } });
  }
  let usage = { input: 0, output: 0 };
  for await (const chunk of stream) {
    if (chunk.text) yield { text: chunk.text };
    const u = chunk.usageMetadata;
    if (u) usage = { input: u.promptTokenCount ?? usage.input, output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) || usage.output };
  }
  yield { done: true, model, inputTokens: usage.input, outputTokens: usage.output };
}
