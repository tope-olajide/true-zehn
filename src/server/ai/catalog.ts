import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { instanceSettings, user } from "@/server/db/schema";
import { chooseModel, creditsFor, DEFAULT_MAX_STARS, DEFAULT_MODEL, modelLabel, parseCatalog, PROVIDER_LABEL, starsFor, type ModelInfo, type Provider } from "./models";

/**
 * The live model list from Netlify AI Gateway (no auth needed), cached for 6 hours per function
 * instance. Netlify adds and retires models, so nothing here is hardcoded except the fallback used
 * when the endpoint can't be reached.
 */
const URL = "https://api.netlify.com/api/v1/ai-gateway/providers/detailed";
const TTL_MS = 6 * 60 * 60 * 1000;
let cache: { at: number; list: ModelInfo[] } | null = null;

const ENV: Record<Provider, string> = { anthropic: "ANTHROPIC_BASE_URL", openai: "OPENAI_BASE_URL", gemini: "GOOGLE_GEMINI_BASE_URL" };
/** A provider is usable when Netlify injected its gateway URL into this deploy. */
export const providerReady = (p: Provider) => Boolean(process.env[ENV[p]]);

const FALLBACK: ModelInfo[] = [{ id: DEFAULT_MODEL, provider: "anthropic", input: 0.1, output: 0.5, stars: starsFor(0.1, 0.5), creditsPerCall: creditsFor(3000, 400, 0.1, 0.5) }];

export async function modelCatalog(): Promise<ModelInfo[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.list;
  try {
    const res = await fetch(URL, { signal: AbortSignal.timeout(5000), headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = parseCatalog(await res.json());
    if (!list.length) throw new Error("empty model list");
    cache = { at: Date.now(), list };
    return list;
  } catch (e) {
    console.error("AI model list unavailable", e instanceof Error ? e.message : e);
    return cache?.list ?? FALLBACK;
  }
}

/** Models people can actually call on this deploy. */
export async function availableModels(): Promise<ModelInfo[]> {
  const list = (await modelCatalog()).filter((m) => providerReady(m.provider));
  return list.length ? list : FALLBACK;
}

export type ModelPolicy = { defaultModel: string; maxStars: number };

export async function modelPolicy(): Promise<ModelPolicy> {
  const [row] = await getDb().select({ limits: instanceSettings.limits }).from(instanceSettings).limit(1);
  const l = (row?.limits ?? {}) as { aiDefaultModel?: string; aiMaxStars?: number };
  return { defaultModel: l.aiDefaultModel || process.env.TRUEZEHN_AI_MODEL || DEFAULT_MODEL, maxStars: Number.isInteger(l.aiMaxStars) ? l.aiMaxStars! : DEFAULT_MAX_STARS };
}

/** The model this person's AI calls use right now (their pick within the owner's limit, else the default). */
export async function modelFor(userId: string | null | undefined): Promise<ModelInfo> {
  const [catalog, policy, pick] = await Promise.all([
    availableModels(),
    modelPolicy(),
    userId ? getDb().select({ m: user.aiModel }).from(user).where(eq(user.id, userId)).limit(1).then((r) => r[0]?.m ?? null) : Promise.resolve(null),
  ]);
  return chooseModel(catalog, pick, policy) ?? FALLBACK[0]!;
}

/** Token prices (USD per million) for the usage ledger; a model no longer listed uses $1 in / $5 out. */
export async function priceOf(model: string | null): Promise<{ input: number; output: number }> {
  const m = (await modelCatalog()).find((x) => x.id === model);
  return m ? { input: m.input, output: m.output } : { input: 1, output: 5 };
}

/** The picker's rows: readable name, provider, 1-5 cost stars and credits for a typical brief. */
export async function modelOptions() {
  return (await availableModels()).map((m) => ({ id: m.id, label: modelLabel(m.id), provider: PROVIDER_LABEL[m.provider], stars: m.stars, credits: m.creditsPerCall }));
}

/** What a person sees in Settings → AI model. */
export async function myModelView(userId: string) {
  const [options, policy, [row]] = await Promise.all([modelOptions(), modelPolicy(), getDb().select({ m: user.aiModel }).from(user).where(eq(user.id, userId)).limit(1)]);
  const effective = await modelFor(userId);
  const def = options.find((o) => o.id === policy.defaultModel) ?? options.find((o) => o.id === effective.id) ?? options[0]!;
  const pick = row?.m && options.some((o) => o.id === row.m) ? row.m : "";
  return { options, policy, pick, defaultId: def.id, defaultLabel: def.label, effective: { id: effective.id, label: modelLabel(effective.id), stars: effective.stars }, pickIgnored: Boolean(row?.m) && row!.m !== effective.id };
}
