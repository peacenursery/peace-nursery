-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "chargeCommissionGst" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "chargeGatewayFee" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "chargeTcs" BOOLEAN NOT NULL DEFAULT true;

