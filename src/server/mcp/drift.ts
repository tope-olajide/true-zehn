/**
 * Drift check (FR-100), pure: compares an agent's proposed plan with the team's recorded decisions
 * and processes. It finds records the plan touches, plans that rely on an approach a newer record
 * replaced, and plans that do something a decision says to avoid. Deterministic: no AI, so the
 * answer is the same every time and every flag names the record and the words that matched.
 */

export type DriftRecord = { id: string; type: string; title: string; text: string; status: "active" | "superseded" | "archived"; decidedOn: string | null };
export type DriftFlag = { id: string; title: string; type: string; matched: string[]; reason: string };
export type DriftResult = { verdict: "aligned" | "check" | "conflict"; conflicts: DriftFlag[]; replaced: DriftFlag[]; follow: DriftFlag[]; summary: string };

const STOP = new Set(
  "the and for with that this from into onto over under about after before then than when what which while will would should could have has had are was were been being use using used our your their they them its it's not but all any can may might must just also only very more most some such each other same new old make made do does did done get got via per out off on in at by to of a an or as is be we us you i".split(" "),
);

/** Lowercase word stems of 3+ letters, minus stop words. Light stemming keeps "indexes" ≈ "index". */
export function terms(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().match(/[a-z0-9][a-z0-9+#.-]*[a-z0-9+#]|[a-z0-9]{3,}/g) ?? []) {
    const w = raw.replace(/\.+$/, "");
    if (w.length < 3 || STOP.has(w)) continue;
    const stem = w.length > 5 && w.endsWith("ing") ? w.slice(0, -3) : w.length > 4 && w.endsWith("es") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w.length > 4 && w.endsWith("ed") ? w.slice(0, -2) : w;
    out.push(stem);
  }
  return out;
}

const NEGATION = /\b(?:don'?t use|do not use|don'?t|do not|never use|never|avoid|stop(?:ped)? using|no longer use|instead of|not use|won'?t use|rather than|deprecat\w*|ban(?:ned)?)\b\s+([^.;:,\n]{2,80})/gi;
/** The avoided thing ends where its context starts: "avoid Elasticsearch for invoice search" → Elasticsearch. */
const CONTEXT = /\s+(?:for|in|when|because|since|as|unless|until|with|so)\s.*$/i;

/** Things a record says not to do, each as its terms ("never deploy on Fridays" → [deploy, friday]). */
export function avoidedPhrases(text: string): string[][] {
  const out: string[][] = [];
  for (const m of text.matchAll(NEGATION)) {
    const p = terms(m[1].replace(CONTEXT, "")).slice(0, 3);
    if (p.length) out.push(p);
  }
  return out;
}

export const avoidedTerms = (text: string) => [...new Set(avoidedPhrases(text).flat())];

export function driftCheck(plan: string, records: DriftRecord[], minShared = 2): DriftResult {
  const planTerms = new Set(terms(plan));
  const conflicts: DriftFlag[] = [];
  const replaced: DriftFlag[] = [];
  const follow: DriftFlag[] = [];
  for (const r of records) {
    if (r.status === "archived") continue;
    const recTerms = new Set(terms(`${r.title} ${r.text}`));
    const shared = [...recTerms].filter((t) => planTerms.has(t));
    // A conflict needs the whole avoided phrase in the plan: "never deploy on Fridays" isn't "deploy billing".
    const avoided = [...new Set(avoidedPhrases(`${r.title}. ${r.text}`).filter((p) => p.every((t) => planTerms.has(t))).flat())];
    const base = { id: r.id, title: r.title, type: r.type };
    if (r.status === "active" && avoided.length) {
      conflicts.push({ ...base, matched: avoided, reason: `This ${r.type} says not to use ${avoided.join(", ")}, and the plan mentions it.` });
    } else if (shared.length >= minShared) {
      if (r.status === "superseded") replaced.push({ ...base, matched: shared.slice(0, 6), reason: "The plan matches an approach a newer record replaced. Check the newer one first." });
      else follow.push({ ...base, matched: shared.slice(0, 6), reason: `Related ${r.type}${r.decidedOn ? ` from ${r.decidedOn}` : ""}: follow it or say why not.` });
    }
  }
  const byStrength = (a: DriftFlag, b: DriftFlag) => b.matched.length - a.matched.length;
  conflicts.sort(byStrength);
  replaced.sort(byStrength);
  follow.sort(byStrength);
  const verdict = conflicts.length ? "conflict" : replaced.length ? "check" : "aligned";
  const summary =
    verdict === "conflict"
      ? `${conflicts.length} recorded ${conflicts.length === 1 ? "decision conflicts" : "decisions conflict"} with this plan.`
      : verdict === "check"
        ? `The plan relies on ${replaced.length} approach${replaced.length === 1 ? "" : "es"} that ${replaced.length === 1 ? "was" : "were"} replaced.`
        : follow.length
          ? `No conflicts found. ${follow.length} related record${follow.length === 1 ? "" : "s"} to follow.`
          : "No related decisions found. That doesn't mean there are none: only recorded, visible decisions are checked.";
  return { verdict, conflicts: conflicts.slice(0, 10), replaced: replaced.slice(0, 10), follow: follow.slice(0, 10), summary };
}

/** Markdown for the agent briefing (context pack). Every line carries a link back to the record. */
export function briefingMarkdown(p: {
  workspace: string;
  topic: string | null;
  decisions: { title: string; decidedOn: string | null; href: string }[];
  processes: { title: string; href: string }[];
  goals: { title: string; status: string; progress: number; href: string }[];
  blockers: { title: string; who: string; href: string }[];
  shipped: { title: string; date: string; href: string }[];
}): string {
  const sec = (title: string, lines: string[]) => (lines.length ? [`## ${title}`, ...lines, ""] : []);
  return [
    `# Agent briefing: ${p.workspace}${p.topic ? ` (topic: ${p.topic})` : ""}`,
    "",
    "Only records this key can see. Follow the decisions and processes; ask a person before going against one. Run drift_check on your plan before starting.",
    "",
    ...sec("Decisions to respect", p.decisions.map((d) => `- ${d.title}${d.decidedOn ? ` (${d.decidedOn})` : ""} <${d.href}>`)),
    ...sec("How we work (processes)", p.processes.map((d) => `- ${d.title} <${d.href}>`)),
    ...sec("Goals in flight", p.goals.map((g) => `- ${g.title}: ${g.status.replace("_", " ")}, ${g.progress}% <${g.href}>`)),
    ...sec("Open blockers", p.blockers.map((b) => `- ${b.title} (${b.who}) <${b.href}>`)),
    ...sec("Shipped in the last 14 days", p.shipped.map((s) => `- ${s.date}: ${s.title} <${s.href}>`)),
  ].join("\n");
}
