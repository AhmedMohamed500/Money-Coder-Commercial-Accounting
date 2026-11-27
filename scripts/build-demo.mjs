import { spawn } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { forbidden } from "./verify-demo-only-env.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const demoBuildDir = path.join(root, ".next-demo");
const nextEnvPath = path.join(root, "next-env.d.ts");
const blockedValue = "__MONEY_CODER_DEMO_BUILD_BLOCKED__";
const env = { ...process.env, DEMO_ONLY_DEPLOYMENT: "1", NEXT_TELEMETRY_DISABLED: "1" };

// Next.js loads local .env files after the preflight check. Non-empty sentinels
// prevent dotenv from substituting local or inherited production values. The
// artifact verifier rejects the sentinel if an excluded module ever consumes it.
for (const name of forbidden) env[name] = blockedValue;

// This is a generated, demo-only output directory. A clean build prevents
// stale production or failed incremental chunks from contaminating evidence.
await rm(demoBuildDir, { recursive: true, force: true });

const nextEnvBeforeBuild = await readFile(nextEnvPath, "utf8");
let exitCode;
try {
  exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [nextBin, "build", "--webpack"], {
      cwd: root,
      env,
      stdio: "inherit",
    });
    child.once("error", reject);
    child.once("exit", code => resolve(code ?? 1));
  });
} finally {
  await writeFile(nextEnvPath, nextEnvBeforeBuild);
}

if (exitCode !== 0) process.exit(exitCode);

const verify = spawn(process.execPath, [path.join(root, "scripts", "verify-demo-artifact.mjs")], {
  cwd: root,
  env,
  stdio: "inherit",
});
verify.once("error", error => { throw error; });
verify.once("exit", code => process.exit(code ?? 1));
