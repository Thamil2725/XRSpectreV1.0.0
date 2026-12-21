-- CreateTable
CREATE TABLE "FinanceRecordDepartment" (
    "financeRecordId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,

    CONSTRAINT "FinanceRecordDepartment_pkey" PRIMARY KEY ("financeRecordId","departmentId")
);

-- CreateTable
CREATE TABLE "FinanceRecordBatch" (
    "financeRecordId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,

    CONSTRAINT "FinanceRecordBatch_pkey" PRIMARY KEY ("financeRecordId","batchId")
);

-- AddForeignKey
ALTER TABLE "FinanceRecordDepartment" ADD CONSTRAINT "FinanceRecordDepartment_financeRecordId_fkey" FOREIGN KEY ("financeRecordId") REFERENCES "FinanceRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceRecordDepartment" ADD CONSTRAINT "FinanceRecordDepartment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceRecordBatch" ADD CONSTRAINT "FinanceRecordBatch_financeRecordId_fkey" FOREIGN KEY ("financeRecordId") REFERENCES "FinanceRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceRecordBatch" ADD CONSTRAINT "FinanceRecordBatch_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: existing single department/batch picks become one-element scopes.
INSERT INTO "FinanceRecordDepartment" ("financeRecordId", "departmentId")
SELECT "id", "departmentId" FROM "FinanceRecord" WHERE "departmentId" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO "FinanceRecordBatch" ("financeRecordId", "batchId")
SELECT "id", "batchId" FROM "FinanceRecord" WHERE "batchId" IS NOT NULL
ON CONFLICT DO NOTHING;
