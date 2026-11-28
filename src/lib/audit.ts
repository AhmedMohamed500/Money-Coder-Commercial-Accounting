import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { clientIp } from "@/lib/rate-limit";

export async function writeAudit(input: {
  organizationId?: string;
  actorUserId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Record<string, string | number | boolean | null>;
  request?: Request;
  client?: Prisma.TransactionClient;
}) {
  const client = input.client ?? db;
  await client.auditEvent.create({
    data: {
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata ?? {},
      ipAddress: input.request ? clientIp(input.request) : undefined,
      userAgent: input.request?.headers.get("user-agent")?.slice(0, 512),
    },
  });
}
