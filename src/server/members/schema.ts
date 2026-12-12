import { z } from "zod";
import { HHMM, isValidTimeZone } from "@/lib/time";

export const JOB_ROLES = {
  engineering: "Engineering",
  design: "Design",
  product: "Product",
  management: "Management",
  operations: "Operations",
  other: "Something else",
} as const;

export const LOCALES = {
  "": "Browser default",
  "en-US": "English (US)",
  "en-GB": "English (UK)",
  "en-NG": "English (Nigeria)",
  "fr-FR": "Français",
  "de-DE": "Deutsch",
  "es-ES": "Español",
  "pt-BR": "Português (Brasil)",
} as const;

const blankToNull = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label}: use at most ${max} characters.`)
    .transform((v) => v || null);

export const profileSchema = z
  .object({
    title: blankToNull(80, "Title"),
    bio: blankToNull(500, "Bio"),
    timezone: z
      .string()
      .trim()
      .refine((v) => v === "" || isValidTimeZone(v), "Choose a valid time zone.")
      .transform((v) => v || null),
    locale: z
      .string()
      .refine((v) => v in LOCALES, "Choose a language.")
      .transform((v) => v || null),
    hoursStart: z.string().regex(HHMM, "Use a time like 09:00."),
    hoursEnd: z.string().regex(HHMM, "Use a time like 17:00."),
    days: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Choose at least one working day."),
    managerMemberId: z
      .string()
      .trim()
      .transform((v) => v || null)
      .pipe(z.uuid("Choose a person.").nullable()),
  })
  .refine((v) => v.hoursStart !== v.hoursEnd, { path: ["hoursEnd"], message: "End time must differ from start time." })
  .transform(({ hoursStart, hoursEnd, days, ...rest }) => ({
    ...rest,
    workingHours: { start: hoursStart, end: hoursEnd, days: [...new Set(days)].sort() },
  }));

export function profileValues(formData: FormData) {
  const s = (n: string) => String(formData.get(n) ?? "");
  return {
    title: s("title"),
    bio: s("bio"),
    timezone: s("timezone"),
    locale: s("locale"),
    hoursStart: s("hoursStart") || "09:00",
    hoursEnd: s("hoursEnd") || "17:00",
    days: formData.getAll("days").map(String),
    managerMemberId: s("managerMemberId"),
  };
}
