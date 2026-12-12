import { z } from "zod";

export const KIND_LABELS = {
  shipped: "Shipped",
  progress: "Progress",
  decision: "Decision",
  blocker: "Blocker",
  plan: "Plan",
  action: "Action item",
} as const;

export const KIND_HINTS = {
  shipped: "Something finished and out the door.",
  progress: "A step forward on ongoing work.",
  decision: "Something was decided, and why.",
  blocker: "You're stuck. Name who you're waiting on.",
  plan: "What you'll work on next.",
  action: "A follow-up someone owns.",
} as const;

const blankToNull = (max: number, msg: string) =>
  z
    .string()
    .trim()
    .max(max, msg)
    .transform((v) => v || null);

const optionalUuid = z
  .string()
  .trim()
  .transform((v) => v || null)
  .pipe(z.uuid("Choose an option.").nullable());

export const captureSchema = z
  .object({
    kind: z.enum(["shipped", "progress", "decision", "blocker", "plan", "action"], "Choose what kind of update this is."),
    title: z.string().trim().min(3, "Say what happened in a few words.").max(160, "Use at most 160 characters."),
    body: blankToNull(4000, "Use at most 4000 characters."),
    url: z
      .string()
      .trim()
      .transform((v) => v || null)
      .pipe(z.url({ protocol: /^https?$/, message: "Use a full http(s) link, or leave it empty." }).max(2000).nullable()),
    teamId: optionalUuid,
    projectId: optionalUuid,
    newProjectName: blankToNull(60, "Project name: use at most 60 characters."),
    visibility: z.enum(["private", "team", "workspace"], "Choose who can see this."),
    assigneeMemberId: optionalUuid,
    dueOn: z
      .string()
      .trim()
      .transform((v) => v || null)
      .pipe(z.iso.date("Use a valid date.").nullable()),
    followsUpId: optionalUuid,
    idempotencyKey: z.uuid(),
  })
  .refine((v) => v.kind !== "blocker" || v.assigneeMemberId || v.body, {
    path: ["assigneeMemberId"],
    message: "Say who you're waiting on, or describe the blocker.",
  });
