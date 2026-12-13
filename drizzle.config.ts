import { defineConfig } from "drizzle-kit";

/** Only used to generate SQL migrations from src/server/db/schema.ts; no database connection needed. */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
});
