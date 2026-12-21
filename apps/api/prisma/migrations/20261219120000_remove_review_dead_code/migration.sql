-- Review is approve/reject only: drop the unused conversation table,
-- the review comment column, and the never-set CHANGES_REQUESTED status.

-- DropTable
DROP TABLE "TestReviewMessage";

-- AlterTable
ALTER TABLE "Test" DROP COLUMN "reviewComment";

-- AlterEnum: recreate TestStatus without CHANGES_REQUESTED (no rows use it).
ALTER TABLE "Test" ALTER COLUMN "status" DROP DEFAULT;
CREATE TYPE "TestStatus_new" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'REJECTED', 'SCHEDULED', 'COMPLETED');
ALTER TABLE "Test" ALTER COLUMN "status" TYPE "TestStatus_new" USING ("status"::text::"TestStatus_new");
DROP TYPE "TestStatus";
ALTER TYPE "TestStatus_new" RENAME TO "TestStatus";
ALTER TABLE "Test" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
