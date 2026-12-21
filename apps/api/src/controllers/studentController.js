import { prisma } from '../config/prisma.js';
import { hashPassword } from '../lib/auth.js';
import { HttpError, asyncHandler } from '../middleware/errorHandler.js';
import { assertTestAccess } from '../domain/testAccess.js';
import { bulkStudentRowSchema } from '../lib/validation.js';
import { reopenAttemptSchema } from '../domain/testValidation.js';
import { mapWithConcurrency } from '../lib/concurrency.js';
import { buildAttemptReport, loadAttemptForReport } from '../services/reports/attemptReport.js';
import { sendAttemptPdf } from '../services/reports/attemptPdf.js';

const MAX_BULK_ROWS = 2000;
// Rows hashed and inserted at the same time during a bulk upload.
const BULK_CREATE_CONCURRENCY = 4;

// Quote a CSV cell and neutralise spreadsheet formulas (=, +, -, @, tab,
// CR) so exported names/e-mails can't execute when opened in Excel.
function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export const listStudents = asyncHandler(async (req, res) => {
  const { institutionId, departmentId, batchId, search, page, limit } = req.query;

  const where = {};
  if (institutionId) where.institutionId = institutionId;
  if (departmentId) where.departmentId = departmentId;
  if (batchId) where.batchId = batchId;

  const students = await prisma.student.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, email: true } },
      institution: { select: { name: true } },
      department: { select: { name: true } },
      batch: { select: { name: true } },
      attempts: {
        select: {
          id: true, testId: true, startedAt: true, submittedAt: true, totalScore: true,
          disqualifiedAt: true, reopenedAt: true, reopenStartTime: true, reopenEndTime: true,
          test: { select: { title: true, startTime: true, endTime: true } },
          submissions: { select: { needsReview: true } },
        },
      },
    },
  });

  const result = students.map((s) => ({
    id: s.id,
    name: s.user.name,
    email: s.user.email,
    institution: s.institution.name,
    department: s.department.name,
    batch: s.batch.name,
    institutionId: s.institutionId,
    departmentId: s.departmentId,
    batchId: s.batchId,
    attempts: s.attempts.map((a) => ({
      id: a.id,
      testId: a.testId,
      testTitle: a.test.title,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      totalScore: a.totalScore,
      disqualifiedAt: a.disqualifiedAt,
      reopenedAt: a.reopenedAt,
      reopenStartTime: a.reopenStartTime,
      reopenEndTime: a.reopenEndTime,
      testStartTime: a.test.startTime,
      testEndTime: a.test.endTime,
      hasNeedsReview: a.submissions?.some((s) => s.needsReview) || false,
    })),
  }));

  let filtered = result;
  if (search) {
    if (typeof search !== 'string' || search.length > 100) {
      throw new HttpError(400, 'Invalid search parameter.');
    }
    const q = search.toLowerCase();
    filtered = filtered.filter((s) => s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q));
  }

  // Optional paging (page/limit): slice after filtering so `total` counts
  // every match, and only the returned page is enriched with pending tests.
  // Without those params the legacy full-array response is preserved.
  const paginated = page !== undefined || limit !== undefined;
  let pageNum = 1;
  let lim = 25;
  if (paginated) {
    pageNum = Number.parseInt(page, 10);
    lim = Number.parseInt(limit, 10);
    if (!Number.isInteger(pageNum) || pageNum < 1) throw new HttpError(400, 'Invalid page parameter.');
    if (!Number.isInteger(lim) || lim < 1) throw new HttpError(400, 'Invalid limit parameter.');
    lim = Math.min(lim, 100);
  }
  const total = filtered.length;
  const pageStudents = paginated ? filtered.slice((pageNum - 1) * lim, pageNum * lim) : filtered;

  // For each student find tests assigned to their org but not yet attempted
  if (pageStudents.length > 0) {
    const orgInstIds = [...new Set(pageStudents.map((s) => s.institutionId))];
    const orgDeptIds = [...new Set(pageStudents.map((s) => s.departmentId))];
    const orgBatchIds = [...new Set(pageStudents.map((s) => s.batchId))];

    const assignedTests = await prisma.test.findMany({
      where: {
        status: { in: ['SCHEDULED', 'COMPLETED'] },
        OR: [
          { institutionLinks: { some: { institutionId: { in: orgInstIds } } } },
          { departmentLinks: { some: { departmentId: { in: orgDeptIds } } } },
          { batchLinks: { some: { batchId: { in: orgBatchIds } } } },
        ],
      },
      select: {
        id: true, title: true, status: true, startTime: true, endTime: true,
        institutionLinks: { select: { institutionId: true } },
        departmentLinks: { select: { departmentId: true } },
        batchLinks: { select: { batchId: true } },
      },
    });

    const testIds = assignedTests.map((t) => t.id);

    // Detect globally reopened tests: a test is globally reopened if it has
    // attempts where reopenStartTime/reopenEndTime match the test's own times
    // (set by the admin "reopen test" flow).
    const candidateReopenAttempts = await prisma.testAttempt.findMany({
      where: { testId: { in: testIds }, reopenedAt: { not: null } },
      select: { testId: true, reopenStartTime: true, reopenEndTime: true },
    });
    const globallyReopenedTestIds = new Set();
    for (const ra of candidateReopenAttempts) {
      const test = assignedTests.find((t) => t.id === ra.testId);
      if (test && ra.reopenStartTime && ra.reopenEndTime &&
          ra.reopenStartTime.getTime() === test.startTime.getTime() &&
          ra.reopenEndTime.getTime() === test.endTime.getTime()) {
        globallyReopenedTestIds.add(ra.testId);
      }
    }

    for (const s of pageStudents) {
      const pending = [];
      for (const t of assignedTests) {
        if (s.attempts.some((a) => a.testId === t.id)) continue;
        const matchesInst = t.institutionLinks.some((l) => l.institutionId === s.institutionId);
        const matchesDept = t.departmentLinks.some((l) => l.departmentId === s.departmentId);
        const matchesBatch = t.batchLinks.some((l) => l.batchId === s.batchId);
        // Same rule as the student's access check: all three must match.
        if (matchesInst && matchesDept && matchesBatch) {
          pending.push({ id: t.id, title: t.title, startTime: t.startTime, endTime: t.endTime, isGloballyReopened: globallyReopenedTestIds.has(t.id) });
        }
      }
      s.pendingTests = pending;
    }
  }

  if (paginated) {
    return res.json({
      students: pageStudents,
      total,
      page: pageNum,
      limit: lim,
      totalPages: Math.max(1, Math.ceil(total / lim)),
    });
  }
  res.json(pageStudents);
});

// Institutions, departments and batches looked up by name, as typed in a
// spreadsheet (case and spacing ignored).
async function loadPlacementLookup() {
  const norm = (name) => name.toLowerCase().replace(/s+/g, '');
  const [institutions, departments, batches] = await Promise.all([
    prisma.institution.findMany({ select: { id: true, name: true } }),
    prisma.department.findMany({ select: { id: true, name: true, institutionId: true } }),
    prisma.batch.findMany({ select: { id: true, name: true, departmentId: true } }),
  ]);

  return function resolvePlacement(row) {
    const institution = institutions.find((i) => norm(i.name) === norm(row.institution));
    if (!institution) return { error: `Institution "${row.institution}" not found.` };
    const department = departments.find((d) => d.institutionId === institution.id && norm(d.name) === norm(row.department));
    if (!department) return { error: `Department "${row.department}" not found under "${row.institution}".` };
    const batch = batches.find((b) => b.departmentId === department.id && norm(b.name) === norm(row.batch));
    if (!batch) return { error: `Batch "${row.batch}" not found under "${row.department}".` };
    return { institutionId: institution.id, departmentId: department.id, batchId: batch.id };
  };
}

// Import students from the admin's spreadsheet. Every row is checked first
// (format, duplicates in the file, existing accounts, organisation names),
// then the valid rows are created. Problems are reported per spreadsheet
// row; row 1 is the header.
export const bulkUploadStudents = asyncHandler(async (req, res) => {
  const { students } = req.body ?? {};
  if (!Array.isArray(students) || students.length === 0) {
    throw new HttpError(400, 'students array is required and must not be empty.');
  }
  if (students.length > MAX_BULK_ROWS) {
    throw new HttpError(400, `At most ${MAX_BULK_ROWS} students can be uploaded at once.`);
  }

  const errors = [];
  const reject = (index, message) => {
    const email = students[index]?.email;
    errors.push({ row: index + 2, email: typeof email === 'string' ? email : '', message });
  };

  const resolvePlacement = await loadPlacementLookup();
  const candidates = [];
  const seenEmails = new Set();
  students.forEach((raw, index) => {
    const parsed = bulkStudentRowSchema.safeParse(raw ?? {});
    if (!parsed.success) return reject(index, parsed.error.issues.map((issue) => issue.message).join(' '));
    const row = parsed.data;
    if (seenEmails.has(row.email)) return reject(index, `Email "${row.email}" appears more than once in this file.`);
    seenEmails.add(row.email);
    const placement = resolvePlacement(row);
    if (placement.error) return reject(index, placement.error);
    candidates.push({ index, row, placement });
  });

  const existing = await prisma.user.findMany({
    where: { email: { in: candidates.map((c) => c.row.email), mode: 'insensitive' } },
    select: { email: true },
  });
  const takenEmails = new Set(existing.map((u) => u.email.toLowerCase()));

  let success = 0;
  await mapWithConcurrency(candidates, BULK_CREATE_CONCURRENCY, async ({ index, row, placement }) => {
    if (takenEmails.has(row.email)) return reject(index, `Email "${row.email}" is already in use.`);
    try {
      await prisma.user.create({
        data: {
          name: row.name,
          email: row.email,
          passwordHash: await hashPassword(row.password),
          role: 'STUDENT',
          student: { create: placement },
        },
      });
      success++;
    } catch (err) {
      if (err.code === 'P2002') return reject(index, `Email "${row.email}" is already in use.`);
      console.error(`[${req.id ?? '-'}] bulk upload row ${index + 2} failed:`, err);
      reject(index, 'This student could not be created.');
    }
  });

  errors.sort((a, b) => a.row - b.row);
  res.json({ success, errors });
});

export const reopenAttempt = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  const { studentId, startTime, endTime } = reopenAttemptSchema.parse(req.body);
  const start = new Date(startTime);
  const end = new Date(endTime);
  if (end <= start) throw new HttpError(400, 'endTime must be after startTime.');
  if (end.getTime() <= Date.now()) throw new HttpError(400, 'endTime must be in the future.');

  await assertTestAccess(testId, req.user, 'EDIT');

  const attempt = await prisma.testAttempt.findUnique({
    where: { testId_studentId: { testId, studentId } },
  });
  if (!attempt) throw new HttpError(404, 'No attempt found for this student on this test.');
  if (!attempt.submittedAt) throw new HttpError(400, 'This attempt has not been submitted yet.');

  await prisma.testAttempt.update({
    where: { id: attempt.id },
    data: {
      warningCount: 0,
      disqualifiedAt: null,
      reopenedAt: new Date(),
      reopenStartTime: start,
      reopenEndTime: end,
    },
  });

  res.json({ message: 'Attempt reopened successfully.' });
});

// Admin and mentor view of one attempt. The attempt must belong to the
// student in the URL; the mentor routes check that student is in scope.
async function loadStudentAttemptReport({ studentId, attemptId }) {
  const attempt = await loadAttemptForReport(attemptId);
  if (!attempt || attempt.studentId !== studentId) throw new HttpError(404, 'Attempt not found.');
  return buildAttemptReport(attempt);
}

export const getAttemptDetails = asyncHandler(async (req, res) => {
  res.json(await loadStudentAttemptReport(req.params));
});

export const downloadAttemptDetail = asyncHandler(async (req, res) => {
  sendAttemptPdf(res, await loadStudentAttemptReport(req.params));
});

export const deleteStudent = asyncHandler(async (req, res) => {
  const { studentId } = req.params;

  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true, userId: true } });
  if (!student) throw new HttpError(404, 'Student not found.');

  await prisma.$transaction(async (tx) => {
    await tx.submission.deleteMany({ where: { studentId } });
    await tx.testAttempt.deleteMany({ where: { studentId } });
    await tx.user.delete({ where: { id: student.userId } }); // cascades to the student profile
  });

  res.json({ ok: true });
});

export const exportStudents = asyncHandler(async (req, res) => {
  const { institutionId, departmentId, batchId, count } = req.query;

  const where = {};
  if (institutionId) where.institutionId = institutionId;
  if (departmentId) where.departmentId = departmentId;
  if (batchId) where.batchId = batchId;

  if (count === 'true') {
    const total = await prisma.student.count({ where });
    return res.json({ count: total });
  }

  const students = await prisma.student.findMany({
    where,
    include: {
      user: { select: { name: true, email: true } },
      institution: { select: { name: true } },
      department: { select: { name: true } },
      batch: { select: { name: true } },
    },
    orderBy: [{ department: { name: 'asc' } }, { batch: { name: 'asc' } }, { user: { name: 'asc' } }],
  });

  const header = 'Name,Email,Institution,Department,Batch';
  const rows = students.map((s) =>
    [s.user.name, s.user.email, s.institution?.name, s.department?.name, s.batch?.name].map(csvCell).join(','),
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="students.csv"');
  res.send([header, ...rows].join('\n'));
});
