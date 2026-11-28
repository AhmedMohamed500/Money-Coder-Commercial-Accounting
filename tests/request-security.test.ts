import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accountEmailOrigin, accountRedirect, isSameOriginMutation } from "@/lib/request-security";
import { clientIp, enforceRateLimit, memoryRateLimitStore } from "@/lib/rate-limit";
import { proxy } from "@/proxy";
import { GET as liveness } from "@/app/api/health/route";
import { GET as readiness } from "@/app/api/health/readiness/route";
import { passwordSchema } from "@/lib/schemas";
import { loginDestination } from "@/lib/login-destination";

const origin = "https://accounting.test";
const request = (headers: HeadersInit = {}, method = "POST") => new NextRequest(`${origin}/api/auth/login`, { method, headers });

describe("production request boundaries", () => {
  beforeEach(() => vi.stubEnv("DEMO_ONLY_DEPLOYMENT", "0"));
  afterEach(() => vi.unstubAllEnvs());

  it("only resumes known application pages and well-formed invitations after login", () => {
    const invitation = `/api/invitations/accept?token=${"a".repeat(43)}`;
    const office = "/office/0a1010ab-2210-001a-9a2e-1200b10476de";
    expect(loginDestination(invitation)).toBe(invitation);
    expect(loginDestination(office)).toBe(office);
    for (const value of [undefined, [invitation, office], "//other.test", "/\\other.test", "https://other.test/", "/api/auth/logout", `${invitation}&a=1`]) {
      expect(loginDestination(value)).toBe("/dashboard");
    }
  });

  it("redirects account flows without replacing the browser host or caching token URLs", () => {
    const response = accountRedirect("/dashboard?invite=accepted");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("/dashboard?invite=accepted");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(() => accountRedirect("//other.test")).toThrow();
  });

  it("rejects cross-origin, opaque and cross-site unsafe requests", async () => {
    const cases: HeadersInit[] = [{ origin: "https://other.test" }, { origin: "null" }, { "sec-fetch-site": "same-site" }, { "sec-fetch-site": "cross-site" }];
    for (const headers of cases) {
      const response = proxy(request(headers));
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect((await response.json()).requestId).toBe(response.headers.get("x-request-id"));
    }
  });

  it("keeps public liveness generic and rejects readiness without its operator credential", async () => {
    vi.stubEnv("READINESS_TOKEN", "a-local-fixture-value-at-least-32-characters");
    expect(await liveness().json()).toEqual({ status: "ok" });
    const denied = await readiness(request({ authorization: "Bearer wrong" }, "GET"));
    expect(denied.status).toBe(404);
    expect(denied.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects new passwords that bcrypt would truncate by UTF-8 byte length", () => {
    expect(passwordSchema.safeParse(`NewPassword10${"é".repeat(29)}`).success).toBe(true);
    expect(passwordSchema.safeParse(`NewPassword10${"é".repeat(30)}`).success).toBe(false);
  });

  it("preserves legitimate same-origin requests and safe navigations", () => {
    expect(isSameOriginMutation(request({ origin, "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(isSameOriginMutation(request())).toBe(true);
    expect(isSameOriginMutation(request({ "sec-fetch-site": "cross-site" }, "GET"))).toBe(true);
  });

  it("uses the original Host when Next normalizes the internal URL", () => {
    const headers = { host: "127.0.0.1:3151", "sec-fetch-site": "same-origin", "x-forwarded-host": "other.test" };
    const internal = (origin: string) => new NextRequest("http://localhost:3151/api/auth/login", { method: "POST", headers: { ...headers, origin } });
    expect(isSameOriginMutation(internal("http://127.0.0.1:3151"))).toBe(true);
    expect(isSameOriginMutation(internal("http://other.test"))).toBe(false);
  });

  it("only trusts a forwarded TLS scheme on Vercel", () => {
    const inbound = new Request("http://localhost:3151/api/auth/login", { method: "POST", headers: {
      host: "accounting.test", origin: "https://accounting.test", "x-forwarded-proto": "https",
    } });
    vi.stubEnv("VERCEL", "0");
    expect(isSameOriginMutation(inbound)).toBe(false);
    vi.stubEnv("VERCEL", "1");
    expect(isSameOriginMutation(inbound)).toBe(true);
  });

  it("requires canonical HTTPS email links in production", () => {
    expect(accountEmailOrigin(request(), "https://canonical.test/ignored", true)).toBe("https://canonical.test");
    expect(accountEmailOrigin(request(), "http://accounting.test", true)).toBeNull();
    expect(accountEmailOrigin(request(), "https://operator:password@accounting.test", true)).toBeNull();
    expect(accountEmailOrigin(request(), "", true)).toBeNull();
  });

  it("uses a single validated IP only from a trusted ingress header", () => {
    expect(clientIp(request({ "x-forwarded-for": "192.0.2.1" }), "x-vercel-forwarded-for")).toBeUndefined();
    expect(clientIp(request({ "x-vercel-forwarded-for": "192.0.2.1, 192.0.2.2" }), "x-vercel-forwarded-for")).toBeUndefined();
    expect(clientIp(request({ "x-vercel-forwarded-for": "2001:0db8:0:0::1" }), "x-vercel-forwarded-for")).toBe("2001:db8::1");
  });

  it("enforces concurrent account limits and returns a retry window", async () => {
    let now = 10_000;
    const store = memoryRateLimitStore(() => now);
    const options = { limit: 10, identityLimit: 2, windowMs: 20_000, identity: "sample@example.test" };
    const responses = await Promise.all(Array.from({ length: 5 }, () => enforceRateLimit(request(), "login", options, store)));
    expect(responses.filter(response => response === null)).toHaveLength(2);
    expect(responses.filter(response => response?.status === 429)).toHaveLength(3);
    expect(responses.find(response => response?.status === 429)?.headers.get("retry-after")).toBe("20");
    now += 20_000;
    expect(await enforceRateLimit(request(), "login", options, store)).toBeNull();
  });

  it("fails closed without disclosing a provider error", async () => {
    const response = await enforceRateLimit(request(), "login", { limit: 2, windowMs: 20_000 }, { consume: async () => { throw new Error("internal detail"); } });
    expect(response?.status).toBe(503);
    expect(await response?.text()).not.toContain("internal detail");
  });
});
