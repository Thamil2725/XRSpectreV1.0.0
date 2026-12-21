-- CreateTable
CREATE TABLE "TestReviewMessage" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'COMMENT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestReviewMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TestReviewMessage_testId_idx" ON "TestReviewMessage"("testId");

-- CreateIndex
CREATE INDEX "TestReviewMessage_createdAt_idx" ON "TestReviewMessage"("createdAt");

-- AddForeignKey
ALTER TABLE "TestReviewMessage" ADD CONSTRAINT "TestReviewMessage_testId_fkey" FOREIGN KEY ("testId") REFERENCES "Test"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestReviewMessage" ADD CONSTRAINT "TestReviewMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
