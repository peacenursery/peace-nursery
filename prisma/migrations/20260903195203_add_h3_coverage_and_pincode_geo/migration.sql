-- AlterTable
ALTER TABLE "ServiceZone" ADD COLUMN     "centerLat" DOUBLE PRECISION,
ADD COLUMN     "centerLng" DOUBLE PRECISION,
ADD COLUMN     "h3Cells" TEXT[],
ADD COLUMN     "h3Resolution" INTEGER NOT NULL DEFAULT 8,
ADD COLUMN     "standardEtaDaysMax" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN     "standardEtaDaysMin" INTEGER NOT NULL DEFAULT 2;

-- CreateTable
CREATE TABLE "PincodeGeo" (
    "pincode" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "h3Cell" TEXT NOT NULL,
    "city" TEXT,
    "state" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PincodeGeo_pkey" PRIMARY KEY ("pincode")
);

-- CreateIndex
CREATE INDEX "PincodeGeo_h3Cell_idx" ON "PincodeGeo"("h3Cell");
