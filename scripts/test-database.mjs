import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { start } from "local-postgres/tmp";

const root = process.cwd();
const hasEnvironmentFile = (await readdir(root)).some(name => name === ".env" || (name.startsWith(".env.") && name !== ".env.example"));
assert.ok(!hasEnvironmentFile, "Run database acceptance from a clean checkout without local environment files");
const hostEnvironment = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(?:PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|COMSPEC|USERPROFILE|HOME|TEMP|TMP|TMPDIR)$/i.test(name)));
const postgres = await start({
  host: "127.0.0.1",
  timeout: 0,
  prewarm: false,
  postgresOptions: process.platform === "win32" ? "-c unix_socket_directories=" : undefined,
  postgres: {
    version: "17",
    strategy: "prefer-download",
    cacheDir: process.env.CLIENT_STAGING_PG_CACHE ?? path.join(root, ".cache", "local-postgres"),
  },
});

function run(script, args, extraEnv = {}) {
  const result = spawnSync(process.execPath, [path.join(root, script), ...args], {
    cwd: root,
    env: { ...hostEnvironment, DATABASE_URL: postgres.dsn, ...extraEnv },
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${script} exited with status ${result.status}`);
}

try {
  assert.equal(new URL(postgres.dsn).hostname, "127.0.0.1", "Integration tests require a loopback PostgreSQL fixture");
  run("node_modules/prisma/build/index.js", ["migrate", "deploy"]);
  run("node_modules/vitest/vitest.mjs", ["run", "tests/database.integration.test.ts", "tests/auth.integration.test.ts", "tests/storage.integration.test.ts", "tests/pilot-accounting.integration.test.ts", "tests/commercial-pilot.integration.test.ts", "tests/inventory-pilot.integration.test.ts", "tests/enterprise-v52.integration.test.ts", "tests/enterprise-v52.performance.integration.test.ts", "tests/v6-pilot-finance.integration.test.ts"], { RUN_DB_TESTS: "1", RUN_RATE_LIMIT_DB_TEST: "1", RATE_LIMIT_BACKEND: "", PRIVATE_STORAGE_PROVIDER: "test-memory", STORAGE_TEST_MODE: "1", AUTH_SECRET: "isolated-storage-test-secret-at-least-32-characters" });
} finally {
  await postgres.stop({ force: true });
}
