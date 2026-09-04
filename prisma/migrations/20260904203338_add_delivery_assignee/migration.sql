-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveryAssignedAt" TIMESTAMP(3),
ADD COLUMN     "deliveryAssignee" TEXT,
ADD COLUMN     "deliveryAssigneePhone" TEXT,
ADD COLUMN     "deliveryNotes" TEXT;
