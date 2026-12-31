-- Finance can agree to a withdrawal before the money is sent.
ALTER TABLE "WithdrawalRequest" ADD COLUMN "approvedBy" TEXT, ADD COLUMN "approvedAt" TIMESTAMP(3);
