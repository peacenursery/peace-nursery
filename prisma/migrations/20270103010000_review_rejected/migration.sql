-- A rejected review used to stay in the waiting list: nothing recorded the decision.
ALTER TABLE "Review" ADD COLUMN "rejectedAt" TIMESTAMP(3);
