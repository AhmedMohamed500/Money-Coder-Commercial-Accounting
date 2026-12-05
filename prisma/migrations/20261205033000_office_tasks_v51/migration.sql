ALTER TABLE "PilotCommercialReviewTask"
  ADD COLUMN "status" VARCHAR(24) NOT NULL DEFAULT 'NEW',
  ADD COLUMN "priority" VARCHAR(8) NOT NULL DEFAULT 'NORMAL',
  ADD COLUMN "assigneeId" UUID,
  ADD COLUMN "dueAt" DATE,
  ADD COLUMN "description" VARCHAR(240),
  ADD COLUMN "resolution" VARCHAR(600),
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
UPDATE "PilotCommercialReviewTask" SET "status" = 'RESOLVED' WHERE "done";
ALTER TABLE "PilotCommercialReviewTask"
  ADD CONSTRAINT "PilotCommercialReviewTask_status_check" CHECK ("status" IN ('NEW','ASSIGNED','UNDER_REVIEW','CORRECTION_REQUIRED','RESOLVED')),
  ADD CONSTRAINT "PilotCommercialReviewTask_priority_check" CHECK ("priority" IN ('LOW','NORMAL','HIGH')),
  ADD CONSTRAINT "PilotCommercialReviewTask_done_check" CHECK ("done" = ("status" = 'RESOLVED') AND "version" >= 0);
