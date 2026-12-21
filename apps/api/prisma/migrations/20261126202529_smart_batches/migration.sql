-- CreateTable
CREATE TABLE "SmartBatch" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SmartBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_DepartmentToSmartBatch" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_DepartmentToSmartBatch_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_BatchToSmartBatch" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_BatchToSmartBatch_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "SmartBatch_institutionId_idx" ON "SmartBatch"("institutionId");

-- CreateIndex
CREATE UNIQUE INDEX "SmartBatch_institutionId_name_key" ON "SmartBatch"("institutionId", "name");

-- CreateIndex
CREATE INDEX "_DepartmentToSmartBatch_B_index" ON "_DepartmentToSmartBatch"("B");

-- CreateIndex
CREATE INDEX "_BatchToSmartBatch_B_index" ON "_BatchToSmartBatch"("B");

-- AddForeignKey
ALTER TABLE "SmartBatch" ADD CONSTRAINT "SmartBatch_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DepartmentToSmartBatch" ADD CONSTRAINT "_DepartmentToSmartBatch_A_fkey" FOREIGN KEY ("A") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DepartmentToSmartBatch" ADD CONSTRAINT "_DepartmentToSmartBatch_B_fkey" FOREIGN KEY ("B") REFERENCES "SmartBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BatchToSmartBatch" ADD CONSTRAINT "_BatchToSmartBatch_A_fkey" FOREIGN KEY ("A") REFERENCES "Batch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BatchToSmartBatch" ADD CONSTRAINT "_BatchToSmartBatch_B_fkey" FOREIGN KEY ("B") REFERENCES "SmartBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
