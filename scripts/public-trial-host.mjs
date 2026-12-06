import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { verifyArtifact } from "./public-trial-artifact.mjs";

export const defaultOutput = resolve("test-artifacts/public-trial/deployment/.vercel/output");
const contentTypes = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2",
};

export async function serveTrial(output = defaultOutput, port = 0) {
  verifyArtifact(output);
  const staticRoot = resolve(output, "static");
  const { routes } = JSON.parse(await readFile(join(output, "config.json"), "utf8"));
  const server = createServer(async (request, response) => {
    for (const [name, value] of Object.entries(routes[0].headers)) response.setHeader(name, value);
    if (!["GET", "HEAD"].includes(request.method)) {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }

    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname); }
    catch { response.writeHead(400).end(); return; }
    const entry = routes.find(route => route.dest && !route.status && new RegExp(route.src).test(pathname));
    let path = resolve(staticRoot, "." + (entry?.dest ?? pathname));
    let bytes;
    let status = 200;
    if (path.startsWith(staticRoot + sep) && !pathname.includes("\0") && !pathname.includes("\\")) {
      try { bytes = await readFile(path); } catch (error) {
        if (!["ENOENT", "ENOTDIR", "EISDIR"].includes(error.code)) { response.writeHead(500).end(); return; }
      }
    }
    if (!bytes) {
      status = 404;
      path = join(staticRoot, "404.html");
      bytes = await readFile(path);
    }
    response.writeHead(status, { "Content-Type": contentTypes[extname(path)] ?? "application/octet-stream", "Content-Length": bytes.length });
    response.end(request.method === "HEAD" ? undefined : bytes);
  });

  await new Promise((done, fail) => { server.once("error", fail); server.listen(port, "127.0.0.1", done); });
  return { origin: "http://127.0.0.1:" + server.address().port, close: () => new Promise(done => server.close(done)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const preview = await serveTrial(process.argv[2] ? resolve(process.argv[2]) : defaultOutput, Number(process.env.PUBLIC_TRIAL_PORT ?? 4174));
  console.log("Money Coder local trial: " + preview.origin);
}

export async function trialTarget(target, output) {
  if (!target) return serveTrial(output);
  const origin = new URL(target).origin;
  return { origin, close() {} };
}
