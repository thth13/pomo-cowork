ALTER TABLE "announcement_receipts" ADD COLUMN "createdAt" TIMESTAMP(3);
ALTER TABLE "announcement_receipts" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "announcement_receipts_action_createdAt_idx" ON "announcement_receipts"("action", "createdAt");
