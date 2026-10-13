-- FCM registration tokens -> standard Web Push subscriptions (lib/push.ts).
-- FCM tokens cannot be converted into Push API subscriptions, and push only
-- ever ran in dry-run mode, so existing rows are dropped; customers re-opt-in.
DELETE FROM "PushSubscription";

-- DropIndex
DROP INDEX "PushSubscription_token_key";

-- AlterTable
ALTER TABLE "PushSubscription" DROP COLUMN "token",
ADD COLUMN     "auth" TEXT NOT NULL,
ADD COLUMN     "endpoint" TEXT NOT NULL,
ADD COLUMN     "p256dh" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
