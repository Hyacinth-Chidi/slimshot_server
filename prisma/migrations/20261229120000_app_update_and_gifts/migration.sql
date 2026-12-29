-- The app's update screen, controlled from the dashboard, and credits added as a gift.
-- Additive: nothing that exists changes, and nothing is shown until the owner turns it on.

-- AlterTable
ALTER TABLE "Device" ADD COLUMN     "appBuild" INTEGER;

-- CreateTable
CREATE TABLE "CreditGift" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3),

    CONSTRAINT "CreditGift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppUpdate" (
    "id" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'off',
    "version" TEXT NOT NULL,
    "build" INTEGER NOT NULL,
    "notes" TEXT[],
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppUpdate_pkey" PRIMARY KEY ("id")
);

-- The three things the update screen can be; nothing else.
ALTER TABLE "AppUpdate" ADD CONSTRAINT "AppUpdate_mode_allowed" CHECK ("mode" IN ('off', 'optional', 'required'));

-- A gift is always something given.
ALTER TABLE "CreditGift" ADD CONSTRAINT "CreditGift_amount_positive" CHECK ("amount" > 0);

-- CreateIndex
CREATE UNIQUE INDEX "CreditGift_transactionId_key" ON "CreditGift"("transactionId");

-- CreateIndex
CREATE INDEX "CreditGift_userId_seenAt_idx" ON "CreditGift"("userId", "seenAt");

-- AddForeignKey
ALTER TABLE "CreditGift" ADD CONSTRAINT "CreditGift_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditGift" ADD CONSTRAINT "CreditGift_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "CreditTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
