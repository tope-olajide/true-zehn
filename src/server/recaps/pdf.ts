/**
 * PDF export (FR-062) from the recap snapshot, so the numbers match the page and Markdown exactly.
 * Standard Helvetica (no font files to ship); text outside Latin-1 is transliterated or dropped.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { RecapSnapshot } from "./snapshot";

const W = 595.28;
const H = 841.89;
const M = 56;

const MAP: Record<string, string> = { "\u2013": "-", "\u2014": "-", "\u2018": "'", "\u2019": "'", "\u201C": '"', "\u201D": '"', "\u2026": "...", "\u2022": "-", "\u00A0": " ", "\u2192": "->" };
/** Helvetica's WinAnsi encoding covers printable ASCII and Latin-1; everything else is mapped or removed. */
export function pdfSafe(s: string): string {
  return [...s.normalize("NFC")].map((ch) => MAP[ch] ?? ch).join("").replace(/[^\x20-\x7E\xA1-\xFF\n]/g, "");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of pdfSafe(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) line = next;
      else {
        if (line) out.push(line);
        // A single word wider than the line is hard-split.
        let w = word;
        while (font.widthOfTextAtSize(w, size) > width) {
          let n = w.length;
          while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > width) n--;
          out.push(w.slice(0, n));
          w = w.slice(n);
        }
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}

export async function recapPdf(s: RecapSnapshot): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(s.title));
  doc.setAuthor(pdfSafe(s.author));
  doc.setCreator("TrueZehn");
  doc.setProducer("TrueZehn");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.12, 0.16);
  const muted = rgb(0.4, 0.43, 0.48);
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const ensure = (h: number) => {
    if (y - h < M) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
  };
  const text = (t: string, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number; indent?: number } = {}) => {
    const size = o.size ?? 11;
    const font = o.font ?? regular;
    const lead = size * 1.4;
    for (const line of wrap(t, font, size, W - 2 * M - (o.indent ?? 0))) {
      ensure(lead);
      page.drawText(line, { x: M + (o.indent ?? 0), y: y - size, size, font, color: o.color ?? ink });
      y -= lead;
    }
    y -= o.gap ?? 4;
  };
  const heading = (t: string) => {
    ensure(40);
    y -= 10;
    text(t, { size: 15, font: bold, gap: 6 });
  };

  text(s.title, { size: 22, font: bold, gap: 6 });
  text(`${s.period.label} (${s.period.from} to ${s.period.to}) · ${s.workspace}`, { color: muted, size: 10 });
  text(`${s.kind === "contribution" ? "Contribution record" : "Recap"} by ${s.author}, generated ${s.generatedAt.slice(0, 10)}`, { color: muted, size: 10, gap: 10 });

  heading("By the numbers");
  if (!s.numbers.length) text("Nothing was recorded in this period.", { color: muted });
  for (const n of s.numbers) {
    text(`${n.value} ${n.label}${n.change ? ` (${n.change})` : ""}`, { font: bold, gap: 1 });
    text(`How this was counted: ${n.definition}`, { size: 9, color: muted, gap: 6, indent: 12 });
  }

  if (s.status === "insufficient") {
    heading("The story");
    text("Not enough happened in this period to tell a story, so there are no chapters.", { color: muted });
  } else if (s.chapters.length) {
    heading("The story");
    for (const c of s.chapters) {
      text(c.title, { size: 12, font: bold, gap: 2 });
      text(c.text, { gap: 2 });
      text(`${c.author === "ai" ? `AI interpretation${s.model ? ` (${s.model})` : ""}` : "Listed from records"}${c.evidence.length ? ` · Evidence: ${c.evidence.join("; ")}` : ""}`, { size: 9, color: muted, gap: 8 });
    }
  }

  if (s.moments.length) {
    heading("Moments");
    for (const m of s.moments) text(`${m.date}  ${m.kind}: ${m.title}`, { gap: 2 });
  }

  if (s.reflection) {
    heading("Reflection (written by a person)");
    text(s.reflection);
  }

  y -= 10;
  text("Numbers are counted from TrueZehn records. Chapters marked AI interpretation are written from those numbers and moments and may only use them.", { size: 9, color: muted });
  return doc.save();
}
