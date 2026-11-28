const requestIdFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function reportDegradedDependency(event: "rate_limit_unavailable" | "mail_delivery_failed", request: Request) {
  if (process.env.NODE_ENV === "test") return;
  const requestId = request.headers.get("x-request-id");
  console.warn(JSON.stringify({ level: "warn", event, ...(requestId && requestIdFormat.test(requestId) ? { requestId } : {}) }));
}
