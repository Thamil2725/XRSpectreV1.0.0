-- CreateTable
CREATE TABLE "MentorPayout" (
    "id" TEXT NOT NULL,
    "mentorId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "sessionsCount" INTEGER NOT NULL DEFAULT 0,
    "hours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ratePerSession" INTEGER,
    "ratePerHour" DOUBLE PRECISION,
    "amount" INTEGER NOT NULL,
    "status" "FinanceStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "paidById" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MentorPayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MentorPayout_mentorId_idx" ON "MentorPayout"("mentorId");

-- CreateIndex
CREATE INDEX "MentorPayout_status_idx" ON "MentorPayout"("status");

-- AddForeignKey
ALTER TABLE "MentorPayout" ADD CONSTRAINT "MentorPayout_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "Mentor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
