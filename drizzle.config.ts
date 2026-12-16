import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// Migrations run as the schema owner, never as the RLS-restricted app role.
export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_ADMIN_URL! },
  strict: true,
  verbose: true,
});
