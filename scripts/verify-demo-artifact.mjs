import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const buildDir = path.join(root, ".next-demo");
const serverDir = path.join(buildDir, "server");
const reportDir = path.join(root, "artifacts", "guardian-v12-release-readiness");
const textExtensions = new Set([".js", ".json", ".html", ".txt", ".map", ".rsc", ".body"]);

async function json(relativePath) {
  return JSON.parse(await readFile(path.join(buildDir, relativePath), "utf8"));
}

async function files(directory) {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...await files(absolute));
    else output.push(absolute);
  }
  return output;
}

const appPaths = await json("server/app-paths-manifest.json");
const routes = await json("routes-manifest.json");
const pages = await json("server/pages-manifest.json");
const appRouteKeys = Object.keys(appPaths).sort();
const allowedAppRoutes = new Set(["/_global-error/page", "/_not-found/page", "/demo/page"]);
const unexpectedRoutes = appRouteKeys.filter(route => !allowedAppRoutes.has(route));
const pageRoutes = Object.keys(pages).sort();
const forbiddenRoute = /^\/(?:api|auth|company|dashboard|office)(?:\/|$)/;
const manifestText = JSON.stringify({ appPaths, routes, pages });

const allBuildFiles = await files(buildDir);
const textFiles = allBuildFiles.filter(file => textExtensions.has(path.extname(file).toLowerCase()));
const forbiddenMarkers = [
  "__MONEY_CODER_DEMO_BUILD_BLOCKED__",
  "@prisma/client",
  "PrismaClient",
  "node_modules\\@aws-sdk",
  "node_modules/@aws-sdk",
  "node_modules\\nodemailer",
  "node_modules/nodemailer",
  "scripts/contracts/mock-guardian-server",
];
const markerHits = [];
const secretValueHits = [];
const sensitiveName = /(?:SECRET|TOKEN|PASSWORD|PASS|KEY|DATABASE_URL|DIRECT_URL|SMTP|AWS|S3|NEON|N8N|STRIPE|PRIVATE_STORAGE_ACCESS)/i;
const loadedEnvNames = new Set([".env.production.local", ".env.local", ".env.production", ".env"]);
const envEntries = (await readdir(root, { withFileTypes: true }))
  .filter(entry => entry.isFile() && loadedEnvNames.has(entry.name));
const sensitiveValues = [];
for (const entry of envEntries) {
  const content = await readFile(path.join(root, entry.name), "utf8");
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || !sensitiveName.test(match[1])) continue;
    const value = match[2].replace(/^["']|["']$/g, "");
    if (value.length >= 8) sensitiveValues.push({ name: match[1], value });
  }
}
for (const file of textFiles) {
  const content = await readFile(file, "utf8");
  for (const marker of forbiddenMarkers) {
    if (content.includes(marker)) markerHits.push({ file: path.relative(root, file), marker });
  }
  for (const secret of sensitiveValues) {
    if (content.includes(secret.value)) secretValueHits.push({ file: path.relative(root, file), name: secret.name });
  }
}

const serverFiles = (await files(serverDir)).map(file => path.relative(serverDir, file).replaceAll("\\", "/")).sort();
const failures = [];
if (unexpectedRoutes.length) failures.push(`unexpected App routes: ${unexpectedRoutes.join(", ")}`);
if (pageRoutes.some(route => forbiddenRoute.test(route))) failures.push(`unexpected Pages routes: ${pageRoutes.join(", ")}`);
if (/\/(?:api|auth|company|dashboard|office)(?:\/|\\)/.test(manifestText)) failures.push("production route found in route manifests");
if (markerHits.length) failures.push(`forbidden server/dependency marker(s): ${markerHits.map(hit => `${hit.marker} in ${hit.file}`).join(", ")}`);
if (secretValueHits.length) failures.push(`local credential value(s) found in artifact: ${secretValueHits.map(hit => `${hit.name} in ${hit.file}`).join(", ")}`);

const report = {
  generatedAt: new Date().toISOString(),
  appRoutes: appRouteKeys,
  pagesRoutes: pageRoutes,
  redirects: routes.redirects.map(route => route.source),
  serverFileCount: serverFiles.length,
  serverFiles,
  scannedTextFileCount: textFiles.length,
  forbiddenMarkerHits: markerHits,
  localCredentialValueHits: secretValueHits,
  failures,
};

await import("node:fs/promises").then(({ mkdir, writeFile }) =>
  mkdir(reportDir, { recursive: true }).then(() => writeFile(path.join(reportDir, "demo-artifact-report.json"), `${JSON.stringify(report, null, 2)}\n`))
);

if (failures.length) throw new Error(`Demo artifact verification failed: ${failures.join("; ")}`);
console.log(`Demo artifact verified: ${appRouteKeys.join(", ")}; no production routes or forbidden runtime markers.`);
