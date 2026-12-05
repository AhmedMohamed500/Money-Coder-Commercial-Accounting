ALTER TABLE "PilotJournalLine" DROP CONSTRAINT "pilot_exactly_one_side";
ALTER TABLE "PilotJournalLine" ADD CONSTRAINT "pilot_exactly_one_side"
  CHECK (("debitMinor" > 0 AND "creditMinor" = 0 OR "creditMinor" > 0 AND "debitMinor" = 0) AND "position" BETWEEN 1 AND 256);

CREATE OR REPLACE FUNCTION pilot_stock_event_guard() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Posted inventory evidence is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW."commercialId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "PilotCommercialDocument" d JOIN "PilotJournal" j
    ON j."organizationId" = d."organizationId" AND j."id" = d."journalId"
    WHERE d."organizationId" = NEW."organizationId" AND d."id" = NEW."commercialId"
      AND j."status" = 'POSTED' AND j."date" = NEW."date" AND j."id"::text = NEW."evidence"->>'journalId'
      AND ((d."taxDetails" ? 'stock' AND d.id = NEW.id) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(d."taxDetails"->'group'->'rows', d."taxDetails"->'operation'->'rows')) row
        WHERE row->'event'->>'id' = NEW.id::text
        AND row->'event'->'plan' = NEW."evidence" - ARRAY['id', 'groupId', 'journalId', 'postedAt', 'originalId']
      ))
  ) THEN
    RAISE EXCEPTION 'Stock evidence must match a posted commercial journal' USING ERRCODE = '23514';
  END IF;
  IF NEW."commercialId" IS NULL AND NOT EXISTS (
    SELECT 1 FROM "PilotInventoryBook" b, jsonb_array_elements(b."catalog"->'orders') q
    WHERE b."organizationId" = NEW."organizationId" AND q->>'status' = 'POSTED'
      AND (q->>'id' = NEW.id::text OR (q->>'id' = NEW."evidence"->>'groupId' AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(q->'group'->'rows') row WHERE row->'event'->>'id' = NEW.id::text
        AND row->'event'->'plan' = NEW."evidence" - ARRAY['id', 'groupId', 'postedAt', 'originalId']
      )))
  ) THEN
    RAISE EXCEPTION 'Stock evidence must match a posted stock order' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION pilot_require_stock_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."status" = 'POSTED' AND EXISTS (
    SELECT 1 FROM "PilotCommercialDocument" d
    WHERE d."organizationId" = NEW."organizationId" AND d."journalId" = NEW."id" AND (
      (d."taxDetails" ? 'stock' AND NOT EXISTS (
        SELECT 1 FROM "PilotStockEvent" e WHERE e."organizationId" = d."organizationId" AND e."commercialId" = d."id"
      )) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(d."taxDetails"->'group'->'rows', d."taxDetails"->'operation'->'rows')) row
        WHERE row ? 'event' AND NOT EXISTS (
          SELECT 1 FROM "PilotStockEvent" e WHERE e."organizationId" = d."organizationId" AND e."commercialId" = d."id"
            AND e.id::text = row->'event'->>'id'
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Posted stock journal requires every signed movement' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
