import { afterEach, describe, expect, it, vi } from "vitest";
import { createDocumentUploadTicket, verifyDocumentUploadTicket } from "@/lib/document-upload";
import { documentUploadsAllowed, normalizeOriginalFilename, readBoundedDocumentBody, validateDeclaredDocument, validateStoredDocument, validateUpload } from "@/lib/document-files";
import { assertOrganizationObjectKey, getStorageAdapter } from "@/lib/storage";

process.env.AUTH_SECRET = "unit-test-upload-ticket-secret-with-32-characters";

function xlsxArchive(entries = ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels"]) {
  const prefix = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  const records = entries.map(name => {
    const encoded = Buffer.from(name);
    const record = Buffer.alloc(46 + encoded.length);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(encoded.length, 28);
    encoded.copy(record, 46);
    return record;
  });
  const central = Buffer.concat(records);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(prefix.length, 16);
  return Buffer.concat([prefix, central, end]);
}

describe("upload content validation", () => {
  it("cancels an upload stream as soon as its declared size is exceeded", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(Uint8Array.of(1, 2, 3));
        controller.enqueue(Uint8Array.of(4, 5, 6));
      },
      cancel,
    });
    await expect(readBoundedDocumentBody(body, 5)).rejects.toThrow("حجم المحتوى");
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("blocks production uploads and does not let a test adapter bypass that gate", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STORAGE_TEST_MODE", "1");
    try {
      expect(documentUploadsAllowed()).toBe(false);
      expect(() => getStorageAdapter("test-memory")).toThrow("misconfigured");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("requires a matching organization and upload stage for an object", () => {
    const organization = "11111111-1111-4111-8111-111111111111";
    const other = "22222222-2222-4222-8222-222222222222";
    const id = "33333333-3333-4333-8333-333333333333";
    const pending = `organizations/${organization}/pending/${id}`;
    expect(() => assertOrganizationObjectKey(pending, organization, "pending")).not.toThrow();
    expect(() => assertOrganizationObjectKey(pending, organization, "published")).toThrow("invalid-object");
    expect(() => assertOrganizationObjectKey(pending, other, "pending")).toThrow("invalid-object");
  });

  it("accepts a PDF signature", async () => {
    const file = new File([Buffer.from("%PDF-1.7 safe test\n%%EOF")], "test.pdf", { type: "application/pdf" });
    await expect(validateUpload(file)).resolves.toBeInstanceOf(Buffer);
  });
  it("rejects an executable renamed to PDF", async () => {
    const file = new File([Buffer.from("MZ not a pdf")], "fake.pdf", { type: "application/pdf" });
    await expect(validateUpload(file)).rejects.toThrow("لا يطابق");
  });
  it("accepts PNG and JPEG signatures", () => {
    expect(validateStoredDocument(Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.from("IEND")]), "image/png", "chart.png").sha256).toHaveLength(64);
    expect(validateStoredDocument(Buffer.from([0xff,0xd8,0xff,0x00,0xff,0xd9]), "image/jpeg", "scan.jpeg").mimeType).toBe("image/jpeg");
  });
  it("accepts a structurally identified XLSX archive", () => {
    expect(validateStoredDocument(xlsxArchive(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "ledger.xlsx").sha256).toHaveLength(64);
  });
  it("rejects a generic ZIP renamed to XLSX", () => {
    expect(() => validateStoredDocument(xlsxArchive(["notes.txt"]), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "ledger.xlsx")).toThrow("ليس مصنف XLSX");
  });
  it("rejects mismatched extensions, empty files, and oversize declarations", () => {
    expect(() => validateDeclaredDocument({ originalName:"bad.jpg",mimeType:"application/pdf",sizeBytes:20 })).toThrow("امتداد");
    expect(() => validateDeclaredDocument({ originalName:"empty.pdf",mimeType:"application/pdf",sizeBytes:0 })).toThrow("حجم");
    expect(() => validateDeclaredDocument({ originalName:"large.pdf",mimeType:"application/pdf",sizeBytes:11_000_000 })).toThrow("حجم");
  });
  it("normalizes path components and rejects unsafe names", () => {
    expect(normalizeOriginalFilename("C:\\fakepath\\invoice.pdf")).toBe("invoice.pdf");
    expect(() => normalizeOriginalFilename("..\\..")).toThrow("اسم الملف");
  });
});

describe("short-lived upload authorization", () => {
  const input = { organizationId:"11111111-1111-4111-8111-111111111111",userId:"22222222-2222-4222-8222-222222222222",originalName:"invoice.pdf",mimeType:"application/pdf" as const,sizeBytes:25,kind:"LEGAL_DOCUMENT" as const,title:"Invoice" };
  it("round-trips an intact scoped ticket", () => {
    const created = createDocumentUploadTicket({ ...input, now:100, ttlSeconds:60 });
    expect(verifyDocumentUploadTicket(created.token,{now:120}).payload.organizationId).toBe(input.organizationId);
  });
  it("rejects a modified ticket", () => {
    const created = createDocumentUploadTicket({ ...input, now:100, ttlSeconds:60 });
    const [payload, signature] = created.token.split(".");
    const replacement = signature.startsWith("x") ? "y" : "x";
    expect(() => verifyDocumentUploadTicket(`${payload}.${replacement}${signature.slice(1)}`,{now:120})).toThrow("غير صالح");
  });
  it("rejects expiry unless cleanup explicitly allows it", () => {
    const created = createDocumentUploadTicket({ ...input, now:100, ttlSeconds:60 });
    expect(() => verifyDocumentUploadTicket(created.token,{now:160})).toThrow("انتهت");
    expect(verifyDocumentUploadTicket(created.token,{now:160,allowExpired:true}).expired).toBe(true);
  });
});

describe("private object storage signing", () => {
  const organizationId = "11111111-1111-4111-8111-111111111111";
  const uploadId = "22222222-2222-4222-8222-222222222222";
  const uploadedById = "33333333-3333-4333-8333-333333333333";
  const declaredMime = "application/pdf";
  const bucket = "synthetic-private-bucket";
  const endpoint = "https://synthetic.neon.tech";

  function storage() {
    vi.stubEnv("PRIVATE_STORAGE_PROVIDER", "neon");
    vi.stubEnv("AWS_ENDPOINT_URL_S3", endpoint);
    vi.stubEnv("AWS_REGION", "us-east-1");
    vi.stubEnv("PRIVATE_STORAGE_BUCKET", bucket);
    vi.stubEnv("PRIVATE_STORAGE_ACCESS", "private");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "synthetic-signing-key");
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "synthetic-signing-secret");
    vi.stubEnv("AWS_REQUEST_CHECKSUM_CALCULATION", "WHEN_SUPPORTED");
    return getStorageAdapter();
  }

  afterEach(() => vi.unstubAllEnvs());

  it("signs the conditional browser PUT without a checksum of the unknown request body", async () => {
    const key = `organizations/${organizationId}/pending/${uploadId}`;
    const metadata = { organizationId, uploadedById, uploadId, declaredMime, declaredSize: "128" };
    const target = await storage().createUploadTarget(key, declaredMime, metadata, 120);
    const url = new URL(target.url);

    expect(url.origin + url.pathname).toBe(`${endpoint}/${bucket}/${key}`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("120");
    expect(target.method).toBe("PUT");
    expect(target.headers).toEqual({
      "content-type": declaredMime,
      "if-none-match": "*",
      "x-amz-meta-organization-id": organizationId,
      "x-amz-meta-uploaded-by": uploadedById,
      "x-amz-meta-upload-id": uploadId,
      "x-amz-meta-declared-mime": declaredMime,
      "x-amz-meta-declared-size": "128",
    });
    const signingHeaders = url.searchParams.get("X-Amz-SignedHeaders")?.split(";");
    expect(signingHeaders).toEqual(["host", ...Object.keys(target.headers)].sort());
    expect([...url.searchParams.keys()].filter(name => /^x-amz-(?:checksum-|sdk-checksum-|meta-)/i.test(name))).toEqual([]);
  });

  it("signs an expiring download attachment with private no-store caching", async () => {
    const key = `organizations/${organizationId}/${uploadId}`;
    const filename = "فاتورة.pdf";
    const url = new URL(await storage().createDownloadUrl(key, filename, declaredMime, 60) ?? "");

    expect(url.origin + url.pathname).toBe(`${endpoint}/${bucket}/${key}`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(url.searchParams.get("response-cache-control")).toBe("private, no-store");
    expect(url.searchParams.get("response-content-type")).toBe(declaredMime);
    expect(url.searchParams.get("response-content-disposition")).toBe(`attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
  });
});
