import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

function boundedInteger(value: string | undefined, fallback: number, minimum: number, maximum: number) {
  const parsed = Number(value ?? fallback);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}

export function organizationStorageQuotaBytes() {
  return boundedInteger(process.env.ORGANIZATION_STORAGE_QUOTA_BYTES, 104_857_600, 5_242_880, 5_368_709_120);
}

export function organizationDocumentLimit() {
  return boundedInteger(process.env.ORGANIZATION_DOCUMENT_LIMIT, 100, 1, 10_000);
}

export async function organizationHasDocumentCapacity(organizationId: string, incomingBytes: number, client: Pick<Prisma.TransactionClient, "fileAsset"> = db) {
  const capacity = await client.fileAsset.aggregate({
    where: { organizationId, deletedAt: null },
    _count: { _all: true },
    _sum: { sizeBytes: true },
  });
  return capacity._count._all < organizationDocumentLimit() && (capacity._sum.sizeBytes ?? 0) + incomingBytes <= organizationStorageQuotaBytes();
}
