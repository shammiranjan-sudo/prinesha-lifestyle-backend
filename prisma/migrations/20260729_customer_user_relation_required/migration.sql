-- Enforce direct user ownership for Customer
ALTER TABLE "Customer"
ALTER COLUMN "userId" SET NOT NULL;
