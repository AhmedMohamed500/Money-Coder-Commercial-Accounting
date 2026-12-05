import type { Prisma } from "@prisma/client";
import { organizationGrants } from "@/lib/auth";

export function pilotEnabled() {
  return process.env.REAL_CLIENT_PILOT === "1" && process.env.DEMO_ONLY_DEPLOYMENT !== "1";
}

export class PilotError extends Error {
  constructor(readonly code: string, readonly status: number) { super(code); }
}

export type PilotCapabilities = Awaited<ReturnType<typeof pilotCapabilities>>;

export async function pilotCapabilities(tx: Prisma.TransactionClient, userId: string, organizationId: string) {
  const organization = await tx.organization.findFirst({
    where: { id: organizationId, type: "COMMERCIAL_COMPANY", deletedAt: null },
    select: { id: true, legalName: true, tradeName: true },
  });
  if (!organization) throw new PilotError("NOT_FOUND", 404);
  const [grants, owner] = await Promise.all([
    organizationGrants(userId, organizationId, tx),
    tx.organizationMembership.findFirst({
      where: { organizationId, userId, status: "ACTIVE", deletedAt: null, role: { in: ["COMPANY_OWNER", "COMPANY_MANAGER"] } },
      select: { id: true },
    }),
  ]);
  if (!grants.has("accounting:view")) throw new PilotError("NOT_FOUND", 404);
  return {
    organization,
    draft: grants.has("accounting:draft"),
    review: grants.has("accounting:review"),
    control: Boolean(owner) && grants.has("accounting:control"),
    documents: grants.has("documents:view"),
  };
}
