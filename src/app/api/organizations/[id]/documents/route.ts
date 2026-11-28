import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeOrganization, getSessionUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { DocumentValidationError, documentUploadsAllowed, validateStoredDocument } from "@/lib/document-files";
import { UploadTicketError, verifyDocumentUploadTicket } from "@/lib/document-upload";
import { organizationHasDocumentCapacity } from "@/lib/document-storage-policy";
import { assertOrganizationObjectKey, getStorageAdapter, StorageOperationError, type PrivateStorageAdapter, type StorageObjectMetadata } from "@/lib/storage";
import { enforceRateLimit } from "@/lib/rate-limit";

const noStore = { "cache-control": "no-store" };
const finalizeSchema = z.object({ token: z.string().min(1).max(4_096) });

function previouslyFinalized() {
  return NextResponse.json({ error: "تم إنهاء هذا الرفع من قبل." }, { status: 409, headers: noStore });
}

function findPublishedAsset(storageKey: string) {
  return db.fileAsset.findUnique({ where: { storageKey }, select: { id: true } });
}

function expectedMetadata(payload: ReturnType<typeof verifyDocumentUploadTicket>["payload"]): StorageObjectMetadata {
  return { organizationId: payload.organizationId, uploadedById: payload.userId, uploadId: payload.jti, declaredMime: payload.mimeType, declaredSize: String(payload.sizeBytes) };
}

function metadataMatches(actual: StorageObjectMetadata, expected: StorageObjectMetadata) {
  return Object.keys(expected).every(key => actual[key as keyof StorageObjectMetadata] === expected[key as keyof StorageObjectMetadata]);
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  const { id } = await params;
  if (!user || !(await authorizeOrganization(user.id, id, "documents:manage"))) return NextResponse.json({ error: "غير مصرح." }, { status: 403, headers: noStore });
  if (!documentUploadsAllowed()) return NextResponse.json({ error: "حفظ الرفع غير متاح حتى اعتماد فحص الملفات الآمن." }, { status: 503, headers: noStore });
  const limited = await enforceRateLimit(request, "document-finalize", { limit: 60, windowMs: 15 * 60_000, identity: user.id, identityLimit: 30 });
  if (limited) return limited;

  let pendingKey: string | undefined;
  let finalKey: string | undefined;
  let promoted = false;
  let adapter: PrivateStorageAdapter | undefined;
  try {
    const { token } = finalizeSchema.parse(await request.json().catch(() => null));
    const verified = verifyDocumentUploadTicket(token, { allowExpired: true });
    const { payload } = verified;
    if (payload.organizationId !== id || payload.userId !== user.id) throw new UploadTicketError("invalid");
    pendingKey = payload.pendingKey;
    finalKey = payload.finalKey;
    assertOrganizationObjectKey(pendingKey, id, "pending");
    assertOrganizationObjectKey(finalKey, id, "published");
    const storage = getStorageAdapter();
    adapter = storage;
    if (verified.expired) {
      await adapter.deleteObject(pendingKey).catch(() => undefined);
      return NextResponse.json({ error: "انتهت صلاحية تصريح الرفع. ابدأ الرفع من جديد." }, { status: 410, headers: noStore });
    }
    if (await findPublishedAsset(finalKey)) return previouslyFinalized();

    const expected = expectedMetadata(payload);
    const head = await adapter.headObject(pendingKey);
    if (!head) {
      if (await findPublishedAsset(finalKey)) return previouslyFinalized();
      return NextResponse.json({ error: "لم يتم العثور على الملف المرفوع." }, { status: 400, headers: noStore });
    }
    if (head.sizeBytes !== payload.sizeBytes || head.contentType !== payload.mimeType || !metadataMatches(head.metadata, expected)) {
      await adapter.deleteObject(pendingKey).catch(() => undefined);
      return NextResponse.json({ error: "بيانات الملف المرفوع لا تطابق التصريح." }, { status: 400, headers: noStore });
    }
    const stored = await adapter.readObject(pendingKey, payload.sizeBytes);
    if (stored.sizeBytes !== payload.sizeBytes || stored.bytes.length !== payload.sizeBytes || stored.contentType !== payload.mimeType || !metadataMatches(stored.metadata, expected)) throw new DocumentValidationError("بيانات الملف المرفوع لا تطابق التصريح.");
    const verifiedFile = validateStoredDocument(stored.bytes, payload.mimeType, payload.originalName);
    if (!(await organizationHasDocumentCapacity(id, verifiedFile.sizeBytes))) return NextResponse.json({ error: "تم الوصول إلى حد مستندات الشركة أو سعة التخزين." }, { status: 507, headers: noStore });

    // Publish the bytes just verified. Reading or copying the pending key again
    // would let a concurrent change escape the file-signature and digest check.
    await adapter.promoteObject(finalKey, stored.bytes, verifiedFile.mimeType, expected);
    promoted = true;
    const document = await db.$transaction(async tx => {
      // An organization row lock makes concurrent finalizations observe the
      // previous committed file count and size before publishing metadata.
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${id}::uuid FOR UPDATE`;
      if (!(await organizationHasDocumentCapacity(id, verifiedFile.sizeBytes, tx))) throw new StorageOperationError("quota");
      const asset = await tx.fileAsset.create({ data: { organizationId: id, uploadedById: user.id, kind: payload.kind, originalName: verifiedFile.originalName, storageKey: payload.finalKey, mimeType: verifiedFile.mimeType, sizeBytes: verifiedFile.sizeBytes, sha256: verifiedFile.sha256, storageProvider: storage.provider } });
      const created = await tx.companyDocument.create({ data: { organizationId: id, fileAssetId: asset.id, category: payload.kind, title: payload.title } });
      if (payload.kind === "LOGO") await tx.organizationProfile.upsert({ where: { organizationId: id }, create: { organizationId: id, logoFileId: asset.id }, update: { logoFileId: asset.id } });
      await writeAudit({ organizationId: id, actorUserId: user.id, action: "DOCUMENT_UPLOADED", entityType: "CompanyDocument", entityId: created.id, metadata: { kind: payload.kind, sizeBytes: verifiedFile.sizeBytes, sha256: verifiedFile.sha256 }, request, client: tx });
      return created;
    }, { isolationLevel: "ReadCommitted" });
    await adapter.deleteObject(pendingKey).catch(cause => console.error("pending document cleanup failed", cause instanceof Error ? cause.name : "unknown"));
    return NextResponse.json(document, { status: 201, headers: noStore });
  } catch (cause) {
    if (cause instanceof DocumentValidationError && pendingKey) await adapter?.deleteObject(pendingKey).catch(() => undefined);
    if (adapter && promoted && finalKey) {
      // A connection failure can hide a successful commit. Never delete a
      // published object unless the metadata database confirms it is unreferenced.
      const referenced = await findPublishedAsset(finalKey).catch(() => undefined);
      if (referenced === null) {
        await Promise.all([adapter.deleteObject(finalKey).catch(() => undefined), pendingKey ? adapter.deleteObject(pendingKey).catch(() => undefined) : Promise.resolve()]);
      }
      if (referenced === undefined) console.error("published document reconciliation needed");
    }
    if (cause instanceof UploadTicketError || cause instanceof DocumentValidationError || cause instanceof z.ZodError) return NextResponse.json({ error: cause instanceof z.ZodError ? "طلب الإنهاء غير صالح." : cause.message }, { status: 400, headers: noStore });
    if (cause instanceof StorageOperationError) {
      if (cause.code === "not-found" && finalKey && await findPublishedAsset(finalKey).catch(() => null)) return previouslyFinalized();
      const status = cause.code === "conflict" ? 409 : cause.code === "quota" ? 507 : 503;
      return NextResponse.json({ error: status === 409 ? "تم استخدام هذا التصريح أو تعارض الملف." : status === 507 ? "سعة التخزين غير كافية." : "التخزين الآمن غير متاح مؤقتًا." }, { status, headers: noStore });
    }
    console.error("document finalize failed", cause instanceof Error ? cause.name : "unknown");
    return NextResponse.json({ error: "تعذر حفظ بيانات المستند. حاول مجددًا لاحقًا." }, { status: 500, headers: noStore });
  }
}
