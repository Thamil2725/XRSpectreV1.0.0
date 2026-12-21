-- AlterTable
ALTER TABLE "Test" ADD COLUMN     "smartBatchId" TEXT;

-- AddForeignKey
ALTER TABLE "Test" ADD CONSTRAINT "Test_smartBatchId_fkey" FOREIGN KEY ("smartBatchId") REFERENCES "SmartBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
