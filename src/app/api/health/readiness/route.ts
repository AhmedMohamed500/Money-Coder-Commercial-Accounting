import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { databaseConfigured, emailConfigured } from "@/lib/config";
import { privateStorageAvailability } from "@/lib/storage";
import { documentUploadsAllowed } from "@/lib/document-files";

const headers = { "cache-control": "no-store" };
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
  const credential = process.env.READINESS_TOKEN;
  const provided = request.headers.get("authorization");
  if (!credential || credential.length < 32 || !provided || provided.length > 512 || !timingSafeEqual(digest(provided), digest(`Bearer ${credential}`))) {
    return NextResponse.json({ error: "غير موجود." }, { status: 404, headers });
  }

  let database = "misconfigured";
  let rateLimit = "misconfigured";
  if (databaseConfigured()) {
    try {
      await db.$queryRaw`SELECT 1`;
      database = "connected";
    } catch { database = "unavailable"; }
  }
  if (database === "connected" && process.env.RATE_LIMIT_BACKEND === "postgresql") {
    try {
      await db.$queryRaw`SELECT 1 FROM money_coder_rate_limit LIMIT 0`;
      rateLimit = "connected";
    } catch { rateLimit = "unavailable"; }
  }
  const email = emailConfigured() ? "configured" : "misconfigured";
  const storage = await privateStorageAvailability();
  const documents = (documentUploadsAllowed() && storage.available) ? "enabled" : "blocked";
  const ready = database === "connected" && rateLimit === "connected" && email === "configured" && documents === "enabled";
  return NextResponse.json({ status: ready ? "ok" : "degraded", database, email, privateStorage: storage.state, rateLimit, documents }, { status: ready ? 200 : 503, headers });
}
