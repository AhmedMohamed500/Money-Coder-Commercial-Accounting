import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { previewImages } from "./demo-preview-assets.mjs";

const input = process.argv[2];
if (!input) throw new Error("Pass the isolated .vercel/output directory");
const root = path.resolve(input);
const staticRoot = path.join(root, "static");
const configBytes = await readFile(path.join(root, "config.json"));
const config = JSON.parse(configBytes.toString("utf8"));
const reviewedConfig = JSON.parse(await readFile(new URL("../vercel.demo.json", import.meta.url), "utf8"));
assert.deepEqual(config, { version: 3, routes: reviewedConfig.routes }, "Preview routing differs from the reviewed configuration");
const entries = await readdir(root, { withFileTypes: true });
assert.ok(entries.every(entry => !entry.isSymbolicLink()));
assert.ok(entries.every(entry => ["config.json", "static", "functions"].includes(entry.name)), "Unexpected files at the artifact root");
const functions = entries.find(entry => entry.name === "functions");
if (functions) assert.deepEqual(await readdir(path.join(root, "functions")), [], "Static preview must contain no runtime functions");

const staticFiles = new Map();
const allowed = /^\/(?:(?:index|demo|404|_not-found)(?:\.[a-zA-Z0-9_-]+)*|(?:_next\/static\/|demo\/|_not-found\/|__next[._])[a-zA-Z0-9_./%-]+)\.(?:css|html|js|json|rsc|txt|woff2?)$/;
const forbidden = /(?:__MONEY_CODER_DEMO_BUILD_BLOCKED__|PrismaClient|(?:node_modules|src)[/\\](?:nodemailer|@aws-sdk|@prisma[/\\]client|lib[/\\](?:storage|auth|db))|mock-guardian-server|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|(?:postgres(?:ql)?):\/\/[^\s"'<>/@]+:[^\s"'<>/@]+@|AKIA[0-9A-Z]{16}|sk_(?:live|test)_[A-Za-z0-9]{16,}|\/(?:auth\/(?:login|register|forgot-password|reset-password)|api\/(?:auth|organizations|health|private-storage))(?:[/"'?]|$))/i;

async function inventory(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    assert.ok(!entry.isSymbolicLink(), "Artifact contains a symbolic link");
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await inventory(file);
      continue;
    }
    const url = "/" + path.relative(staticRoot, file).split(path.sep).join("/");
    const isImage = previewImages.includes(url);
    assert.ok(allowed.test(url) || isImage, "Unexpected path " + url);
    const bytes = await readFile(file);
    if (isImage) {
      const source = await readFile(new URL("../public" + url, import.meta.url));
      assert.deepEqual(bytes, source, "Unexpected image contents in " + url);
    } else if (!/\.woff2?$/.test(url)) {
      assert.ok(!forbidden.test(bytes.toString("utf8")), "Forbidden contents in " + url);
    }
    staticFiles.set(url, bytes);
  }
}

await inventory(staticRoot);
for (const required of ["/index.html", "/demo.html", "/404.html", "/index.txt", "/demo.txt", ...previewImages]) {
  assert.ok(staticFiles.has(required), "Missing " + required);
}
const hash = createHash("sha256");
const files = [...staticFiles.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, content]) => {
  const digest = createHash("sha256").update(content).digest();
  hash.update(name + "\0").update(digest);
  return { path: name, bytes: content.length, sha256: digest.toString("hex") };
});

// Exercise the actual routing config and built assets on loopback. This test
// host implements the static subset used by the preview, with no Next runtime.
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8", ".json": "application/json", ".woff2": "font/woff2", ".woff": "font/woff", ".webp": "image/webp", ".png": "image/png" };
function serve(request, response) {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  const method = request.method;
  const headers = {};
  for (const route of config.routes) {
    if (route.handle === "filesystem") {
      if ((method === "GET" || method === "HEAD") && staticFiles.has(pathname)) {
        return send(response, pathname, method, 200, headers);
      }
      continue;
    }
    if (!route.src || !new RegExp(route.src).test(pathname) || (route.methods && !route.methods.includes(method))) continue;
    Object.assign(headers, route.headers);
    if (route.continue) continue;
    if (route.status === 404 && request.headers["sec-fetch-dest"]) console.log("Browser received 404 for " + pathname);
    if (!route.dest) { response.writeHead(route.status ?? 404, headers); return response.end(); }
    return send(response, route.dest, method, route.status ?? 200, headers);
  }
  response.writeHead(404);
  return response.end();
}

function send(response, name, method, status, headers) {
  const file = staticFiles.get(name);
  response.writeHead(file ? status : 404, { ...headers, "content-type": types[path.extname(name)] ?? "application/octet-stream" });
  return response.end(file && method !== "HEAD" ? file : undefined);
}

const server = createServer(serve);
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const url = "http://127.0.0.1:" + server.address().port;
try {
  for (const [route, expected] of [["/", "mc3-hero"], ["/demo", "demo-app"], ["/demo/", "demo-app"]]) {
    const response = await fetch(url + route, { redirect: "manual" });
    assert.equal(response.status, 200, route);
    assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/);
    assert.match(response.headers.get("x-content-type-options") ?? "", /^nosniff$/);
    assert.ok((await response.text()).includes(expected), route + " content");
  }
  for (const route of ["/", "/demo", ...previewImages]) {
    assert.equal((await fetch(url + route, { method: "HEAD" })).status, 200, route);
  }
  const blocked = ["/api", "/api/health", "/api/auth/login", "/api/auth/register", "/api/private-storage/uploads",
    "/api/organizations/example/documents/uploads", "/api/v1/organizations/example/financial-imports", "/dashboard",
    "/auth/login", "/auth/register", "/auth/forgot-password", "/office/example", "/company/example", "/scripts/start-guardian-contract-mock.ts",
    "/.env", "/.vercel/project.json", "/node_modules/@prisma/client/package.json", "/_next/image"];
  for (const name of blocked) {
    for (const method of ["GET", "POST"]) {
      const response = await fetch(url + name, { method, redirect: "manual" });
      assert.equal(response.status, 404, method + " " + name);
      assert.equal(response.headers.get("cache-control"), "no-store");
      await response.arrayBuffer();
    }
  }
  for (const route of ["/", "/demo", ...previewImages]) {
    const response = await fetch(url + route, { method: "POST" });
    assert.equal(response.status, 404, "POST " + route);
    await response.arrayBuffer();
  }
  const report = { buildOutputVersion: config.version, functions: 0, staticFiles: staticFiles.size,
    sha256: hash.digest("hex"), routingSha256: createHash("sha256").update(configBytes).digest("hex"),
    blockedRequests: blocked.length * 2 + previewImages.length + 2 };
  console.log(JSON.stringify(report));
  if (process.env.PREVIEW_INVENTORY_JSON) {
    await mkdir(path.dirname(process.env.PREVIEW_INVENTORY_JSON), { recursive: true });
    await writeFile(process.env.PREVIEW_INVENTORY_JSON, JSON.stringify({ ...report, routes: config.routes, files }, null, 2) + "\n");
  }
  const scripts = [
    ["test-demo-e2e.mjs", { DEMO_E2E_BASE_URL: url }],
    ["test-client-demo-journey.mjs", { CLIENT_DEMO_BASE_URL: url, CLIENT_DEMO_STATIC_PREVIEW: "1" }],
    ["test-financial-reports.mjs", { DEMO_E2E_BASE_URL: url }],
  ];
  const results = await Promise.all(scripts.map(async ([name, env]) => {
    const script = fileURLToPath(new URL("./" + name, import.meta.url));
    const child = spawn(process.execPath, [script], { stdio: "inherit", env: { ...process.env, ...env } });
    const code = await new Promise((resolve, reject) => { child.once("error", reject); child.once("exit", resolve); });
    return { name, code };
  }));
  for (const { name, code } of results) assert.equal(code, 0, name + " failed against the static artifact");
} finally {
  await new Promise(resolve => server.close(resolve));
}
