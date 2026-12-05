import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeOrganization, getSessionUser } from "@/lib/auth";
import { assertOrganizationObjectKey, getStorageAdapter, StorageOperationError } from "@/lib/storage";
import { writeAudit } from "@/lib/audit";
import { enforceRateLimit } from "@/lib/rate-limit";
import { pilotEnabled } from "@/lib/pilot-access";

const privateHeaders = { "cache-control": "private, no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const documentIdSchema = z.uuid();

function unavailableDocument() {
  return NextResponse.json({ error: "غير موجود أو غير مصرح." }, { status: 404, headers: privateHeaders });
}

export async function GET(request: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const user = await getSessionUser();
  const { documentId } = await params;
  if (!user || !documentIdSchema.safeParse(documentId).success) return unavailableDocument();
  const limited = await enforceRateLimit(request, "document-download", { limit: 120, windowMs: 5 * 60_000, identity: user.id, identityLimit: 60 });
  if (limited) return limited;
  const doc = await db.companyDocument.findFirst({ where: { id: documentId, deletedAt: null, fileAsset: { deletedAt: null } }, include: { fileAsset: true } });
  if (!doc || doc.fileAsset.organizationId !== doc.organizationId || !(await authorizeOrganization(user.id, doc.organizationId, "documents:view"))) return unavailableDocument();
  try {
    assertOrganizationObjectKey(doc.fileAsset.storageKey, doc.organizationId, "published");
    const adapter = getStorageAdapter(doc.fileAsset.storageProvider);
    const head = await adapter.headObject(doc.fileAsset.storageKey);
    if (!head) throw new StorageOperationError("not-found");
    if (head.sizeBytes !== doc.fileAsset.sizeBytes || head.contentType !== doc.fileAsset.mimeType) throw new StorageOperationError("invalid-object");
    const signedUrl = await adapter.createDownloadUrl(doc.fileAsset.storageKey, doc.fileAsset.originalName, doc.fileAsset.mimeType, 60);
    if (signedUrl) {
      await writeAudit({ organizationId: doc.organizationId, actorUserId: user.id, action: "DOCUMENT_DOWNLOADED", entityType: "CompanyDocument", entityId: doc.id, request });
      return new NextResponse(null, { status: 303, headers: { ...privateHeaders, location: signedUrl } });
    }
    const stored = await adapter.readObject(doc.fileAsset.storageKey, doc.fileAsset.sizeBytes);
    if (stored.bytes.length !== doc.fileAsset.sizeBytes || stored.contentType !== doc.fileAsset.mimeType) throw new StorageOperationError("invalid-object");
    await writeAudit({ organizationId: doc.organizationId, actorUserId: user.id, action: "DOCUMENT_DOWNLOADED", entityType: "CompanyDocument", entityId: doc.id, request });
    return new NextResponse(new Uint8Array(stored.bytes), { headers: { ...privateHeaders, "content-type": doc.fileAsset.mimeType, "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.fileAsset.originalName)}` } });
  } catch {
    return NextResponse.json({ error: "ملف التخزين غير متاح." }, { status: 503, headers: privateHeaders });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const user = await getSessionUser();
  const { documentId } = await params;
  if (!user || !documentIdSchema.safeParse(documentId).success) return unavailableDocument();
  const limited = await enforceRateLimit(request, "document-delete", { limit: 60, windowMs: 15 * 60_000, identity: user.id, identityLimit: 30 });
  if (limited) return limited;
  const doc = await db.companyDocument.findUnique({ where: { id: documentId }, include: { fileAsset: true } });
  if (!doc || doc.fileAsset.organizationId !== doc.organizationId || !(await authorizeOrganization(user.id, doc.organizationId, "documents:manage"))) return unavailableDocument();
  if (pilotEnabled() && await db.pilotJournal.count({ where: { organizationId: doc.organizationId, documentId } })) {
    return NextResponse.json({ error: "المستند مرتبط بقيد محاسبي ويجب الاحتفاظ به." }, { status: 409, headers: privateHeaders });
  }
  try {
    assertOrganizationObjectKey(doc.fileAsset.storageKey, doc.organizationId, "published");
    if (!doc.deletedAt || !doc.fileAsset.deletedAt) {
      const deletedAt = new Date();
      await db.$transaction(async tx => {
        await tx.organizationProfile.updateMany({ where: { organizationId: doc.organizationId, logoFileId: doc.fileAssetId }, data: { logoFileId: null } });
        const hidden = await tx.companyDocument.updateMany({ where: { id: doc.id, deletedAt: null }, data: { deletedAt } });
        await tx.fileAsset.updateMany({ where: { id: doc.fileAssetId, deletedAt: null }, data: { deletedAt } });
        if (hidden.count) await writeAudit({ organizationId: doc.organizationId, actorUserId: user.id, action: "DOCUMENT_DELETE_REQUESTED", entityType: "CompanyDocument", entityId: doc.id, request, client: tx });
      });
    }
  } catch {
    return NextResponse.json({ error: "تعذر تأكيد حذف المستند مؤقتًا." }, { status: 503, headers: privateHeaders });
  }
  try {
    await getStorageAdapter(doc.fileAsset.storageProvider).deleteObject(doc.fileAsset.storageKey);
    await writeAudit({ organizationId: doc.organizationId, actorUserId: user.id, action: "DOCUMENT_DELETED", entityType: "CompanyDocument", entityId: doc.id, request });
    return NextResponse.json({ ok: true }, { headers: privateHeaders });
  } catch {
    await writeAudit({ organizationId: doc.organizationId, actorUserId: user.id, action: "DOCUMENT_PHYSICAL_DELETE_PENDING", entityType: "CompanyDocument", entityId: doc.id, metadata: { retryable: true }, request }).catch(() => undefined);
    return NextResponse.json({ error: "تم إخفاء المستند، وحذف النسخة المخزنة قيد إعادة المحاولة.", physicalDeletionPending: true }, { status: 503, headers: privateHeaders });
  }
}
