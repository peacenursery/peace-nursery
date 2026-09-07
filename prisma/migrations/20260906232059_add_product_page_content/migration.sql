-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "buyingReasons" TEXT[],
ADD COLUMN     "careTips" TEXT[],
ADD COLUMN     "faqs" JSONB NOT NULL DEFAULT '[]';
