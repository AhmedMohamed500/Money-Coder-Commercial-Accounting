import { NextRequest, NextResponse } from "next/server";
import { isSameOriginMutation } from "@/lib/request-security";

function harden(response: NextResponse, request: NextRequest) {
  response.headers.set("content-security-policy", "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'");
  if (process.env.NODE_ENV === "production" && request.nextUrl.protocol === "https:") {
    response.headers.set("strict-transport-security", "max-age=31536000");
  }
  return response;
}

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (process.env.DEMO_ONLY_DEPLOYMENT === "1") {
    if (pathname === "/") return NextResponse.redirect(new URL("/demo", request.url));
    if (pathname === "/demo" || pathname.startsWith("/demo/")) return NextResponse.next();
    return new NextResponse("This deployment contains the isolated Money Coder demo only.", {
      status: 404,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (pathname.startsWith("/api/")) {
    const id = crypto.randomUUID();
    const headers = new Headers(request.headers);
    headers.set("x-request-id", id);
    const response = isSameOriginMutation(request)
      ? NextResponse.next({ request: { headers } })
      : NextResponse.json({ error: "مصدر الطلب غير مسموح.", requestId: id }, { status: 403 });
    response.headers.set("x-request-id", id);
    response.headers.set("cache-control", "no-store");
    return harden(response, request);
  }

  const protectedRoute = pathname.startsWith("/dashboard") || pathname.startsWith("/company") || pathname.startsWith("/office");
  if (protectedRoute && !request.cookies.has("money_coder_session")) {
    const login = new URL("/auth/login", request.url);
    login.searchParams.set("next", pathname);
    return harden(NextResponse.redirect(login), request);
  }
  const response = NextResponse.next();
  if (pathname.startsWith("/auth/")) response.headers.set("referrer-policy", "no-referrer");
  return harden(response, request);
}

export const config = { matcher: ["/((?!_next/|favicon.ico|robots.txt).*)"] };
