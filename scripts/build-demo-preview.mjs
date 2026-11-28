import { spawnSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./verify-demo-only-env.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (path.basename(root) !== ".demo-deploy") throw new Error("Build only the prepared .demo-deploy source");
if ((await readdir(root)).some(name => name === ".env" || name.startsWith(".env."))) throw new Error("The demo deployment source must be credential-free");

const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
const result = spawnSync(process.execPath, [next, "build", "--webpack"], {
  cwd: root, stdio: "inherit", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
