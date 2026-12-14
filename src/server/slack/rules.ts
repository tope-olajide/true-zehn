/**
 * Slack inbound rules (Task 29), pure: request signatures, the /truezehn command grammar, Block Kit
 * modals for check-ins and goal updates, and reading their submissions. No network, no database.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** Slack signs `v0:<timestamp>:<raw body>` with the app's signing secret. Requests older than 5 minutes are replays. */
export function verifySlackSignature(secret: string, timestamp: string | null, rawBody: string, signature: string | null, now = Date.now()): boolean {
  if (!timestamp || !signature?.startsWith("v0=") || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = Buffer.from(`v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${rawBody}`, "utf8").digest("hex")}`);
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export type Command = { cmd: "checkin" | "update" | "ask" | "help"; rest: string };

export function parseCommand(text: string): Command {
  const t = text.trim();
  const [first = "", ...more] = t.split(/\s+/);
  const rest = more.join(" ").trim();
  const w = first.toLowerCase();
  if (w === "checkin" || w === "check-in" || w === "standup") return { cmd: "checkin", rest };
  if (w === "update" || w === "goal") return { cmd: "update", rest };
  if (w === "ask") return { cmd: "ask", rest };
  // "/truezehn what did we decide about search?" is a question too.
  if (t.length >= 8 && t.includes(" ") && w !== "help") return { cmd: "ask", rest: t };
  return { cmd: "help", rest };
}

export const HELP_TEXT = [
  "*TrueZehn in Slack*",
  "• `/truezehn checkin`: write today's check-in (progress, plan, blockers)",
  "• `/truezehn update`: post an update on a goal you own or contribute to",
  "• `/truezehn ask <question>`: ask Zehn; answers cite records you can see, and only you see the reply",
].join("\n");

// Block Kit ----------------------------------------------------------------------------------------

type Opt = { id: string; name: string };
const pt = (text: string) => ({ type: "plain_text" as const, text: text.slice(0, 150), emoji: true });
const option = (value: string, label: string) => ({ text: pt(label.slice(0, 75)), value });

function textInput(blockId: string, label: string, o: { multiline?: boolean; optional?: boolean; initial?: string | null; placeholder?: string; max?: number; hint?: string } = {}) {
  return {
    type: "input",
    block_id: blockId,
    optional: o.optional ?? true,
    label: pt(label),
    ...(o.hint ? { hint: pt(o.hint) } : {}),
    element: {
      type: "plain_text_input",
      action_id: "v",
      multiline: o.multiline ?? false,
      max_length: o.max ?? 3000,
      ...(o.initial ? { initial_value: o.initial.slice(0, o.max ?? 3000) } : {}),
      ...(o.placeholder ? { placeholder: pt(o.placeholder) } : {}),
    },
  };
}

function selectInput(blockId: string, label: string, options: { value: string; label: string }[], initial: string | null, optional = false) {
  const opts = options.slice(0, 100).map((o) => option(o.value, o.label));
  const init = opts.find((o) => o.value === initial);
  return { type: "input", block_id: blockId, optional, label: pt(label), element: { type: "static_select", action_id: "v", options: opts, ...(init ? { initial_option: init } : {}) } };
}

export type CheckinPrefill = { teamId: string | null; progress: string | null; plan: string | null; blockers: string | null; visibility: "team" | "workspace" };

export function checkinModal(teams: Opt[], today: string, prefill: CheckinPrefill | null, metadata: string) {
  const blocks: unknown[] = [
    { type: "context", elements: [{ type: "mrkdwn", text: `Check-in for *${today}*. Reflections, energy and team questions stay in TrueZehn.` }] },
    textInput("progress", "What did you get done?", { multiline: true, initial: prefill?.progress, placeholder: "Shipped the billing page" }),
    textInput("plan", "What's next?", { multiline: true, initial: prefill?.plan, hint: "One item per line." }),
    textInput("blockers", "Anything blocking you?", { multiline: true, initial: prefill?.blockers, hint: "One blocker per line. Name who you're waiting on in TrueZehn." }),
  ];
  if (teams.length) blocks.push(selectInput("team", "Team", [{ value: "none", label: "No team (everyone sees it)" }, ...teams.map((t) => ({ value: t.id, label: t.name }))], prefill?.teamId ?? teams[0].id));
  blocks.push(selectInput("visibility", "Who can see it", [{ value: "team", label: "My team" }, { value: "workspace", label: "Everyone in the workspace" }], prefill?.visibility ?? "team"));
  return { type: "modal", callback_id: "tz_checkin", private_metadata: metadata, title: pt("Check in"), submit: pt("Save check-in"), close: pt("Cancel"), blocks };
}

export const GOAL_STATUSES = [
  { value: "on_track", label: "On track" },
  { value: "at_risk", label: "At risk" },
  { value: "off_track", label: "Off track" },
  { value: "not_started", label: "Not started" },
  { value: "done", label: "Done" },
] as const;

export function updateModal(goals: (Opt & { status: string })[], metadata: string, goalId: string | null = null) {
  const g = goals.find((x) => x.id === goalId) ?? goals[0];
  return {
    type: "modal",
    callback_id: "tz_update",
    private_metadata: metadata,
    title: pt("Goal update"),
    submit: pt("Post update"),
    close: pt("Cancel"),
    blocks: [
      selectInput("goal", "Goal", goals.map((x) => ({ value: x.id, label: x.name })), g?.id ?? null),
      selectInput("status", "Status", [...GOAL_STATUSES], g?.status && GOAL_STATUSES.some((s) => s.value === g.status) ? g.status : "on_track"),
      textInput("progress", "Progress (0 to 100, optional)", { max: 5, placeholder: "60" }),
      textInput("confidence", "Confidence (1 to 10, optional)", { max: 2, placeholder: "7" }),
      textInput("body", "What moved?", { multiline: true, optional: false, max: 3000, placeholder: "Finished the import; next is the review screen." }),
    ],
  };
}

type StateValues = Record<string, Record<string, { value?: string | null; selected_option?: { value: string } | null }>>;
const read = (v: StateValues, block: string): string => {
  const a = v[block]?.v;
  return (a?.selected_option?.value ?? a?.value ?? "").trim();
};

export function parseCheckinSubmission(v: StateValues): { ok: true; value: { progress: string | null; plan: string | null; blockers: string[]; teamId: string | null; visibility: "team" | "workspace" } } | { ok: false; errors: Record<string, string> } {
  const progress = read(v, "progress") || null;
  const plan = read(v, "plan") || null;
  const blockers = read(v, "blockers")
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 10);
  if (!progress && !plan && !blockers.length) return { ok: false, errors: { progress: "Write at least one of these: what you did, what's next, or a blocker." } };
  const team = read(v, "team");
  return { ok: true, value: { progress, plan, blockers, teamId: team && team !== "none" ? team : null, visibility: read(v, "visibility") === "workspace" ? "workspace" : "team" } };
}

export function parseUpdateSubmission(v: StateValues): { ok: true; value: { goalId: string; status: (typeof GOAL_STATUSES)[number]["value"]; progress: number | null; confidence: number | null; body: string } } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const goalId = read(v, "goal");
  if (!/^[0-9a-f-]{36}$/.test(goalId)) errors.goal = "Pick a goal.";
  const s = read(v, "status");
  const status = GOAL_STATUSES.find((x) => x.value === s)?.value;
  if (!status) errors.status = "Pick a status.";
  const p = read(v, "progress");
  const progress = p ? Number(p.replace("%", "")) : null;
  if (progress !== null && (!Number.isFinite(progress) || progress < 0 || progress > 100)) errors.progress = "Use a number from 0 to 100.";
  const c = read(v, "confidence");
  const confidence = c ? Number(c) : null;
  if (confidence !== null && (!Number.isInteger(confidence) || confidence < 1 || confidence > 10)) errors.confidence = "Use a whole number from 1 to 10.";
  const body = read(v, "body");
  if (body.length < 3) errors.body = "Write a short update.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { goalId, status: status!, progress, confidence, body } };
}

/** Ephemeral answer message: the answer, its status, and up to five cited sources as links. */
export function answerMessage(question: string, answer: { status: string; text: string; refs: string[] }, sources: { ref: string; title: string; href: string }[], origin: string) {
  const cited = sources.filter((s) => answer.refs.includes(s.ref)).slice(0, 5);
  const shown = cited.length ? cited : sources.slice(0, 3);
  const note = answer.status === "unverified" ? "\n_Some of this couldn't be matched to a source; check the sources._" : "";
  const body = answer.text.replace(/\s*\[(S\d{1,2})\]/g, " [$1]").slice(0, 2800);
  const links = shown.map((s) => `• <${origin}${s.href}|${s.title.replace(/[<>|]/g, "").slice(0, 80)}>${answer.refs.includes(s.ref) ? ` [${s.ref}]` : ""}`).join("\n");
  return {
    response_type: "ephemeral",
    replace_original: true,
    text: body,
    blocks: [
      { type: "context", elements: [{ type: "mrkdwn", text: `*You asked:* ${question.replace(/[<>]/g, "").slice(0, 200)}` }] },
      { type: "section", text: { type: "mrkdwn", text: `${body}${note}` } },
      ...(links ? [{ type: "section", text: { type: "mrkdwn", text: `*Sources*\n${links}` } }] : []),
      { type: "context", elements: [{ type: "mrkdwn", text: "Only you can see this. Answers use only records you can see in TrueZehn." }] },
    ],
  };
}

export const isSlackResponseUrl = (u: unknown): u is string => typeof u === "string" && /^https:\/\/hooks\.slack\.com\/(commands|actions)\/[A-Za-z0-9/_-]+$/.test(u);
