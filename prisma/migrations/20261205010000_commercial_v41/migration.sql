-- CreateTable
CREATE TABLE "PilotCommercialBook" (
    "organizationId" UUID NOT NULL,
    "rateBps" INTEGER NOT NULL DEFAULT 1000,
    "receiptBps" INTEGER NOT NULL DEFAULT 0,
    "paymentBps" INTEGER NOT NULL DEFAULT 0,
    "accounts" JSONB NOT NULL,

    CONSTRAINT "PilotCommercialBook_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "PilotCommercialParty" (
    "organizationId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "nameKey" VARCHAR(160) NOT NULL,
    "termsDays" INTEGER,
    "creditLimitMinor" BIGINT,

    CONSTRAINT "PilotCommercialParty_pkey" PRIMARY KEY ("organizationId","id")
);

-- CreateTable
CREATE TABLE "PilotCommercialDocument" (
    "organizationId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "kind" VARCHAR(24) NOT NULL,
    "reference" VARCHAR(36) NOT NULL,
    "referenceKey" VARCHAR(160) NOT NULL,
    "date" DATE NOT NULL,
    "dueDate" DATE,
    "partyId" UUID,
    "sourceInvoiceId" UUID,
    "advanceId" UUID,
    "reversalOfId" UUID,
    "netMinor" BIGINT NOT NULL,
    "taxMinor" BIGINT NOT NULL,
    "appliedMinor" BIGINT NOT NULL,
    "taxDetails" JSONB NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "PilotCommercialDocument_pkey" PRIMARY KEY ("organizationId","id")
);

-- CreateTable
CREATE TABLE "PilotCommercialItem" (
    "organizationId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" VARCHAR(120) NOT NULL,
    "units" INTEGER NOT NULL,
    "priceMinor" BIGINT NOT NULL,
    "netMinor" BIGINT NOT NULL,
    "taxMinor" BIGINT NOT NULL,

    CONSTRAINT "PilotCommercialItem_pkey" PRIMARY KEY ("organizationId","documentId","position")
);

-- CreateTable
CREATE TABLE "PilotCommercialAllocation" (
    "organizationId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "amountMinor" BIGINT NOT NULL,

    CONSTRAINT "PilotCommercialAllocation_pkey" PRIMARY KEY ("organizationId","documentId","invoiceId")
);

-- CreateTable
CREATE TABLE "PilotCommercialRequest" (
    "organizationId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "commandHash" VARCHAR(64) NOT NULL,
    "responseId" VARCHAR(36) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PilotCommercialRequest_pkey" PRIMARY KEY ("organizationId","actorId","requestId")
);

-- CreateTable
CREATE TABLE "PilotCommercialReviewTask" (
    "organizationId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "officeId" UUID NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PilotCommercialReviewTask_pkey" PRIMARY KEY ("organizationId","documentId","officeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PilotCommercialParty_organizationId_kind_nameKey_key" ON "PilotCommercialParty"("organizationId", "kind", "nameKey");

-- CreateIndex
CREATE INDEX "PilotCommercialDocument_organizationId_partyId_date_idx" ON "PilotCommercialDocument"("organizationId", "partyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "PilotCommercialDocument_organizationId_journalId_key" ON "PilotCommercialDocument"("organizationId", "journalId");

-- CreateIndex
CREATE UNIQUE INDEX "PilotCommercialDocument_organizationId_referenceKey_key" ON "PilotCommercialDocument"("organizationId", "referenceKey");

-- CreateIndex
CREATE UNIQUE INDEX "PilotCommercialDocument_organizationId_reversalOfId_key" ON "PilotCommercialDocument"("organizationId", "reversalOfId");

-- CreateIndex
CREATE INDEX "PilotCommercialAllocation_organizationId_invoiceId_idx" ON "PilotCommercialAllocation"("organizationId", "invoiceId");

-- AddForeignKey
ALTER TABLE "PilotCommercialBook" ADD CONSTRAINT "PilotCommercialBook_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "PilotBook"("organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialParty" ADD CONSTRAINT "PilotCommercialParty_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "PilotCommercialBook"("organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialDocument" ADD CONSTRAINT "PilotCommercialDocument_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "PilotCommercialBook"("organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialDocument" ADD CONSTRAINT "PilotCommercialDocument_organizationId_journalId_fkey" FOREIGN KEY ("organizationId", "journalId") REFERENCES "PilotJournal"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialDocument" ADD CONSTRAINT "PilotCommercialDocument_organizationId_partyId_fkey" FOREIGN KEY ("organizationId", "partyId") REFERENCES "PilotCommercialParty"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialDocument" ADD CONSTRAINT "PilotCommercialDocument_organizationId_sourceInvoiceId_fkey" FOREIGN KEY ("organizationId", "sourceInvoiceId") REFERENCES "PilotCommercialDocument"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialDocument" ADD CONSTRAINT "PilotCommercialDocument_organizationId_advanceId_fkey" FOREIGN KEY ("organizationId", "advanceId") REFERENCES "PilotCommercialDocument"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialDocument" ADD CONSTRAINT "PilotCommercialDocument_organizationId_reversalOfId_fkey" FOREIGN KEY ("organizationId", "reversalOfId") REFERENCES "PilotCommercialDocument"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialItem" ADD CONSTRAINT "PilotCommercialItem_organizationId_documentId_fkey" FOREIGN KEY ("organizationId", "documentId") REFERENCES "PilotCommercialDocument"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialAllocation" ADD CONSTRAINT "PilotCommercialAllocation_organizationId_documentId_fkey" FOREIGN KEY ("organizationId", "documentId") REFERENCES "PilotCommercialDocument"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialAllocation" ADD CONSTRAINT "PilotCommercialAllocation_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "PilotCommercialDocument"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialRequest" ADD CONSTRAINT "PilotCommercialRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "PilotCommercialBook"("organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialReviewTask" ADD CONSTRAINT "PilotCommercialReviewTask_organizationId_documentId_fkey" FOREIGN KEY ("organizationId", "documentId") REFERENCES "PilotCommercialDocument"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotCommercialReviewTask" ADD CONSTRAINT "PilotCommercialReviewTask_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PilotCommercialBook" ADD CHECK ("rateBps" BETWEEN 0 AND 10000 AND "receiptBps" BETWEEN 0 AND 10000 AND "paymentBps" BETWEEN 0 AND 10000);
ALTER TABLE "PilotCommercialParty" ADD CHECK (kind IN ('customer', 'supplier') AND "termsDays" BETWEEN 0 AND 365), ADD CHECK ("creditLimitMinor" BETWEEN 0 AND 10000000000);
ALTER TABLE "PilotCommercialDocument" ADD CHECK ("netMinor" > 0 AND "taxMinor" >= 0 AND "netMinor" + "taxMinor" <= 10000000000 AND "appliedMinor" BETWEEN 0 AND "netMinor" + "taxMinor");
ALTER TABLE "PilotCommercialItem" ADD CHECK (position > 0 AND units > 0 AND "priceMinor" > 0 AND "netMinor" >= 0 AND "taxMinor" >= 0);
ALTER TABLE "PilotCommercialAllocation" ADD CHECK ("amountMinor" BETWEEN 1 AND 10000000000 AND "documentId" <> "invoiceId");

-- Preserve the Pilot posting and immutability checks. Commercial drafts can be
-- archived or returned for reapproval without deleting their journal evidence.
CREATE OR REPLACE FUNCTION pilot_guard_journal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  debit_total numeric;
  credit_total numeric;
  account_count integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'New journals must start as drafts' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' OR OLD.status = 'POSTED' THEN
    RAISE EXCEPTION 'Journal deletion or posted journal mutation is prohibited' USING ERRCODE = '23514';
  END IF;
  IF NOT (
    (OLD.status = 'DRAFT' AND NEW.status IN ('DRAFT','SUBMITTED')) OR
    (OLD.status = 'REJECTED' AND NEW.status = 'DRAFT') OR
    (OLD.status = 'SUBMITTED' AND NEW.status IN ('APPROVED','REJECTED')) OR
    (OLD.status = 'APPROVED' AND NEW.status = 'POSTED') OR
    (OLD.status IN ('DRAFT','APPROVED') AND NEW.status = 'REJECTED' AND EXISTS (
      SELECT 1 FROM "PilotCommercialDocument" d WHERE d."organizationId"=OLD."organizationId" AND d."journalId"=OLD.id AND d."archivedAt" IS NULL))
  ) THEN RAISE EXCEPTION 'Invalid journal transition' USING ERRCODE = '23514'; END IF;
  IF NEW.status = 'POSTED' THEN
    IF NEW."reviewedById" IS NULL OR NEW."reviewedById" = NEW."createdById"
       OR NEW."postedById" IS NULL OR NEW."postedAt" IS NULL
       OR NOT EXISTS (SELECT 1 FROM "PilotPeriod" p WHERE p.id=NEW."periodId" AND p."organizationId"=NEW."organizationId"
                      AND p."closedAt" IS NULL AND NEW.date BETWEEN p."startsAt" AND p."endsAt") THEN
      RAISE EXCEPTION 'Posting requires open period and independent approval' USING ERRCODE = '23514';
    END IF;
    SELECT sum(l."debitMinor"), sum(l."creditMinor"), count(DISTINCT l."accountId")
      INTO debit_total, credit_total, account_count FROM "PilotJournalLine" l
      WHERE l."journalId"=NEW.id AND l."organizationId"=NEW."organizationId";
    IF account_count < 2 OR debit_total IS NULL OR debit_total <= 0 OR debit_total <> credit_total
       OR EXISTS (SELECT 1 FROM "PilotJournalLine" l JOIN "PilotAccount" a
          ON a.id=l."accountId" AND a."organizationId"=l."organizationId"
          WHERE l."journalId"=NEW.id AND l."organizationId"=NEW."organizationId" AND (NOT a.active OR NOT a.postable)) THEN
      RAISE EXCEPTION 'Posting requires balanced lines on active posting accounts' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION pilot_guard_commercial_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  row_data jsonb;
  tenant_id uuid;
  source_id uuid;
BEGIN
  row_data := CASE WHEN TG_OP = 'INSERT' THEN to_jsonb(NEW) ELSE to_jsonb(OLD) END;
  tenant_id := (row_data->>'organizationId')::uuid;
  source_id := (row_data->> CASE WHEN TG_TABLE_NAME = 'PilotCommercialDocument' THEN 'id' ELSE 'documentId' END)::uuid;
  IF TG_OP = 'UPDATE' AND (
    (to_jsonb(NEW)->>'organizationId')::uuid <> tenant_id OR
    (to_jsonb(NEW)->> CASE WHEN TG_TABLE_NAME = 'PilotCommercialDocument' THEN 'id' ELSE 'documentId' END)::uuid <> source_id OR
    (TG_TABLE_NAME = 'PilotCommercialDocument' AND (to_jsonb(NEW)->>'journalId') IS DISTINCT FROM (row_data->>'journalId'))
  ) THEN RAISE EXCEPTION 'Commercial evidence cannot change its source' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM "PilotCommercialDocument" d JOIN "PilotJournal" j ON j."organizationId"=d."organizationId" AND j.id=d."journalId"
             WHERE d."organizationId"=tenant_id AND d.id=source_id AND j.status='POSTED') THEN
    RAISE EXCEPTION 'Posted commercial evidence is immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER pilot_commercial_document_guard BEFORE UPDATE OR DELETE ON "PilotCommercialDocument" FOR EACH ROW EXECUTE FUNCTION pilot_guard_commercial_evidence();
CREATE TRIGGER pilot_commercial_item_guard BEFORE INSERT OR UPDATE OR DELETE ON "PilotCommercialItem" FOR EACH ROW EXECUTE FUNCTION pilot_guard_commercial_evidence();
CREATE TRIGGER pilot_commercial_allocation_guard BEFORE INSERT OR UPDATE OR DELETE ON "PilotCommercialAllocation" FOR EACH ROW EXECUTE FUNCTION pilot_guard_commercial_evidence();
