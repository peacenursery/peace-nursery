-- CreateTable
CREATE TABLE "PhoneOtpIntercept" (
    "phone" TEXT NOT NULL,
    "otp" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhoneOtpIntercept_pkey" PRIMARY KEY ("phone")
);
