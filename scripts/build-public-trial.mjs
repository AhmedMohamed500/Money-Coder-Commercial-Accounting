import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyArtifact } from "./public-trial-artifact.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const stage = mkdtempSync(join(root, ".public-trial-build-"));
const reports = join(root, "test-artifacts", "public-trial");
const deployment = join(reports, "deployment");
const staging = join(stage, "deployment");
const output = join(staging, ".vercel", "output");
const allowEnv = /^(allusersprofile|appdata|comspec|homedrive|homepath|localappdata|number_of_processors|os|path|pathext|processor_.*|program.*|public|systemdrive|systemroot|temp|tmp|userprofile|windir|home|lang)$/i;
const buildEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowEnv.test(key)));

function inputs(source, destination = source) {
  const target = join(stage, destination);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(join(root, source), target, { recursive: true });
}

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}

try {
  inputs("public-trial/app", "app");
  inputs("public-trial/next.config.ts", "next.config.ts");
  inputs("public-trial/tsconfig.json", "tsconfig.json");
  inputs("src/components/public-trial");
  inputs("src/application/public-trial");
  inputs("src/application/accounting/rules.ts");
  inputs("src/application/demo/report-center.ts");
  inputs("src/application/demo/reporting.ts");
  for (const domain of ["accounting", "agents", "demo", "financial-control", "financial-twin", "forecasting", "integrations"]) {
    inputs("src/domain/" + domain + "/types.ts");
  }
  inputs("public-trial/assets", "public");
  for (const asset of ["orange-enterprise-office-clear", ...["retail", "services", "manufacturing", "contracting", "restaurants", "offices"].map(sector => "orange-sector-" + sector)]) {
    inputs("public/landing/" + asset + ".webp", "public/landing/" + asset + ".webp");
  }

  const runtimePackage = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  writeFileSync(join(stage, "package.json"), JSON.stringify({ private: true,
    dependencies: Object.fromEntries(["next", "react", "react-dom", "lucide-react", "fflate"].map(name => [name, runtimePackage.dependencies[name]])),
  }));
  const result = spawnSync(process.execPath, [join(root, "node_modules", "next", "dist", "bin", "next"), "build", "--webpack"], {
    cwd: stage, env: { ...buildEnv, NEXT_TELEMETRY_DISABLED: "1", NO_COLOR: "1" }, stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Static trial build failed with status " + result.status);

  mkdirSync(output, { recursive: true });
  // Navigation uses ordinary links. Keep Next's unused RSC payloads and internal 404 aliases out.
  cpSync(join(stage, "out"), join(output, "static"), {
    recursive: true,
    filter: source => !source.endsWith(".txt") && !relative(join(stage, "out"), source).startsWith("_not-found"),
  });
  cpSync(join(root, "public-trial", "output-config.json"), join(output, "config.json"));
  const artifact = verifyArtifact(output);
  const inventory = {
    ...artifact,
    files: files(output).map(file => {
      const bytes = readFileSync(file);
      return { path: relative(output, file).split(sep).join("/"), bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
    }).sort((a, b) => a.path.localeCompare(b.path)),
  };

  mkdirSync(reports, { recursive: true });
  const previous = join(stage, "previous-deployment");
  try { renameSync(deployment, previous); } catch (error) { if (error.code !== "ENOENT") throw error; }
  try {
    renameSync(staging, deployment);
  } catch (error) {
    try { renameSync(previous, deployment); } catch (restore) { if (restore.code !== "ENOENT") throw restore; }
    throw error;
  }
  writeFileSync(join(reports, "inventory.json"), JSON.stringify(inventory, null, 2) + "\n");
  console.log("Static deployment artifact: " + deployment);
  console.log(inventory.files.length + " files, zero server functions. Routes: " + artifact.entryRoutes.join(", "));
} finally {
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
}
