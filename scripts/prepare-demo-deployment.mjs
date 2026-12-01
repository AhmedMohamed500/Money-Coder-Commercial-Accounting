import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { previewImages } from "./demo-preview-assets.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, ".demo-deploy");

const files = [
  "package-lock.json",
  "next-env.d.ts",
  "postcss.config.mjs",
  "tailwind.config.ts",
  "tsconfig.json",
  "tsconfig.demo.json",
  "src/app/globals.css",
  "src/app/layout.tsx",
  "src/app/demo/demo.css",
  "src/app/demo/isolation.demo.css",
  "src/app/demo/layout.demo.tsx",
  "src/app/demo/page.demo.tsx",
  "src/app/demo/page.tsx",
  "src/components/landing/final/showcase-tabs.tsx",
  "src/components/landing/light-v3/financial-visuals.tsx",
  "src/components/landing/light-v3/landing.css",
  "src/components/landing/light-v3/landing.tsx",
  "src/components/landing/light-v3/navigation.tsx",
  "src/components/landing/light-v3/reports.tsx",
  "src/components/landing/premium-v2/report-data.ts",
  "src/components/product/demo-shell.tsx",
  "src/components/product/demo-entrypoints.ts",
  "src/components/product/client-demo-journey.tsx",
  "src/components/product/client-demo-journey.css",
  "src/components/product/demo-tab-keyboard.ts",
  "src/components/product/financial-reports.tsx",
  "src/components/product/financial-reports.css",
  "src/components/product/financial-intelligence.tsx",
];
// Next type-checks the entire prepared source, including files outside its
// route graph. Keep this list limited to the demo entrypoints and their layers.
const directories = [
  "src/application",
  "src/data/adapters/demo",
  "src/data/adapters/mock-ai",
  "src/data/ports",
  "src/demo",
  "src/domain",
  "src/i18n",
  "src/integrations/demo",
];
const demoScripts = ["build-demo-preview.mjs", "package-demo-preview.mjs", "verify-demo-only-env.mjs"];

await rm(target, { recursive: true, force: true });
await mkdir(path.join(target, "scripts"), { recursive: true });

for (const file of files) {
  const destination = path.join(target, file);
  await mkdir(path.dirname(destination), { recursive: true });
  await cp(path.join(root, file), destination);
}
for (const directory of directories) await cp(path.join(root, directory), path.join(target, directory), { recursive: true });
for (const script of demoScripts) await cp(path.join(root, "scripts", script), path.join(target, "scripts", script));
await cp(path.join(root, "src/components/landing/premium-v2/preview-layout.tsx"), path.join(target, "src/app/layout.demo.tsx"));
await cp(path.join(root, "src/components/landing/premium-v2/preview-page.tsx"), path.join(target, "src/app/page.demo.tsx"));
await mkdir(path.join(target, "public", "landing"), { recursive: true });
for (const image of previewImages) await cp(path.join(root, "public", image.slice(1)), path.join(target, "public", image.slice(1)));
await cp(path.join(root, "next.demo-export.config.ts"), path.join(target, "next.config.ts"));

const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
manifest.scripts = { "build:demo": "node scripts/build-demo-preview.mjs", "package:demo:preview": "node scripts/package-demo-preview.mjs" };
await writeFile(path.join(target, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
const demoTypeScriptPath = path.join(target, "tsconfig.demo.json");
const demoTypeScript = JSON.parse(await readFile(demoTypeScriptPath, "utf8"));
demoTypeScript.compilerOptions.tsBuildInfoFile = ".next/cache/demo.tsbuildinfo";
demoTypeScript.include = ["next-env.d.ts", "src/**/*.ts", "src/**/*.tsx", ".next/types/**/*.ts"];
demoTypeScript.exclude = ["node_modules"];
await writeFile(demoTypeScriptPath, JSON.stringify(demoTypeScript, null, 2) + "\n");

const demoConfig = await readFile(path.join(root, "vercel.demo.json"), "utf8");
await writeFile(path.join(target, "vercel.json"), demoConfig);
await writeFile(path.join(target, ".vercelignore"), ".env\n.env.*\n.vercel\n.next\nout\nnode_modules\nartifacts\n*.tsbuildinfo\n");

console.log(`Prepared clean demo deployment source: ${target}`);
