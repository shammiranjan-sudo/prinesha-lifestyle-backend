-- AlterTable
ALTER TABLE "Customer"
ADD COLUMN "userId" UUID;

-- Backfill direct ownership from existing unique email linkage.
UPDATE "Customer" c
SET "userId" = u."id"
FROM "User" u
WHERE c."email" = u."email"
  AND c."userId" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Customer_userId_key" ON "Customer"("userId");

-- CreateIndex
CREATE INDEX "Customer_userId_idx" ON "Customer"("userId");

-- AddForeignKey
ALTER TABLE "Customer"
ADD CONSTRAINT "Customer_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
