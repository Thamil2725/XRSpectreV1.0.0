-- CreateEnum
CREATE TYPE "TestAccessLevel" AS ENUM ('VIEW', 'EDIT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lastSeenAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "TestShare" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessLevel" "TestAccessLevel" NOT NULL DEFAULT 'VIEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TestShare_userId_idx" ON "TestShare"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TestShare_testId_userId_key" ON "TestShare"("testId", "userId");

-- AddForeignKey
ALTER TABLE "TestShare" ADD CONSTRAINT "TestShare_testId_fkey" FOREIGN KEY ("testId") REFERENCES "Test"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestShare" ADD CONSTRAINT "TestShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
