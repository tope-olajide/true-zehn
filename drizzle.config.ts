import { defineConfig } from "drizzle-kit";

// Column names are written explicitly in snake_case in the schema (Drizzle 1.0 has no casing option).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema/index.ts",
  // REQUIRED: Netlify only applies migrations from this directory.
  out: "netlify/database/migrations",
});
