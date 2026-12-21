import { prisma } from '../config/prisma.js';
import { HttpError } from '../middleware/errorHandler.js';

// Lifecycle rules for tests, shared by the admin and mentor endpoints.
//
//   Admin tests:   DRAFT ──schedule──▶ SCHEDULED
//   Mentor tests:  DRAFT ──submit──▶ PENDING_REVIEW ──approve──▶ SCHEDULED
//                                          └────reject────▶ REJECTED
//
// Students only ever see published tests (SCHEDULED / COMPLETED), so these
// checks make sure a mentor's test reaches students only in the exact
// version an admin approved.

const PUBLISHED_STATUSES = new Set(['SCHEDULED', 'COMPLETED']);
const SUBMITTABLE_STATUSES = new Set(['DRAFT', 'REJECTED', 'SCHEDULED']);

const isMentor = (user) => user.role === 'MENTOR';
const MINUTE_MS = 60 * 1000;
// Times come back from the date pickers to the minute.
const sameMinute = (a, b) => Math.floor(a.getTime() / MINUTE_MS) === Math.floor(b.getTime() / MINUTE_MS);

export function isPublished(test) {
  return PUBLISHED_STATUSES.has(test.status);
}

// What the test lists show: the review states as they are, published tests
// by where "now" falls in their window.
export function computeDisplayStatus(test, now = new Date()) {
  if (!isPublished(test)) return test.status;
  if (test.status === 'COMPLETED' || now > test.endTime) return 'ENDED';
  if (now < test.startTime) return 'SCHEDULED';
  return 'ACTIVE';
}

// A test is live once its window has opened or anyone has attempted it. A
// reopened test can have a future window and attempts from its first run.
async function isLive(test) {
  if (isPublished(test) && test.startTime <= new Date()) return true;
  const attempts = await prisma.testAttempt.count({ where: { testId: test.id } });
  return attempts > 0;
}

/**
 * Checks that `user` may change the content (questions or audience) of
 * `test` and returns the fields to write on the test along with the change.
 *
 * - Before approval, a mentor changing a test that is awaiting review or
 *   was rejected sends it back to DRAFT, so it has to be reviewed again
 *   before students see the new version.
 * - Once a test is published, its mentor owner has the same rights as an
 *   admin: questions may be added, but existing questions are fixed
 *   because students may already have seen them
 *   (`changesExistingQuestions`), and no re-review is triggered.
 */
export async function checkContentChange(test, user, { changesExistingQuestions = false } = {}) {
  if (isMentor(user) && !isPublished(test)) {
    if (await isLive(test)) {
      throw new HttpError(400, 'This test has already started, so its content can no longer be changed.');
    }
    return test.status === 'DRAFT' ? {} : { status: 'DRAFT', submittedAt: null };
  }
  if (changesExistingQuestions && isPublished(test)) {
    throw new HttpError(400, 'Questions on a published test cannot be changed or removed. Only new questions can be added.');
  }
  return {};
}

/**
 * Admins publish a test by scheduling it. Mentors publish only through
 * review; once approved, a mentor owner may schedule-settings changes
 * (window and proctoring) exactly like an admin.
 */
export function checkSchedule(test, user, schedule) {
  if (!isMentor(user)) return;
  if (!isPublished(test)) {
    throw new HttpError(403, 'Submit this test for review. It is published once an admin approves it.');
  }
}

/**
 * Once a published test has started its window can only be extended:
 * moving the start or pulling the end in would cut off students who are
 * mid-test. Returns the window to save (a started test keeps its exact
 * start time).
 */
export function checkWindowChange(test, { startTime, endTime }, now = new Date()) {
  if (!isPublished(test) || test.startTime > now) return { startTime, endTime };
  if (!sameMinute(startTime, test.startTime)) {
    throw new HttpError(400, 'This test has already started, so its start time can no longer be changed.');
  }
  if (endTime < test.endTime && !sameMinute(endTime, test.endTime)) {
    throw new HttpError(400, 'A test that has started can only be extended. Choose an end time after the current one.');
  }
  return { startTime: test.startTime, endTime };
}

export function checkReopen(test) {
  if (!isPublished(test)) throw new HttpError(400, 'Only published tests can be reopened.');
}

export async function checkSubmitForReview(test) {
  if (test.status === 'PENDING_REVIEW') throw new HttpError(400, 'This test is already awaiting review.');
  if (!SUBMITTABLE_STATUSES.has(test.status)) {
    throw new HttpError(400, 'Only draft, rejected or approved tests can be submitted for review.');
  }
  if (await isLive(test)) {
    throw new HttpError(400, 'This test has already started, so it can no longer be sent for review.');
  }
}
