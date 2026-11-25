import type { HttpTransport, HttpTransportRequest } from "../../src/data/adapters/http/http-product-adapter";
import { ProductApiError } from "../../src/data/adapters/http/http-product-adapter";
import type { ApiErrorV1 } from "../../src/contracts/v1";
import type { GuardianContract } from "./openapi-validation";

/** Test transport for a local mock or a disposable loopback implementation. */
export function createValidatedLoopbackTransport(origin: string, contract: GuardianContract, session?: string) {
  const base = new URL(origin);
  if (base.protocol !== "http:" || base.hostname !== "127.0.0.1" || base.origin !== origin) {
    throw new Error("Guardian contract tests require a loopback HTTP origin.");
  }

  async function exchange(request: HttpTransportRequest & { rawBody?: string }) {
    const url = new URL(request.path, origin);
    if (url.origin !== origin) throw new Error("External contract-test connections are disabled.");
    const operation = contract.match(request.method, url.pathname);
    if (!operation) throw new Error(`Undocumented Guardian operation ${request.method} ${url.pathname}`);
    const body = request.rawBody ?? (request.body === undefined ? undefined : JSON.stringify(request.body));
    const headers = new Headers(request.headers);
    if (session) headers.set("Cookie", `mc_session=${session}`);
    if (body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await fetch(url, { method: request.method, headers, body, signal: request.signal, redirect: "manual" });
    if (!response.headers.get("content-type")?.startsWith("application/json")) throw new Error("Expected a JSON contract response.");
    const data: unknown = await response.json();
    contract.validateResponse(operation, response.status, data);
    return { status: response.status, requestId: response.headers.get("x-request-id"), data };
  }

  const transport: HttpTransport = {
    async request<T>(request: HttpTransportRequest): Promise<T> {
      const response = await exchange(request);
      if (response.status >= 400) throw ProductApiError.fromContract(response.data as ApiErrorV1);
      return response.data as T;
    },
  };
  return { transport, exchange };
}
