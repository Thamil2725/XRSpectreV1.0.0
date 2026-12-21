-- DropForeignKey
ALTER TABLE "Mentor" DROP CONSTRAINT "Mentor_institutionId_fkey";

-- AlterTable
ALTER TABLE "Mentor" ALTER COLUMN "institutionId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Mentor" ADD CONSTRAINT "Mentor_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE SET NULL ON UPDATE CASCADE;
