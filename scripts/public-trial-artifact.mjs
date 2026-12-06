import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import assert from "node:assert/strict";

const pages = /^(?:index|trial|404)\.html$/;
const staticAsset = /^_next\/static\/[\w/$.-]+\.(?:m?js|css|woff2?|png|webp|svg)$/;
const samples = /^(?:landing\/(?:light-v3-architecture|hero-office-v3|orange-enterprise-office(?:-clear)?|orange-sector-(?:retail|services|contracting|restaurants|offices))\.webp|connected\/(?:accounts|dashboard|excel|guardian|inventory|pilot-office|purchase|reports|sales)\.webp|(?:brand-icon|sample-(?:receipt|invoice))\.svg)$/;
const appServerMarkers = /(?:DATABASE_URL|DIRECT_URL|NEON_API_KEY|VERCEL_TOKEN|PrismaClient|\/api\/auth\/|\/api\/guardian\/|postgres(?:ql)?:\/\/|\.vercel\.app\/api\/)/;
const resolvers = [["^/$", "/index.html"], ["^/trial/?$", "/trial.html"]];

export function verifyArtifact(output) {
  const children = directory => readdirSync(directory, { withFileTypes: true });
  assert.deepEqual(children(output).map(entry => entry.name).sort(), ["config.json", "static"], "Unexpected deployment files or server functions");
  const config = JSON.parse(readFileSync(join(output, "config.json"), "utf8"));
  assert.equal(config.version, 3);
  assert.deepEqual(config.routes.filter(route => route.dest && route.status !== 404).map(route => [route.src, route.dest]), resolvers);
  assert.equal(config.routes.some(route => route.middlewarePath || route.middlewareRawSrc), false);
  assert.match(config.routes[0].headers["Content-Security-Policy"], /connect-src 'none'/);
  for (const [, destination] of resolvers) assert.match(readFileSync(join(output, "static", destination.slice(1)), "utf8"), /Money Coder/);

  const root = join(output, "static");
  function verify(directory) {
    for (const entry of children(directory)) {
      const file = join(directory, entry.name);
      const path = relative(root, file).split(sep).join("/");
      assert.ok(!path.split("/").some(part => part.startsWith(".") || part.endsWith(".func")), "Forbidden path: " + path);
      if (entry.isDirectory()) {
        verify(file);
        continue;
      }
      assert.ok(entry.isFile() && (pages.test(path) || staticAsset.test(path) || samples.test(path)), "Unexpected asset: " + path);
      if (/\.(m?js|html|txt|svg|css)$/.test(path)) assert.doesNotMatch(readFileSync(file, "utf8"), appServerMarkers, "Server marker in " + path);
    }
  }
  verify(root);
  return { entryRoutes: ["/", "/trial"], serverFunctions: 0 };
}
