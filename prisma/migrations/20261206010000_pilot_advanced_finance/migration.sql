CREATE TABLE "PilotFinanceBook" (
    "organizationId" UUID NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "book" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PilotFinanceBook_pkey" PRIMARY KEY ("organizationId"),
    CONSTRAINT "PilotFinanceBook_pilot_fkey" FOREIGN KEY ("organizationId") REFERENCES "PilotBook"("organizationId") ON DELETE RESTRICT ON UPDATE CASCADE
);
