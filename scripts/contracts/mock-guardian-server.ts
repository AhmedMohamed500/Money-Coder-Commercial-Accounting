import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { ApiErrorV1 } from "../../src/contracts/v1";
import { createGuardianContract, ContractViolation, type GuardianContract } from "./openapi-validation";
import { createMockGuardianState, MockFailure, mockActors, type MockReply } from "./mock-guardian-state";

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

async function readJson(req: IncomingMessage) {
  const buffers: Buffer[] = [];
  let size = 0;
  for await (const data of req) {
    const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
    size += chunk.length;
    if (size <= 64 * 1024) buffers.push(chunk);
  }
  if (!size) return undefined;
  if (size > 64 * 1024) throw new ContractViolation("body", ["Mock JSON body exceeds 64 KiB"]);
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
    throw new ContractViolation("body", ["Expected application/json"]);
  }
  try {
    return JSON.parse(Buffer.concat(buffers).toString("utf8")) as unknown;
  } catch {
    throw new ContractViolation("body", ["Malformed JSON"]);
  }
}

function actorName(cookie: string | undefined) {
  return cookie?.split(";").map(entry => entry.trim()).find(entry => entry.startsWith("mc_session="))?.slice(11);
}

function write(res: ServerResponse, response: MockReply, requestId: string) {
  res.writeHead(response.status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Request-Id": requestId,
    "X-Money-Coder-Contract-Mock": "synthetic",
  });
  res.end(JSON.stringify(response.payload));
}

export async function startMockGuardianServer({ port = 0, contract = createGuardianContract(), clock }: {
  port?: number; contract?: GuardianContract; clock?: () => number;
} = {}) {
  const state = createMockGuardianState(clock);
  const saved = new Map<string, { identity: string; reply: MockReply }>();
  const server = createServer((req, res) => void dispatch(req, res));

  async function dispatch(req: IncomingMessage, res: ServerResponse) {
    const requestId = randomUUID();
    let target: ReturnType<GuardianContract["match"]>;
    try {
      const method = req.method ?? "GET";
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      target = contract.match(method, url.pathname);
      if (!target) throw new MockFailure(404, "NOT_FOUND", "Unknown mock endpoint.");
      const name = actorName(req.headers.cookie);
      if (!name || !Object.hasOwn(mockActors, name)) throw new MockFailure(401, "UNAUTHENTICATED", "Use a documented synthetic session cookie.");
      const actor = mockActors[name as keyof typeof mockActors];
      if (method !== "GET" && !actor.canWrite) throw new MockFailure(403, "FORBIDDEN", "This synthetic actor cannot run Guardian commands.");
      const body = await readJson(req);
      const headers = Object.fromEntries(Object.entries(req.headersDistinct).map(([key, values]) => [key, values?.length === 1 ? values[0] : undefined]));
      const query = contract.validateRequest(target, url.searchParams, headers, body);
      const key = headers["idempotency-key"] === undefined || method === "GET"
        ? undefined : JSON.stringify([name, target.route.operationId, target.path, headers["idempotency-key"]]);
      const identity = stableJson({ body, revision: headers["if-match"]?.replaceAll('"', "") });
      const previous = key ? saved.get(key) : undefined;
      if (previous && previous.identity !== identity) throw new MockFailure(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was used with different input.");
      const response = previous?.reply ?? state.handle({
        operation: target.route.operationId, path: target.path, query,
        actor, revision: headers["if-match"], body,
      });
      contract.validateResponse(target, response.status, JSON.parse(JSON.stringify(response.payload)));
      if (key && !previous) saved.set(key, { identity, reply: structuredClone(response) });
      write(res, response, requestId);
    } catch (cause) {
      const failed = cause instanceof MockFailure ? cause : cause instanceof ContractViolation && cause.location !== "response" && !cause.location.startsWith("response ")
        ? new MockFailure(422, "CONTRACT_VALIDATION", "The request does not satisfy the OpenAPI contract.", { issues: cause.issues })
        : new MockFailure(500, "MOCK_CONTRACT_FAILURE", "The local mock could not produce a conforming response.");
      const payload: ApiErrorV1 = { error: { code: failed.code, message: failed.message, requestId, details: failed.details } };
      const wireError = JSON.parse(JSON.stringify(payload));
      if (target) contract.validateResponse(target, failed.status, wireError);
      else contract.validateError(wireError);
      write(res, { status: failed.status, payload: wireError }, requestId);
    }
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a loopback socket.");
  const origin = `http://127.0.0.1:${address.port}`;
  return {
    origin,
    close: () => new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}
