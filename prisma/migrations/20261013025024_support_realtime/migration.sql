/*
  Warnings:

  - You are about to drop the column `channelId` on the `SupportTicket` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "SupportTicket_channelId_key";

-- AlterTable
ALTER TABLE "SupportTicket" DROP COLUMN "channelId";

-- Supabase Realtime: a signed-in user may join only their own private
-- support channel, `support:<their auth uid>` (see lib/realtime.ts). The
-- server broadcasts with the secret key, which bypasses RLS.
--
-- Guarded because the `realtime` and `auth` schemas exist only on Supabase,
-- not in Prisma's shadow database; there this block is a no-op.
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE $policy$
      CREATE POLICY "support: join own channel"
      ON realtime.messages
      FOR SELECT
      TO authenticated
      USING (
        realtime.messages.extension = 'broadcast'
        AND realtime.topic() = 'support:' || auth.uid()::text
      )
    $policy$;
  END IF;
END
$$;
