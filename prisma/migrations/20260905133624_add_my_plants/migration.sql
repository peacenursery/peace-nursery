-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "wateringIntervalDays" INTEGER;

-- CreateTable
CREATE TABLE "UserPlant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT,
    "nickname" TEXT,
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "wateringIntervalDays" INTEGER,
    "lastWateredAt" TIMESTAMP(3),
    "nextWaterAt" TIMESTAMP(3),
    "notes" TEXT,
    "imageKey" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPlant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlantCareLog" (
    "id" TEXT NOT NULL,
    "userPlantId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlantCareLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserPlant_userId_isArchived_idx" ON "UserPlant"("userId", "isArchived");

-- CreateIndex
CREATE INDEX "UserPlant_isArchived_nextWaterAt_idx" ON "UserPlant"("isArchived", "nextWaterAt");

-- CreateIndex
CREATE INDEX "PlantCareLog_userPlantId_createdAt_idx" ON "PlantCareLog"("userPlantId", "createdAt");

-- AddForeignKey
ALTER TABLE "UserPlant" ADD CONSTRAINT "UserPlant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPlant" ADD CONSTRAINT "UserPlant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlantCareLog" ADD CONSTRAINT "PlantCareLog_userPlantId_fkey" FOREIGN KEY ("userPlantId") REFERENCES "UserPlant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
