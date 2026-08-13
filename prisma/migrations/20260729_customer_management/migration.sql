-- CreateEnum
CREATE TYPE "CustomerAddressType" AS ENUM ('HOME', 'WORK', 'OTHER');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY');

-- AlterTable
ALTER TABLE "Customer"
ADD COLUMN "firstName" TEXT,
ADD COLUMN "lastName" TEXT,
ADD COLUMN "dateOfBirth" TIMESTAMP(3),
ADD COLUMN "gender" "Gender",
ADD COLUMN "profileImageUrl" TEXT;

-- AlterTable
ALTER TABLE "Address"
ADD COLUMN "addressType" "CustomerAddressType" NOT NULL DEFAULT 'HOME',
ADD COLUMN "fullName" TEXT NOT NULL DEFAULT '',
ADD COLUMN "phone" TEXT NOT NULL DEFAULT '',
ADD COLUMN "landmark" TEXT,
ADD COLUMN "isDefaultShipping" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "isDefaultBilling" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Address_customerId_isDefaultShipping_idx" ON "Address"("customerId", "isDefaultShipping");

-- CreateIndex
CREATE INDEX "Address_customerId_isDefaultBilling_idx" ON "Address"("customerId", "isDefaultBilling");
