-- CreateTable
CREATE TABLE "_DepartmentToMentorContract" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_DepartmentToMentorContract_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_BatchToMentorContract" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_BatchToMentorContract_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_DepartmentToMentorContract_B_index" ON "_DepartmentToMentorContract"("B");

-- CreateIndex
CREATE INDEX "_BatchToMentorContract_B_index" ON "_BatchToMentorContract"("B");

-- AddForeignKey
ALTER TABLE "_DepartmentToMentorContract" ADD CONSTRAINT "_DepartmentToMentorContract_A_fkey" FOREIGN KEY ("A") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DepartmentToMentorContract" ADD CONSTRAINT "_DepartmentToMentorContract_B_fkey" FOREIGN KEY ("B") REFERENCES "MentorContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BatchToMentorContract" ADD CONSTRAINT "_BatchToMentorContract_A_fkey" FOREIGN KEY ("A") REFERENCES "Batch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BatchToMentorContract" ADD CONSTRAINT "_BatchToMentorContract_B_fkey" FOREIGN KEY ("B") REFERENCES "MentorContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;
