-- CreateTable
CREATE TABLE "MentorContract" (
    "id" TEXT NOT NULL,
    "mentorId" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MentorContract_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MentorContract_mentorId_idx" ON "MentorContract"("mentorId");

-- CreateIndex
CREATE INDEX "MentorContract_institutionId_idx" ON "MentorContract"("institutionId");

-- AddForeignKey
ALTER TABLE "MentorContract" ADD CONSTRAINT "MentorContract_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "Mentor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MentorContract" ADD CONSTRAINT "MentorContract_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
