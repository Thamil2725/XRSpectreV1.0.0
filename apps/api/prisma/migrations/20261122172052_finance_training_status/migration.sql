-- CreateEnum
CREATE TYPE "TrainingStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "FinanceRecord" ADD COLUMN     "testId" TEXT,
ADD COLUMN     "trainingStatus" "TrainingStatus" NOT NULL DEFAULT 'SCHEDULED';
