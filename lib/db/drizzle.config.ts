import { defineConfig } from "drizzle-kit";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// drizzle-kit runs with lib/db as its working directory, so it does not load
// the workspace .env automatically. Keep an already-provided environment
// variable (for CI/deployment) as the source of truth.
if (!process.env.DATABASE_URL) {
  const configDirectory = dirname(fileURLToPath(import.meta.url));
  process.loadEnvFile(resolve(configDirectory, "../../.env"));
}

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL, ensure the database is provisioned");
}

export default defineConfig({
  schema: "./src/schema/index.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL,
    ssl: true,
  },
});
