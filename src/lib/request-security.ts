const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export function isSameOriginMutation(request: Request) {
  if (safeMethods.has(request.method)) return true;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = request.headers.get("origin");
  return origin === null || origin === new URL(request.url).origin;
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
