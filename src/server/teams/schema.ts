import { z } from "zod";

const uuidOrNull = z
  .string()
  .trim()
  .transform((v) => v || null)
  .pipe(z.uuid("Choose a team.").nullable());

export const teamSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters.").max(60, "Use at most 60 characters."),
  description: z
    .string()
    .trim()
    .max(280, "Use at most 280 characters.")
    .transform((v) => v || null),
  visibility: z.enum(["open", "private"], "Choose who can see this team."),
  parentTeamId: uuidOrNull,
});
