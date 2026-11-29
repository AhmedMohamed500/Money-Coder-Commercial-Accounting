import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
const allowed = /^\/(?:(?:demo|404|_not-found)(?:\.[a-zA-Z0-9_-]+)*|(?:_next\/static\/|demo\/|_not-found\/)[a-zA-Z0-9_./%-]+)\.(?:css|html|js|json|rsc|txt|woff2?)$/;
const forbidden = /(?:__MONEY_CODER_DEMO_BUILD_BLOCKED__|PrismaClient|(?:node_modules|src)[/\\](?:nodemailer|@aws-sdk|@prisma[/\\]client|lib[/\\](?:storage|auth|db))|mock-guardian-server|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|(?:postgres(?:ql)?):\/\/[^\s"'<>/@]+:[^\s"'<>/@]+@)/i;

async function inventory(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    assert.ok(!entry.isSymbolicLink(), "Artifact contains a symbolic link");
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await inventory(file);
      continue;
    }
    const url = "/" + path.relative(staticRoot, file).split(path.sep).join("/");
    assert.ok(allowed.test(url), "Unexpected path " + url);
    const bytes = await readFile(file);
    assert.ok(!forbidden.test(bytes.toString("utf8")), "Forbidden contents in " + url);
    staticFiles.set(url, bytes);
  }
}

await inventory(staticRoot);
assert.ok(staticFiles.has("/demo.html") && staticFiles.has("/404.html"));
const hash = createHash("sha256");
for (const [name, content] of [...staticFiles.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  hash.update(name + "\0").update(createHash("sha256").update(content).digest());
}

// Exercise the actual routing config and built assets on loopback. This test
// host implements the static subset used by the preview, with no Next runtime.
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".json": "application/json" };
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
  const redirect = await fetch(url, { redirect: "manual" });
  assert.equal(redirect.status, 307);
  assert.equal(redirect.headers.get("location"), "/demo");
  const demo = await fetch(url + "/demo");
  assert.equal(demo.status, 200);
  assert.match(demo.headers.get("x-robots-tag") ?? "", /noindex/);
  assert.ok((await demo.text()).includes("Money Coder"));
  const blocked = ["/api", "/api/health", "/api/auth/login", "/api/v1/organizations/example/financial-imports", "/dashboard", "/auth/login", "/office/example", "/company/example", "/scripts/start-guardian-contract-mock.ts", "/.env"];
  for (const name of blocked) {
    for (const method of ["GET", "POST"]) {
      const response = await fetch(url + name, { method, redirect: "manual" });
      assert.equal(response.status, 404, method + " " + name);
      assert.equal(response.headers.get("cache-control"), "no-store");
      await response.arrayBuffer();
    }
  }
  console.log(JSON.stringify({ buildOutputVersion: config.version, functions: 0, staticFiles: staticFiles.size, sha256: hash.digest("hex"), routingSha256: createHash("sha256").update(configBytes).digest("hex"), blockedRequests: blocked.length * 2 }));
  const e2e = fileURLToPath(new URL("./test-demo-e2e.mjs", import.meta.url));
  const child = spawn(process.execPath, [e2e], { stdio: "inherit", env: { ...process.env, DEMO_E2E_BASE_URL: url } });
  const result = await new Promise((resolve, reject) => { child.once("error", reject); child.once("exit", resolve); });
  assert.equal(result, 0, "The standalone static artifact failed its browser acceptance suite");
} finally {
  await new Promise(resolve => server.close(resolve));
}
