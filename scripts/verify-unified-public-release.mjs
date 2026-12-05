import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { verifyArtifact } from "./public-trial-artifact.mjs";

const target = process.env.PUBLIC_TRIAL_URL;
assert.ok(target, "Set PUBLIC_TRIAL_URL to the public deployment origin");
const { origin, protocol } = new URL(target);
assert.equal(protocol, "https:");
const dir = resolve("test-artifacts/public-trial");
const output = join(dir, "deployment", ".vercel", "output");
const evidence = resolve("test-artifacts/unified-release");
const build = verifyArtifact(output);
const inventory = JSON.parse(await readFile(join(dir, "inventory.json"), "utf8"));
const entryPaths = { "index.html": "/", "trial.html": "/trial", "404.html": "/verify-sandbox-not-found" };
const validation = await Promise.all(inventory.files.filter(file => file.path.startsWith("static/")).map(async file => {
  const name = file.path.slice("static/".length);
  const path = entryPaths[name] ?? "/" + name.split("/").map(encodeURIComponent).join("/");
  const reply = await fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
  assert.equal(reply.status, name === "404.html" ? 404 : 200, path);
  assert.match(reply.headers.get("content-security-policy") ?? "", /connect-src 'none'/, path);
  const received = Buffer.from(await reply.arrayBuffer());
  assert.equal(received.length, file.bytes, "Unexpected length at " + path);
  assert.equal(createHash("sha256").update(received).digest("hex"), file.sha256, "Different build file at " + path);
  return { path, status: reply.status, bytes: received.length, sha256: file.sha256 };
}));
const excluded = ["/api/health", "/api/auth/login", "/dashboard", "/auth/login", "/company/test", "/office/test", "/demo", "/.env", "/.vercel/output/config.json"];
const isolated = Object.fromEntries(await Promise.all(excluded.map(async path => {
  const reply = await fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
  assert.equal(reply.status, 404, path);
  return [path, reply.status];
})));
const record = { origin, ...build, outputFiles: inventory.files.length, outputBytes: inventory.files.reduce((sum, file) => sum + file.bytes, 0),
  validatedPublicFiles: validation.length, validation, isolated };
await mkdir(evidence, { recursive: true });
await writeFile(join(evidence, "live-artifact.json"), JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify({ origin, ...build, outputFiles: record.outputFiles, outputBytes: record.outputBytes,
  validatedPublicFiles: record.validatedPublicFiles, isolated }, null, 2));
