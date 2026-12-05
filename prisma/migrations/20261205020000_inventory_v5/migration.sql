-- Add an empty inventory subledger to existing commercial books on first use.
CREATE TABLE "PilotInventoryBook" (
  "organizationId" UUID PRIMARY KEY REFERENCES "PilotCommercialBook"("organizationId") ON DELETE RESTRICT,
  "catalog" JSONB NOT NULL CHECK (jsonb_typeof("catalog") = 'object'),
  "orderActors" JSONB NOT NULL CHECK (jsonb_typeof("orderActors") = 'object')
);

CREATE TABLE "PilotStockEvent" (
  "organizationId" UUID NOT NULL REFERENCES "PilotInventoryBook"("organizationId") ON DELETE RESTRICT,
  "id" UUID NOT NULL,
  "sequence" INTEGER NOT NULL CHECK ("sequence" > 0),
  "date" DATE NOT NULL,
  "commercialId" UUID,
  "evidence" JSONB NOT NULL,
  PRIMARY KEY ("organizationId", "id"),
  UNIQUE ("organizationId", "sequence"),
  UNIQUE ("organizationId", "commercialId"),
  FOREIGN KEY ("organizationId", "commercialId") REFERENCES "PilotCommercialDocument"("organizationId", "id") ON DELETE RESTRICT,
  CHECK ("commercialId" IS NULL OR "commercialId" = "id"),
  CHECK ((("evidence"->>'id') = "id"::text AND ("evidence"->>'date') = "date"::text) IS TRUE)
);

CREATE FUNCTION pilot_stock_event_guard() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Posted inventory evidence is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW."commercialId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "PilotCommercialDocument" d JOIN "PilotJournal" j
    ON j."organizationId" = d."organizationId" AND j."id" = d."journalId"
    WHERE d."organizationId" = NEW."organizationId" AND d."id" = NEW."commercialId"
      AND j."status" = 'POSTED' AND j."date" = NEW."date" AND j."id"::text = NEW."evidence"->>'journalId'
  ) THEN
    RAISE EXCEPTION 'Stock journal must already be posted in the same transaction' USING ERRCODE = '23514';
  END IF;
  IF NEW."commercialId" IS NULL AND NOT EXISTS (
    SELECT 1 FROM "PilotInventoryBook" b, jsonb_array_elements(b."catalog"->'orders') q
    WHERE b."organizationId" = NEW."organizationId" AND q->>'id' = NEW."id"::text AND q->>'status' = 'POSTED'
  ) THEN
    RAISE EXCEPTION 'Stock order must already be posted in the same transaction' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER pilot_stock_event_guard BEFORE INSERT OR UPDATE OR DELETE ON "PilotStockEvent"
FOR EACH ROW EXECUTE FUNCTION pilot_stock_event_guard();

CREATE FUNCTION pilot_require_stock_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."status" = 'POSTED' AND EXISTS (
    SELECT 1 FROM "PilotCommercialDocument" d
    WHERE d."organizationId" = NEW."organizationId" AND d."journalId" = NEW."id"
      AND d."taxDetails" ? 'stock' AND NOT EXISTS (
        SELECT 1 FROM "PilotStockEvent" e WHERE e."organizationId" = d."organizationId" AND e."commercialId" = d."id"
      )
  ) THEN
    RAISE EXCEPTION 'Posted stock journal requires a matching inventory event' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER pilot_require_stock_event AFTER INSERT OR UPDATE ON "PilotJournal"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION pilot_require_stock_event();
