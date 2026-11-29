import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./verify-demo-only-env.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (path.basename(root) !== ".demo-deploy") throw new Error("Package only the prepared .demo-deploy source");
const config = JSON.parse(await readFile(path.join(root, "vercel.json"), "utf8"));
if (config.framework !== null || config.outputDirectory !== "out" || !Array.isArray(config.routes)) throw new Error("Unexpected demo static output configuration");
const out = path.join(root, "out");
for (const file of ["index.html", "demo.html", "404.html"]) {
  if (!(await stat(path.join(out, file))).isFile()) throw new Error("Missing prerendered " + file);
}

const appPaths = JSON.parse(await readFile(path.join(root, ".next", "server", "app-paths-manifest.json"), "utf8"));
const allowedPages = new Set(["/page", "/demo/page", "/_not-found/page", "/_global-error/page"]);
if (!appPaths["/page"] || !appPaths["/demo/page"] || Object.keys(appPaths).some(page => !allowedPages.has(page))) {
  throw new Error("Unexpected routes in the isolated preview build");
}
const prerender = JSON.parse(await readFile(path.join(root, ".next", "prerender-manifest.json"), "utf8"));
if (!prerender.routes["/"] || !prerender.routes["/demo"] || Object.keys(prerender.dynamicRoutes).length) {
  throw new Error("The landing and demo must be prerendered without dynamic routes");
}

const output = path.join(root, ".vercel", "output");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(out, path.join(output, "static"), { recursive: true });
await writeFile(path.join(output, "config.json"), JSON.stringify({ version: 3, routes: config.routes }, null, 2) + "\n");
console.log("Prepared Vercel Build Output API v3 for / and /demo with zero server functions");
