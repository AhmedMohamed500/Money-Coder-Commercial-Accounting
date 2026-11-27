import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";

const port = Number(process.env.DEMO_ISOLATION_PORT ?? 3112);
const origin = `http://127.0.0.1:${port}`;
const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, [nextBin, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  cwd: process.cwd(),
  env: { ...process.env, DEMO_ONLY_DEPLOYMENT: "1", NEXT_TELEMETRY_DISABLED: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});

let output = "";
child.stdout.on("data", chunk => { output += chunk; });
child.stderr.on("data", chunk => { output += chunk; });

async function waitUntilReady() {
  const deadline = Date.now() + 30_000;
  let lastProbe = "no response";
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Demo server exited early (${child.exitCode}).\n${output}`);
    try {
      const response = await fetch(`${origin}/demo`);
      if (response.status === 200) return;
      lastProbe = `HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`;
    } catch (error) {
      lastProbe = error instanceof Error ? error.message : String(error);
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for demo server (${lastProbe}).\n${output}`);
}

try {
  await waitUntilReady();
  const root = await fetch(`${origin}/`, { redirect: "manual" });
  assert.ok([307, 308].includes(root.status), `root returned ${root.status}`);
  assert.equal(new URL(root.headers.get("location"), origin).pathname, "/demo");
  assert.equal((await fetch(`${origin}/demo`)).status, 200);

  const blocked = [
    "/dashboard", "/company/example", "/office/example", "/auth/login",
    "/api/health", "/api/auth/login", "/api/organizations/example",
    "/api/v1/organizations/example/financial-imports", "/favicon.ico",
  ];
  for (const route of blocked) {
    const response = await fetch(`${origin}${route}`, { redirect: "manual" });
    assert.equal(response.status, 404, `${route} returned ${response.status}`);
    assert.equal(response.headers.get("cache-control"), "no-store", `${route} was cacheable`);
  }
  const post = await fetch(`${origin}/api/auth/login`, { method: "POST", body: "{}", headers: { "content-type": "application/json" } });
  assert.equal(post.status, 404);
  console.log(`Demo route isolation passed: /demo is available; ${blocked.length + 1} production-route probes returned 404.`);
} finally {
  child.kill("SIGTERM");
  await new Promise(resolve => child.once("exit", resolve));
}
