-- Link a finance record to the smart batch it was created from, so the UI
-- can show every department/batch of that shortcut.
ALTER TABLE "FinanceRecord" ADD COLUMN "smartBatchId" TEXT;

CREATE INDEX "FinanceRecord_smartBatchId_idx" ON "FinanceRecord"("smartBatchId");

ALTER TABLE "FinanceRecord" ADD CONSTRAINT "FinanceRecord_smartBatchId_fkey" FOREIGN KEY ("smartBatchId") REFERENCES "SmartBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
