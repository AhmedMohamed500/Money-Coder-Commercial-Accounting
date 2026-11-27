import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, ".demo-deploy");

const files = [
  "package.json",
  "package-lock.json",
  "next.config.ts",
  "next-env.d.ts",
  "postcss.config.mjs",
  "tailwind.config.ts",
  "tsconfig.json",
];
const directories = ["public", "src"];
const demoScripts = ["build-demo.mjs", "verify-demo-artifact.mjs", "verify-demo-only-env.mjs"];

await rm(target, { recursive: true, force: true });
await mkdir(path.join(target, "scripts"), { recursive: true });

for (const file of files) await cp(path.join(root, file), path.join(target, file));
for (const directory of directories) await cp(path.join(root, directory), path.join(target, directory), { recursive: true });
for (const script of demoScripts) await cp(path.join(root, "scripts", script), path.join(target, "scripts", script));

const demoConfig = await readFile(path.join(root, "vercel.demo.json"), "utf8");
await writeFile(path.join(target, "vercel.json"), demoConfig);
await writeFile(path.join(target, ".vercelignore"), ".env\n.env.*\n.vercel\n.next-demo\nnode_modules\nartifacts\n*.tsbuildinfo\n");

console.log(`Prepared clean demo deployment source: ${target}`);
