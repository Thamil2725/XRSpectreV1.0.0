/*
  Warnings:

  - You are about to drop the `MentorPayout` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "MentorPayout" DROP CONSTRAINT "MentorPayout_mentorId_fkey";

-- DropTable
DROP TABLE "MentorPayout";
