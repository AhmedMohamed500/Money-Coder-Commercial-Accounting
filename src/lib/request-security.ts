import { NextResponse } from "next/server";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

function requestOrigin(request: Request) {
  const url = new URL(request.url);
  // Next can normalize its internal URL to localhost while the original request
  // authority is still carried by Host. An arbitrary forwarded host is not trusted.
  const host = request.headers.get("host") ?? url.host;
  if (!host || /[\s,/\\?#@]/.test(host)) return null;
  const forwarded = process.env.VERCEL === "1" ? request.headers.get("x-forwarded-proto") : null;
  const protocol = forwarded === "https" ? "https:" : url.protocol;
  try {
    return new URL(`${protocol}//${host}`).origin;
  } catch {
    return null;
  }
}

export function isSameOriginMutation(request: Request) {
  if (safeMethods.has(request.method)) return true;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = request.headers.get("origin");
  return origin === null || origin === requestOrigin(request);
}

export function accountRedirect(destination: string, status = 307) {
  if (!destination.startsWith("/") || destination.startsWith("//") || /[\\\r\n]/.test(destination)) {
    throw new Error("Account redirects must use same-site paths");
  }
  return new NextResponse(null, { status, headers: {
    location: destination, "cache-control": "no-store", "referrer-policy": "no-referrer",
  } });
}

export function accountEmailOrigin(request: Request, appUrl = process.env.APP_URL, production = process.env.NODE_ENV === "production") {
  try {
    const url = new URL(appUrl || (production ? "" : request.url));
    if (url.username || url.password || (url.protocol !== "https:" && (production || url.protocol !== "http:"))) return null;
    return url.origin;
  } catch {
    return null;
  }
}
