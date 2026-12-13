import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const url = process.env.PROD_DATABASE_URL?.trim();
if (!url) {
  console.error("PROD_DATABASE_URL is required for production migrations.");
  process.exit(1);
}

const prisma = createRequire(import.meta.url).resolve("prisma");
execFileSync(process.execPath, [prisma, "migrate", "deploy"], {
  env: { ...process.env, DATABASE_URL: url },
  stdio: "inherit",
});
