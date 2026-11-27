import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/") return NextResponse.redirect(new URL("/demo", request.url));
  if (pathname === "/demo" || pathname.startsWith("/demo/")) return NextResponse.next();
  return new NextResponse("This deployment contains the isolated Money Coder demo only.", {
    status: 404,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
}

export const config = { matcher: ["/((?!_next/).*)"] };
