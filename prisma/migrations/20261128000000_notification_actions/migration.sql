-- Quick-action buttons on a notification: [{ "label": ..., "href": "/..." }].
ALTER TABLE "Notification" ADD COLUMN "actions" JSONB;
