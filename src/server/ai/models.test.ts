import { describe, expect, it } from "vitest";
import { chooseModel, isTextModel, modelLabel, parseCatalog, starsFor } from "./models";

const live = {
  providers: {
    anthropic: { models: { "claude-haiku-5-5": { pricing: { input: 0.1, output: 0.5 } }, "claude-sonnet-5-5": { pricing: { input: 2, output: 10 } }, "claude-opus-5-5": { pricing: { input: 4, output: 20 } }, "claude-haiku-4-5-20251001": { pricing: { input: 1, output: 5 } } } },
    openai: { models: { "gpt-6-luna": { pricing: { input: 0.1, output: 0.5 } }, "gpt-5.4-pro": { pricing: { input: 30, output: 180 } }, "gpt-image-2": { pricing: { input: 5, output: 30 } }, "chat-latest": { pricing: { input: 5, output: 30 } } } },
    gemini: { models: { "gemini-3.1-flash-lite": { pricing: { input: 0.25, output: 1.5 } }, "gemini-nano-banana-3": { pricing: { input: 1.5, output: 30 } } } },
    openrouter: { models: { "x-ai/grok-4.5": { pricing: { input: 2, output: 6 } } } },
  },
};

describe("@FR-090 AI model catalog and cost stars", () => {
  it("keeps text models from Anthropic, OpenAI and Gemini, without images or dated duplicates", () => {
    const ids = parseCatalog(live).map((m) => m.id);
    expect(ids).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "gpt-6-luna", "gpt-5.4-pro", "gemini-3.1-flash-lite"]);
    expect(isTextModel("gpt-image-2")).toBe(false);
    expect(parseCatalog({})).toEqual([]);
    expect(parseCatalog(null)).toEqual([]);
  });

  it("rates light models 1 star and the costliest 5", () => {
    expect(starsFor(0.1, 0.5)).toBe(1);
    expect(starsFor(0.75, 4.5)).toBe(2);
    expect(starsFor(2, 10)).toBe(3);
    expect(starsFor(4, 20)).toBe(4);
    expect(starsFor(30, 180)).toBe(5);
  });

  it("estimates credits for a typical brief at 180 credits per dollar", () => {
    const haiku = parseCatalog(live).find((m) => m.id === "claude-haiku-5-5")!;
    expect(haiku.creditsPerCall).toBeCloseTo(((3000 * 0.1 + 400 * 0.5) / 1e6) * 180, 6);
  });

  it("uses a person's pick only within the owner's star limit, else the default", () => {
    const cat = parseCatalog(live);
    const policy = { defaultModel: "claude-haiku-5-5", maxStars: 3 };
    expect(chooseModel(cat, "claude-sonnet-5-5", policy)?.id).toBe("claude-sonnet-5-5");
    expect(chooseModel(cat, "gpt-5.4-pro", policy)?.id).toBe("claude-haiku-5-5");
    expect(chooseModel(cat, "retired-model", policy)?.id).toBe("claude-haiku-5-5");
    expect(chooseModel(cat, null, { defaultModel: "gone", maxStars: 3 })?.id).toBe("claude-haiku-5-5");
  });

  it("names models readably", () => {
    expect(modelLabel("claude-haiku-5-5")).toBe("Claude Haiku 5.5");
    expect(modelLabel("gpt-6-luna")).toBe("GPT 6 Luna");
    expect(modelLabel("gemini-3.1-flash-lite")).toBe("Gemini 3.1 Flash Lite");
  });
});
