// Builds the GitHub Pages site: the editor at the root and the merge tool below it.
import { spawnSync } from "node:child_process";
import { cp } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const base = process.env.PAGES_BASE ?? "/";
if (!base.startsWith("/") || !base.endsWith("/")) {
  throw new Error(`PAGES_BASE must start and end with "/", not "${base}".`);
}

function run(args, directory, env = {}) {
  const result = spawnSync("bun", args, {
    cwd: resolve(root, directory),
    env: { ...process.env, PAGES_BASE: base, ...env },
    stdio: "inherit",
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run(["run", "typecheck"], "frontend");
run(["x", "vite", "build", "--mode", "pages"], "frontend");
run(["run", "build"], "site", { SITE_BASE_PATH: `${base}merge` });
await cp(resolve(root, "site", "out"), resolve(root, "pages-dist", "merge"), { recursive: true });
