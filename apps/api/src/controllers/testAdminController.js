import { prisma } from '../config/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { assertTestAccess } from '../domain/testAccess.js';
import { loadMentorScope } from '../domain/mentorScope.js';
import { questionCreateData, questionUpdateData } from '../domain/questionData.js';
import { sendTestAnalysis } from '../services/reports/testAnalysisReport.js';
import {
  checkContentChange,
  checkReopen,
  checkSchedule,
  checkSubmitForReview,
  checkWindowChange,
  computeDisplayStatus,
} from '../domain/testPolicy.js';
import {
  createTestSchema,
  questionCreateSchema,
  questionUpdateSchema,
  reopenTestSchema,
  scheduleTestSchema,
  testShareSchema,
  testShareUpdateSchema,
  updateAudienceSchema,
} from '../domain/testValidation.js';

const MINUTE_MS = 60 * 1000;

// Relations serializeTestDetails() needs.
const TEST_DETAILS_INCLUDE = {
  institutionLinks: { include: { institution: true } },
  departmentLinks: { include: { department: true } },
  batchLinks: { include: { batch: true } },
  smartBatch: { select: { name: true } },
  poolLinks: { include: { pool: true } },
};

// Question-source columns of a test that draws its questions from pools,
// and the values that switch a test back to its own questions.
function poolSelectionData(data) {
  return {
    questionsPerStudent: data.questionsPerStudent,
    selectedCategoryIds: data.selectedCategoryIds,
    selectedQuestionIds: data.selectedQuestionIds,
    questionsPerCategory: data.questionsPerCategory,
    poolLinks: { create: (data.selectedPoolIds ?? []).map((poolId) => ({ poolId })) },
  };
}
const MANUAL_SELECTION_DATA = {
  questionsPerStudent: 0,
  selectedCategoryIds: [],
  selectedQuestionIds: [],
  questionsPerCategory: [],
};

function audienceLinksData({ institutionIds, departmentIds, batchIds }) {
  return {
    ...(institutionIds ? { institutionLinks: { create: institutionIds.map((institutionId) => ({ institutionId })) } } : {}),
    departmentLinks: { create: departmentIds.map((departmentId) => ({ departmentId })) },
    batchLinks: { create: batchIds.map((batchId) => ({ batchId })) },
  };
}

// Mentors may only build tests for the audience assigned in their active contract.
async function assertAudienceAllowed(req, data) {
  if (req.user.role !== 'MENTOR') return;
  const scope = await loadMentorScope(req.user.mentorId);
  const allowed = (values, permitted) => values.every((v) => permitted.includes(v));
  const ok = data.institutionIds.length === 1
    && data.institutionIds[0] === scope.institutionId
    && allowed(data.departmentIds, scope.deptIds)
    && allowed(data.batchIds, scope.batchIds);
  if (!ok) {
    throw new HttpError(403, 'You can only select institutions, departments and batches assigned in your active contract.');
  }
}

// Runs a content change together with the status reset returned by
// checkContentChange(), in one transaction.
async function applyContentChange(testId, statusReset, change) {
  if (!statusReset.status) return change;
  const [result] = await prisma.$transaction([
    change,
    prisma.test.update({ where: { id: testId }, data: statusReset }),
  ]);
  return result;
}

// Validates a new access window. A start time in the past is only allowed
// when it is unchanged, e.g. when extending a test that is already running.
// The forms work at minute precision, hence the one-minute tolerance.
function parseWindow(schedule, test) {
  const startTime = new Date(schedule.startTime);
  const endTime = new Date(schedule.endTime);
  if (endTime <= startTime) throw new HttpError(400, 'End time must be after start time.');
  if (endTime.getTime() <= Date.now()) throw new HttpError(400, 'End time must be in the future.');
  const startUnchanged = test.status !== 'DRAFT'
    && Math.abs(startTime.getTime() - test.startTime.getTime()) < MINUTE_MS;
  if (!startUnchanged && startTime.getTime() < Date.now() - 5 * MINUTE_MS) {
    throw new HttpError(400, 'Start time cannot be more than 5 minutes in the past.');
  }
  return { startTime, endTime };
}

// The optional settings sent along with a schedule.
function scheduleSettings(schedule) {
  const settings = {};
  for (const field of ['durationMinutes', 'maxWarnings', 'securityEnabled']) {
    if (schedule[field] !== undefined) settings[field] = schedule[field];
  }
  return settings;
}

// Step 1 of the wizard: create the test shell with its title and audience.
// It stays a DRAFT, with placeholder times, until it is scheduled.
export const createTest = asyncHandler(async (req, res) => {
  const data = createTestSchema.parse(req.body);
  await assertAudienceAllowed(req, data);
  const isAdmin = req.user.role === 'ADMIN';
  const now = new Date();

  const test = await prisma.test.create({
    data: {
      title: data.title,
      adminId: isAdmin ? req.user.adminId : null,
      mentorId: isAdmin ? null : req.user.mentorId,
      startTime: now,
      endTime: now,
      smartBatchId: data.smartBatchId || null,
      ...(data.questionSource === 'pool' ? poolSelectionData(data) : {}),
      ...audienceLinksData(data),
    },
    include: TEST_DETAILS_INCLUDE,
  });

  res.status(201).json(serializeTestDetails(test));
});

// Step 2: add a question with its test cases. Students see the sample test
// cases; the others are only used for grading.
export const addQuestion = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  const data = questionCreateSchema.parse(req.body);

  const test = await assertTestAccess(testId, req.user, 'EDIT');
  const statusReset = await checkContentChange(test, req.user);

  const order = await prisma.question.count({ where: { testId } });
  const question = await applyContentChange(testId, statusReset, prisma.question.create({
    data: { testId, order, ...questionCreateData(data) },
    include: { testCases: true },
  }));

  res.status(201).json(question);
});

// Edit a question in place. Test cases, when sent, replace the existing ones.
export const updateQuestion = asyncHandler(async (req, res) => {
  const { testId, questionId } = req.params;
  const data = questionUpdateSchema.parse(req.body);

  const test = await assertTestAccess(testId, req.user, 'EDIT');
  const statusReset = await checkContentChange(test, req.user, { changesExistingQuestions: true });

  const existing = await prisma.question.findFirst({ where: { id: questionId, testId }, select: { id: true } });
  if (!existing) throw new HttpError(404, 'Question not found on this test.');

  const question = await applyContentChange(testId, statusReset, prisma.question.update({
    where: { id: questionId },
    data: questionUpdateData(data),
    include: { testCases: true },
  }));

  res.json(question);
});

export const removeQuestion = asyncHandler(async (req, res) => {
  const { testId, questionId } = req.params;

  const test = await assertTestAccess(testId, req.user, 'EDIT');
  const statusReset = await checkContentChange(test, req.user, { changesExistingQuestions: true });

  // Look the question up on THIS test: the id alone could belong to another test.
  const existing = await prisma.question.findFirst({ where: { id: questionId, testId }, select: { id: true } });
  if (!existing) throw new HttpError(404, 'Question not found on this test.');

  await applyContentChange(testId, statusReset, prisma.question.delete({ where: { id: questionId } }));
  res.status(204).send();
});

// Edit the audience (and optionally the title and question source) of a
// test; the audience links are replaced entirely. Admins may do this on a
// published test too: the response carries attemptCount so the UI can warn
// when students have already taken it.
export const updateAudience = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  const data = updateAudienceSchema.parse(req.body);

  await assertAudienceAllowed(req, data);
  const test = await assertTestAccess(testId, req.user, 'EDIT');
  const statusReset = await checkContentChange(test, req.user);

  const questionSourceData = {
    pool: () => poolSelectionData(data),
    manual: () => MANUAL_SELECTION_DATA,
  }[data.questionSource]?.() ?? {};

  const results = await prisma.$transaction([
    prisma.testInstitution.deleteMany({ where: { testId } }),
    prisma.testDepartment.deleteMany({ where: { testId } }),
    prisma.testBatch.deleteMany({ where: { testId } }),
    // Pool links are only replaced when a question source is sent.
    ...(data.questionSource ? [prisma.testPool.deleteMany({ where: { testId } })] : []),
    prisma.test.update({
      where: { id: testId },
      data: {
        ...(data.title ? { title: data.title } : {}),
        ...(data.smartBatchId !== undefined ? { smartBatchId: data.smartBatchId } : {}),
        ...questionSourceData,
        ...audienceLinksData(data),
        ...statusReset,
      },
      include: TEST_DETAILS_INCLUDE,
    }),
  ]);
  const updated = results.at(-1);
  const attemptCount = await prisma.testAttempt.count({ where: { testId } });

  res.json({ ...serializeTestDetails(updated), attemptCount });
});

// Step 3: set the access window. For an admin this publishes a draft; a
// published test keeps its status (e.g. when extending a running test).
// Mentors publish through submitTestForReview instead.
export const scheduleTest = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  const data = scheduleTestSchema.parse(req.body);

  const test = await assertTestAccess(testId, req.user, 'EDIT');
  checkSchedule(test, req.user, data);
  const { startTime, endTime } = checkWindowChange(test, parseWindow(data, test));

  const updated = await prisma.test.update({
    where: { id: testId },
    data: {
      startTime,
      endTime,
      status: test.status === 'DRAFT' ? 'SCHEDULED' : test.status,
      ...scheduleSettings(data),
    },
  });

  res.json(updated);
});

// Reopen a published test with a new window and, optionally, a different
// department/batch audience (the institution stays the same). Attempts of
// students still in the audience get the new window so they can retry.
export const reopenTest = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  const data = reopenTestSchema.parse(req.body);

  const test = await assertTestAccess(testId, req.user, 'EDIT');
  checkReopen(test);

  const newStart = new Date(data.startTime);
  const newEnd = new Date(data.endTime);
  if (newEnd <= newStart) throw new HttpError(400, 'End time must be after start time.');

  const institutionIds = test.institutionLinks.map((l) => l.institutionId);
  if (institutionIds.length === 0) throw new HttpError(400, 'Test has no institution links.');

  // Mentors may only reopen into the audience assigned in their active contract.
  await assertAudienceAllowed(req, {
    institutionIds,
    departmentIds: data.departmentIds,
    batchIds: data.batchIds,
  });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.testDepartment.deleteMany({ where: { testId } });
    await tx.testBatch.deleteMany({ where: { testId } });

    // SCHEDULED (not COMPLETED) so the display status follows the new window.
    const reopened = await tx.test.update({
      where: { id: testId },
      data: {
        startTime: newStart,
        endTime: newEnd,
        status: 'SCHEDULED',
        ...audienceLinksData({ departmentIds: data.departmentIds, batchIds: data.batchIds }),
      },
      include: { ...TEST_DETAILS_INCLUDE, questions: { orderBy: { order: 'asc' } } },
    });

    await tx.testAttempt.updateMany({
      where: {
        testId,
        student: { departmentId: { in: data.departmentIds }, batchId: { in: data.batchIds } },
      },
      data: {
        warningCount: 0,
        disqualifiedAt: null,
        reopenedAt: new Date(),
        reopenStartTime: newStart,
        reopenEndTime: newEnd,
      },
    });

    return reopened;
  });

  res.json(serializeTestDetails(updated));
});

// Delete a test — only allowed if still in DRAFT status.
export const deleteTest = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  const test = await assertTestAccess(testId, req.user, 'OWNER');

  if (test.status !== 'DRAFT') {
    throw new HttpError(400, 'Only draft tests can be deleted.');
  }

  await prisma.test.delete({ where: { id: testId } });
  res.status(204).send();
});

// Delete every test the caller created, whatever its status. Attempts and
// results of those tests are deleted with them (the UI asks to confirm).
export const deleteAllTests = asyncHandler(async (req, res) => {
  const where = req.user.role === 'MENTOR'
    ? { mentorId: req.user.mentorId }
    : { adminId: req.user.adminId };
  const { count } = await prisma.test.deleteMany({ where });
  res.json({ deleted: count });
});

// "All tests" page: a mentor sees their own tests; an admin sees the tests
// they created or were shared with, plus mentor tests that left draft.
export const listTests = asyncHandler(async (req, res) => {
  let where = {};
  if (req.user.role === 'MENTOR') {
    where = { mentorId: req.user.mentorId };
  } else {
    where = {
      OR: [
        { createdBy: { userId: req.user.userId } },
        { createdByMentor: { userId: req.user.userId } },
        { shares: { some: { userId: req.user.userId } } },
        // Mentor-authored tests that have been submitted for review (or
        // published) are visible to admins for oversight.
        { mentorId: { not: null }, status: { not: 'DRAFT' } },
      ],
    };
  }
  const tests = await prisma.test.findMany({
    where,
    include: {
      institutionLinks: { include: { institution: true } },
      departmentLinks: { include: { department: true } },
      batchLinks: { include: { batch: { include: { department: true } } } },
      _count: { select: { questions: true } },
      poolLinks: {
        include: {
          pool: {
            include: {
              categories: { include: { questions: true } },
            },
          },
        },
      },
      createdBy: { include: { user: { select: { id: true, name: true, email: true } } } },
      createdByMentor: { include: { user: { select: { id: true, name: true, email: true } } } },
      shares: { where: { userId: req.user.userId }, select: { accessLevel: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const testIds = tests.map((t) => t.id);
  const now = new Date();
  const activeAttempts = await prisma.testAttempt.findMany({
    where: {
      testId: { in: testIds },
      submittedAt: null,
      OR: [
        { reopenedAt: { not: null }, reopenStartTime: { not: null }, reopenEndTime: { gte: now } },
        { reopenedAt: null },
      ],
    },
    select: { testId: true, startedAt: true, reopenStartTime: true },
  });
  const activeCountMap = {};
  for (const a of activeAttempts) {
    const test = tests.find((t) => t.id === a.testId);
    if (!test) continue;
    if (a.reopenStartTime && a.startedAt >= a.reopenStartTime) {
      activeCountMap[a.testId] = (activeCountMap[a.testId] ?? 0) + 1;
    } else if (!a.reopenStartTime && now >= test.startTime && now <= test.endTime) {
      activeCountMap[a.testId] = (activeCountMap[a.testId] ?? 0) + 1;
    }
  }

  res.json(
    tests.map((t) => {
      const isOwner = req.user.role === 'MENTOR'
        ? t.mentorId === req.user.mentorId
        : t.createdBy?.user?.id === req.user.userId;
      const share = t.shares?.[0];
      const sharedWithMe = !!share;
      // Admins have full access to every test (see getTestAccess); a share
      // only narrows the UI when one was explicitly granted. Mentor-authored
      // tests visible to an admin carry no share but are still manageable.
      const access = isOwner
        ? 'OWNER'
        : share
          ? (share.accessLevel === 'EDIT' ? 'EDIT' : 'VIEW')
          : (req.user.role === 'ADMIN' ? 'OWNER' : 'VIEW');
      const ownerUser = t.createdBy?.user || t.createdByMentor?.user || null;
      return {
        ...serializeTestSummary(t, activeCountMap[t.id] ?? 0),
        access,
        isOwner,
        sharedWithMe,
        ownerName: ownerUser?.name ?? null,
        ownerEmail: ownerUser?.email ?? null,
        ownerRole: t.createdByMentor ? 'MENTOR' : t.createdBy ? 'ADMIN' : null,
      };
    }),
  );
});

// "Details" button on the add-questions page — re-shows the audience
// selections made in step 1. Also used as the source of truth when
// opening the "edit test" flow on an already-created test.
export const getTestDetails = asyncHandler(async (req, res) => {
  const { testId } = req.params;

  await assertTestAccess(testId, req.user, 'VIEW');

  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: {
      institutionLinks: { include: { institution: true } },
      departmentLinks: { include: { department: true } },
      batchLinks: { include: { batch: true } },
      smartBatch: { select: { name: true } },
      questions: { include: { testCases: true }, orderBy: { order: 'asc' } },
      poolLinks: {
        include: {
          pool: {
            include: {
              categories: { include: { questions: true } },
            },
          },
        },
      },
    },
  });

  const attemptCount = await prisma.testAttempt.count({ where: { testId } });

  res.json({ ...serializeTestDetails(test), attemptCount });
});

// "Download analysis": per-student scores as a spreadsheet.
export const getTestAnalysis = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  await assertTestAccess(testId, req.user, 'VIEW');
  await sendTestAnalysis(res, testId, req.query.sort === 'asc' ? 'asc' : 'desc');
});

export const getTestStats = asyncHandler(async (req, res) => {
  const { testId } = req.params;

  await assertTestAccess(testId, req.user, 'VIEW');

  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: {
      institutionLinks: true,
      departmentLinks: true,
      batchLinks: true,
      poolLinks: true,
    },
  });
  if (!test) throw new HttpError(404, 'Test not found.');

  const isPoolBased = test.poolLinks.length > 0;
  const poolIds = test.poolLinks.map((l) => l.poolId);

  const instIds = test.institutionLinks.map((l) => l.institutionId);
  const deptIds = test.departmentLinks.map((l) => l.departmentId);
  const batchIds = test.batchLinks.map((l) => l.batchId);

  const [attempts, targetAudienceCount] = await Promise.all([
    prisma.testAttempt.findMany({
      where: { testId },
      include: {
        student: {
          include: {
            user: { select: { name: true, email: true } },
            department: true,
          },
        },
      },
      orderBy: { startedAt: 'asc' },
    }),
    prisma.student.count({
      where: {
        institutionId: { in: instIds },
        departmentId: { in: deptIds },
        batchId: { in: batchIds },
      },
    }),
  ]);

  const submittedAttempts = attempts.filter((a) => a.submittedAt);
  const totalAttempted = submittedAttempts.length;

  const scores = submittedAttempts.map((a) => a.totalScore ?? 0);
  const overallAvg = scores.length > 0 ? Math.round(scores.reduce((s, v) => s + v, 0) / scores.length) : 0;

  const deptMap = {};
  for (const a of submittedAttempts) {
    const deptName = a.student.department.name;
    if (!deptMap[deptName]) deptMap[deptName] = { scores: [], count: 0 };
    deptMap[deptName].scores.push(a.totalScore ?? 0);
    deptMap[deptName].count++;
  }
  const avgByDept = Object.entries(deptMap).map(([name, data]) => ({
    department: name,
    averageScore: Math.round(data.scores.reduce((s, v) => s + v, 0) / data.scores.length),
    count: data.count,
  }));

  let maxPossibleScore = 0;
  if (isPoolBased) {
    // For pool tests, maxPossibleScore is the highest per-student max
    const submittedWithAssignments = await prisma.testAttempt.findMany({
      where: { testId, submittedAt: { not: null } },
      include: { attemptAssignments: { include: { poolQuestion: { select: { points: true } } } } },
    });
    maxPossibleScore = Math.max(
      ...submittedWithAssignments.map((a) =>
        a.attemptAssignments.reduce((s, ap) => s + ap.poolQuestion.points, 0)
      ),
      0
    );
  } else {
    const questions = await prisma.question.findMany({
      where: { testId },
      select: { points: true },
    });
    maxPossibleScore = questions.reduce((s, q) => s + q.points, 0);
  }

  const pcts = maxPossibleScore > 0 ? scores.map((s) => Math.round((s / maxPossibleScore) * 100)) : [];
  const buckets = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const distribution = buckets.map((bin) => {
    const label = `${bin}-${bin + 10}`;
    const count = pcts.filter((p) => p >= bin && p < bin + 10).length;
    return { range: label, count };
  });

  const allFinished = computeDisplayStatus(test) === 'ENDED';

  res.json({
    targetAudience: targetAudienceCount,
    totalAttempted,
    overallAverageScore: overallAvg,
    maxPossibleScore,
    averageByDepartment: avgByDept,
    distribution,
    allFinished,
  });
});

// ── Sharing (owner only) ────────────────────────────────────────────────

const SHARE_USER_SELECT = { id: true, name: true, email: true };

function serializeShare(share) {
  return {
    id: share.id,
    userId: share.user.id,
    name: share.user.name,
    email: share.user.email,
    accessLevel: share.accessLevel,
    createdAt: share.createdAt,
  };
}

export const listTestShares = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  await assertTestAccess(testId, req.user, 'OWNER');

  const shares = await prisma.testShare.findMany({
    where: { testId },
    include: { user: { select: SHARE_USER_SELECT } },
    orderBy: { createdAt: 'asc' },
  });

  res.json(shares.map(serializeShare));
});

// Share a test with another admin (VIEW unless EDIT is asked for). Sharing
// again with the same admin changes the access level.
export const addTestShare = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  const { userId, accessLevel } = testShareSchema.parse(req.body);
  await assertTestAccess(testId, req.user, 'OWNER');

  if (userId === req.user.userId) throw new HttpError(400, 'You already own this test.');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role !== 'ADMIN') throw new HttpError(400, 'Shares can only be granted to admin accounts.');

  const share = await prisma.testShare.upsert({
    where: { testId_userId: { testId, userId } },
    update: { accessLevel },
    create: { testId, userId, accessLevel },
    include: { user: { select: SHARE_USER_SELECT } },
  });

  res.status(201).json(serializeShare(share));
});

export const updateTestShare = asyncHandler(async (req, res) => {
  const { testId, shareId } = req.params;
  const { accessLevel } = testShareUpdateSchema.parse(req.body);
  await assertTestAccess(testId, req.user, 'OWNER');

  const share = await prisma.testShare.findFirst({ where: { id: shareId, testId }, select: { id: true } });
  if (!share) throw new HttpError(404, 'Share not found.');

  const updated = await prisma.testShare.update({
    where: { id: shareId },
    data: { accessLevel },
    include: { user: { select: SHARE_USER_SELECT } },
  });

  res.json(serializeShare(updated));
});

export const removeTestShare = asyncHandler(async (req, res) => {
  const { testId, shareId } = req.params;
  await assertTestAccess(testId, req.user, 'OWNER');

  const { count } = await prisma.testShare.deleteMany({ where: { id: shareId, testId } });
  if (count === 0) throw new HttpError(404, 'Share not found.');
  res.status(204).send();
});

// ── Mentor review workflow ──────────────────────────────────────────────

// A mentor submits their test for admin review. The create wizard sends the
// schedule along, so a new test goes straight from draft to review and is
// never visible to students before approval. The "Submit for review" button
// on an existing test sends an empty body and keeps the current window.
export const submitTestForReview = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  const test = await assertTestAccess(testId, req.user, 'OWNER');
  if (req.user.role !== 'MENTOR' || test.mentorId !== req.user.mentorId) {
    throw new HttpError(403, 'Only the mentor who created this test can submit it for review.');
  }
  await checkSubmitForReview(test);

  const schedule = scheduleTestSchema.partial().parse(req.body ?? {});
  if (Boolean(schedule.startTime) !== Boolean(schedule.endTime)) {
    throw new HttpError(400, 'Provide both the start and end time.');
  }
  // A draft still has the placeholder times from when it was created.
  if (test.status === 'DRAFT' && !schedule.startTime) {
    throw new HttpError(400, 'Finish scheduling the test before submitting it for review.');
  }

  const updated = await prisma.test.update({
    where: { id: testId },
    data: {
      status: 'PENDING_REVIEW',
      submittedAt: new Date(),
      ...(schedule.startTime ? parseWindow(schedule, test) : {}),
      ...scheduleSettings(schedule),
    },
  });
  res.json(updated);
});

// Admin: mentor tests in review or past it. Drafts are still being written
// by the mentor, so they stay out of the review queue.
export const listMentorSubmissions = asyncHandler(async (req, res) => {
  const tests = await prisma.test.findMany({
    where: { mentorId: { not: null }, status: { not: 'DRAFT' } },
    include: {
      institutionLinks: { include: { institution: true } },
      departmentLinks: { include: { department: true } },
      batchLinks: { include: { batch: true } },
      createdByMentor: { include: { user: { select: { name: true, email: true } } } },
      _count: { select: { questions: true } },
    },
    orderBy: { submittedAt: 'desc' },
  });

  res.json(tests.map((t) => {
    const mentor = t.createdByMentor?.user;
    const institutions = t.institutionLinks.map((l) => l.institution.name);
    return {
      id: t.id,
      title: t.title,
      status: t.status,
      mentorName: mentor?.name,
      mentorEmail: mentor?.email,
      createdBy: { name: mentor?.name || '', email: mentor?.email || '' },
      instituteNames: institutions,
      questionCount: t._count.questions,
      submittedAt: t.submittedAt,
      institutions,
      departments: t.departmentLinks.map((l) => l.department.name),
      batches: t.batchLinks.map((l) => l.batch.name),
    };
  }));
});

// Admin: approve (publish) or reject a mentor test that is awaiting review.
function reviewMentorTest({ status }) {
  return asyncHandler(async (req, res) => {
    const { testId } = req.params;

    const test = await prisma.test.findUnique({ where: { id: testId }, select: { mentorId: true, status: true } });
    if (!test?.mentorId) throw new HttpError(404, 'Test not found.');
    if (test.status !== 'PENDING_REVIEW') throw new HttpError(400, 'Only tests awaiting review can be approved or rejected.');

    const updated = await prisma.test.update({
      where: { id: testId },
      data: {
        status,
        reviewedAt: new Date(),
        reviewedById: req.user.userId,
      },
    });
    res.json(updated);
  });
}

export const approveMentorTest = reviewMentorTest({ status: 'SCHEDULED' });
export const rejectMentorTest = reviewMentorTest({ status: 'REJECTED' });

// Admin view of a mentor-submitted test: full test details for the review.
export const getReviewDetail = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  await assertTestAccess(testId, req.user, 'VIEW');
  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: { ...TEST_DETAILS_INCLUDE, questions: { include: { testCases: true }, orderBy: { order: 'asc' } } },
  });
  if (!test) throw new HttpError(404, 'Test not found.');

  res.json({
    ...serializeTestDetails(test),
    reviewedAt: test.reviewedAt,
    instituteNames: test.institutionLinks.map((l) => l.institution.name),
    departmentNames: test.departmentLinks.map((l) => l.department.name),
    batchNames: test.batchLinks.map((l) => l.batch.name),
    poolNames: test.poolLinks.map((l) => l.pool.name),
  });
});

// ── Serialization ───────────────────────────────────────────────────────

function computeQuestionCount(test) {
  if (test.poolLinks && test.poolLinks.length > 0) {
    return test.questionsPerStudent ?? 0;
  }
  return test._count?.questions ?? 0;
}

function serializeTestSummary(test, activeAttemptCount = 0) {
  const batchesByDept = {};
  for (const link of test.batchLinks) {
    const deptId = link.batch.departmentId;
    if (!batchesByDept[deptId]) batchesByDept[deptId] = [];
    batchesByDept[deptId].push(link.batch.name);
  }

  const deptsByInst = {};
  for (const link of test.departmentLinks) {
    const instId = link.department.institutionId;
    if (!deptsByInst[instId]) deptsByInst[instId] = [];
    deptsByInst[instId].push(link.department);
  }

  const audience = test.institutionLinks.map((il) => {
    const instId = il.institution.id;
    const departments = (deptsByInst[instId] || []).map((dept) => ({
      name: dept.name,
      batches: batchesByDept[dept.id] || [],
    }));
    return { institution: il.institution.name, departments };
  });

  return {
    id: test.id,
    title: test.title,
    status: test.status,
    displayStatus: computeDisplayStatus(test),
    startTime: test.startTime,
    endTime: test.endTime,
    questionCount: computeQuestionCount(test),
    audience,
    institutions: test.institutionLinks.map((l) => l.institution.name),
    departments: test.departmentLinks.map((l) => l.department.name),
    batches: test.batchLinks.map((l) => l.batch.name),
    selectedPoolIds: (test.poolLinks || []).map((l) => l.poolId),
    activeAttemptCount,
  };
}

function serializeTestDetails(test) {
  return {
    id: test.id,
    title: test.title,
    status: test.status,
    displayStatus: computeDisplayStatus(test),
    startTime: test.startTime,
    endTime: test.endTime,
    durationMinutes: test.durationMinutes,
    maxWarnings: test.maxWarnings,
    securityEnabled: test.securityEnabled,
    questionCount: computeQuestionCount(test),
    institutions: test.institutionLinks.map((l) => l.institution),
    departments: test.departmentLinks.map((l) => l.department),
    batches: test.batchLinks.map((l) => l.batch),
    questions: test.questions ?? [],
    questionSource: (test.poolLinks && test.poolLinks.length > 0) ? 'pool' : 'manual',
    smartBatchId: test.smartBatchId || null,
    smartBatchName: test.smartBatch?.name || null,
    selectedPoolIds: (test.poolLinks || []).map((l) => l.poolId),
    questionsPerStudent: test.questionsPerStudent,
    selectedCategoryIds: test.selectedCategoryIds,
    selectedQuestionIds: test.selectedQuestionIds,
    questionsPerCategory: test.questionsPerCategory,
  };
}
