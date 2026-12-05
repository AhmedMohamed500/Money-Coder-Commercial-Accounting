-- CreateEnum
CREATE TYPE "PilotAccountClass" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');

-- CreateEnum
CREATE TYPE "PilotSide" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "PilotJournalStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'POSTED');

-- CreateEnum
CREATE TYPE "PilotDocumentStatus" AS ENUM ('PENDING', 'REVIEWED', 'NEEDS_CHANGES');

-- CreateTable
CREATE TABLE "PilotBook" (
    "organizationId" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "openingDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PilotBook_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "PilotAccount" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "class" "PilotAccountClass" NOT NULL,
    "normalSide" "PilotSide" NOT NULL,
    "parentId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "postable" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "PilotAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PilotPeriod" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "startsAt" DATE NOT NULL,
    "endsAt" DATE NOT NULL,
    "closedAt" TIMESTAMP(3),
    "closedById" UUID,

    CONSTRAINT "PilotPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PilotJournal" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "documentId" UUID,
    "reversalOfId" UUID,
    "reference" VARCHAR(48) NOT NULL,
    "date" DATE NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "status" "PilotJournalStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" UUID NOT NULL,
    "reviewedById" UUID,
    "postedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "postedAt" TIMESTAMP(3),

    CONSTRAINT "PilotJournal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PilotJournalLine" (
    "organizationId" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "debitMinor" BIGINT NOT NULL,
    "creditMinor" BIGINT NOT NULL,

    CONSTRAINT "PilotJournalLine_pkey" PRIMARY KEY ("organizationId","journalId","position")
);

-- CreateTable
CREATE TABLE "PilotDocumentReview" (
    "documentId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "status" "PilotDocumentStatus" NOT NULL,
    "reviewerId" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PilotDocumentReview_pkey" PRIMARY KEY ("documentId")
);

-- CreateIndex
CREATE INDEX "PilotAccount_organizationId_parentId_idx" ON "PilotAccount"("organizationId", "parentId");

-- CreateIndex
CREATE UNIQUE INDEX "PilotAccount_organizationId_id_key" ON "PilotAccount"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PilotAccount_organizationId_code_key" ON "PilotAccount"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "PilotPeriod_organizationId_id_key" ON "PilotPeriod"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PilotPeriod_organizationId_startsAt_key" ON "PilotPeriod"("organizationId", "startsAt");

-- CreateIndex
CREATE INDEX "PilotJournal_organizationId_reversalOfId_idx" ON "PilotJournal"("organizationId", "reversalOfId");

-- CreateIndex
CREATE INDEX "PilotJournal_organizationId_documentId_idx" ON "PilotJournal"("organizationId", "documentId");

-- CreateIndex
CREATE INDEX "PilotJournal_organizationId_status_date_idx" ON "PilotJournal"("organizationId", "status", "date");

-- CreateIndex
CREATE UNIQUE INDEX "PilotJournal_organizationId_id_key" ON "PilotJournal"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PilotJournal_organizationId_reference_key" ON "PilotJournal"("organizationId", "reference");

-- CreateIndex
CREATE INDEX "PilotJournalLine_organizationId_accountId_idx" ON "PilotJournalLine"("organizationId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "PilotDocumentReview_organizationId_documentId_key" ON "PilotDocumentReview"("organizationId", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyDocument_organizationId_id_key" ON "CompanyDocument"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "PilotBook" ADD CONSTRAINT "PilotBook_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotAccount" ADD CONSTRAINT "PilotAccount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "PilotBook"("organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotAccount" ADD CONSTRAINT "PilotAccount_organizationId_parentId_fkey" FOREIGN KEY ("organizationId", "parentId") REFERENCES "PilotAccount"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotPeriod" ADD CONSTRAINT "PilotPeriod_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "PilotBook"("organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotJournal" ADD CONSTRAINT "PilotJournal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "PilotBook"("organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotJournal" ADD CONSTRAINT "PilotJournal_organizationId_periodId_fkey" FOREIGN KEY ("organizationId", "periodId") REFERENCES "PilotPeriod"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotJournal" ADD CONSTRAINT "PilotJournal_organizationId_documentId_fkey" FOREIGN KEY ("organizationId", "documentId") REFERENCES "CompanyDocument"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotJournal" ADD CONSTRAINT "PilotJournal_organizationId_reversalOfId_fkey" FOREIGN KEY ("organizationId", "reversalOfId") REFERENCES "PilotJournal"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotJournalLine" ADD CONSTRAINT "PilotJournalLine_organizationId_journalId_fkey" FOREIGN KEY ("organizationId", "journalId") REFERENCES "PilotJournal"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotJournalLine" ADD CONSTRAINT "PilotJournalLine_organizationId_accountId_fkey" FOREIGN KEY ("organizationId", "accountId") REFERENCES "PilotAccount"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PilotDocumentReview" ADD CONSTRAINT "PilotDocumentReview_organizationId_documentId_fkey" FOREIGN KEY ("organizationId", "documentId") REFERENCES "CompanyDocument"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Pilot invariants checked by PostgreSQL independently of the web UI.
ALTER TABLE "PilotBook" ADD CONSTRAINT "pilot_book_currency_check" CHECK ("currency" IN ('EGP','USD','EUR','GBP','SAR','AED'));
ALTER TABLE "PilotPeriod" ADD CONSTRAINT "pilot_period_dates_check" CHECK ("startsAt" <= "endsAt" AND ("closedAt" IS NULL) = ("closedById" IS NULL));
ALTER TABLE "PilotJournalLine" ADD CONSTRAINT "pilot_exactly_one_side" CHECK (("debitMinor" > 0 AND "creditMinor" = 0 OR "creditMinor" > 0 AND "debitMinor" = 0) AND "position" BETWEEN 1 AND 24);
CREATE UNIQUE INDEX "pilot_one_active_reversal" ON "PilotJournal" ("organizationId","reversalOfId")
  WHERE "reversalOfId" IS NOT NULL AND "status" <> 'REJECTED';

CREATE FUNCTION pilot_guard_journal() RETURNS trigger LANGUAGE plpgsql AS $$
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
    (OLD.status = 'APPROVED' AND NEW.status = 'POSTED')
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

CREATE TRIGGER pilot_journal_guard BEFORE INSERT OR UPDATE OR DELETE ON "PilotJournal"
  FOR EACH ROW EXECUTE FUNCTION pilot_guard_journal();

CREATE FUNCTION pilot_guard_lines() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  journal_id uuid;
  tenant_id uuid;
  current_status "PilotJournalStatus";
BEGIN
  IF TG_OP = 'INSERT' THEN
    journal_id := NEW."journalId"; tenant_id := NEW."organizationId";
  ELSE
    journal_id := OLD."journalId"; tenant_id := OLD."organizationId";
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW."journalId", NEW."organizationId") IS DISTINCT FROM (journal_id, tenant_id) THEN
    RAISE EXCEPTION 'Journal line scope is immutable' USING ERRCODE = '23514';
  END IF;
  SELECT status INTO current_status FROM "PilotJournal" WHERE id=journal_id AND "organizationId"=tenant_id FOR UPDATE;
  IF current_status IS NULL OR current_status NOT IN ('DRAFT','REJECTED') THEN
    RAISE EXCEPTION 'Journal lines can only change while in draft or rejected' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER pilot_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON "PilotJournalLine"
  FOR EACH ROW EXECUTE FUNCTION pilot_guard_lines();

CREATE FUNCTION pilot_retain_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL
     AND EXISTS (SELECT 1 FROM "PilotJournal" j WHERE j."organizationId"=OLD."organizationId" AND j."documentId"=OLD.id) THEN
    RAISE EXCEPTION 'A linked accounting document must be retained' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER pilot_document_retention BEFORE UPDATE OF "deletedAt" ON "CompanyDocument"
  FOR EACH ROW EXECUTE FUNCTION pilot_retain_document();
