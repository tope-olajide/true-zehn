import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { CONTENT_MAX, wordCount } from "./rules";

export type Extracted = { title: string | null; author: string | null; siteName: string | null; text: string; excerpt: string | null; words: number };

/** Readable text from an HTML page (scripts and styles never run; linkedom only parses). */
export function extractHtml(html: string, url: string): Extracted {
  const { document } = parseHTML(html);
  const meta = (sel: string) => document.querySelector(sel)?.getAttribute("content")?.trim() || null;
  const fallbackTitle = meta('meta[property="og:title"]') ?? document.querySelector("title")?.textContent?.trim() ?? null;
  let article: ReturnType<Readability["parse"]> = null;
  try {
    article = new Readability(document as unknown as Document, { charThreshold: 200 }).parse();
  } catch {
    article = null;
  }
  const text = (article?.textContent ?? document.body?.textContent ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, CONTENT_MAX);
  let siteName = article?.siteName ?? meta('meta[property="og:site_name"]');
  if (!siteName) {
    try {
      siteName = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      siteName = null;
    }
  }
  return {
    title: (article?.title || fallbackTitle)?.slice(0, 200) ?? null,
    author: article?.byline?.slice(0, 120) ?? meta('meta[name="author"]'),
    siteName,
    text,
    excerpt: (article?.excerpt ?? meta('meta[name="description"]'))?.slice(0, 400) ?? null,
    words: wordCount(text),
  };
}

export async function extractPdf(bytes: Uint8Array): Promise<Extracted> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  let title: string | null = null;
  try {
    const meta = await pdf.getMetadata();
    title = ((meta.info as { Title?: string } | undefined)?.Title || "").trim() || null;
  } catch {
    title = null;
  }
  const clean = String(text).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, CONTENT_MAX);
  return { title, author: null, siteName: null, text: clean, excerpt: clean.slice(0, 300) || null, words: wordCount(clean) };
}

export function isPdf(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
}
