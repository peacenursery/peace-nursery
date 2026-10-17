-- CreateTable
CREATE TABLE "OutletInvite" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "invitedBy" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutletInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OutletInvite_email_idx" ON "OutletInvite"("email");

-- CreateIndex
CREATE UNIQUE INDEX "OutletInvite_outletId_email_key" ON "OutletInvite"("outletId", "email");

-- AddForeignKey
ALTER TABLE "OutletInvite" ADD CONSTRAINT "OutletInvite_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutletInvite" ADD CONSTRAINT "OutletInvite_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

