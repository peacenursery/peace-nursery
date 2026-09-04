-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "inventoryStatus" TEXT NOT NULL DEFAULT 'RELEASED';

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "fulfilmentLocationId" TEXT;
