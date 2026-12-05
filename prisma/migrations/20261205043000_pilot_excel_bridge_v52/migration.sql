CREATE TABLE "PilotImportBatch" (
  "organizationId" UUID NOT NULL REFERENCES "PilotCommercialBook"("organizationId") ON DELETE RESTRICT,
  "id" UUID NOT NULL,
  "fingerprint" VARCHAR(64) NOT NULL CHECK ("fingerprint" ~ '^[a-f0-9]{64}$'),
  "authorId" UUID NOT NULL,
  "reviewerId" UUID,
  "committerId" UUID,
  "status" VARCHAR(12) NOT NULL DEFAULT 'STAGED' CHECK ("status" IN ('STAGED','APPROVED','COMMITTED','REJECTED')),
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "payload" JSONB NOT NULL,
  "summary" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "committedAt" TIMESTAMP(3),
  PRIMARY KEY ("organizationId", "id"),
  UNIQUE ("organizationId", "fingerprint"),
  CHECK ("reviewerId" IS NULL OR "reviewerId" <> "authorId"),
  CHECK (("status" = 'COMMITTED') = ("committedAt" IS NOT NULL))
);
CREATE INDEX "PilotImportBatch_organizationId_createdAt_idx" ON "PilotImportBatch"("organizationId", "createdAt");
