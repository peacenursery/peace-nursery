-- Team invites go to a +91 mobile (the number someone signs in with), not an
-- email. Email invites can't be taken up by phone, so they are dropped; an
-- accepted one already made its membership.
DELETE FROM "OutletInvite";
ALTER TABLE "OutletInvite" RENAME COLUMN "email" TO "phone";
ALTER INDEX "OutletInvite_outletId_email_key" RENAME TO "OutletInvite_outletId_phone_key";
ALTER INDEX "OutletInvite_email_idx" RENAME TO "OutletInvite_phone_idx";
