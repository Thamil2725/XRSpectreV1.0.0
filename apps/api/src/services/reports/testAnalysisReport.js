import ExcelJS from 'exceljs';
import { prisma } from '../../config/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { formatDateTime, formatDuration } from '../../lib/format.js';

// The "Download analysis" spreadsheet: one row per student with their score
// for every question, ranked by score (ties: faster completion first).

const REVIEW_PENDING = 'Review Manually';
const FILLS = {
  header: 'FFD89B4A',
  disqualified: 'FFFFEBEE',
  finished: 'FFE8F5E9',
};
const BORDER = { style: 'thin', color: { argb: 'FFCCCCCC' } };

async function loadAnalysisData(testId) {
  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: { questions: { orderBy: { order: 'asc' } }, poolLinks: true },
  });
  if (!test) throw new HttpError(404, 'Test not found.');

  const attempts = await prisma.testAttempt.findMany({
    where: { testId },
    include: {
      student: { include: { user: true, institution: true, department: true, batch: true } },
      submissions: true,
      attemptAssignments: { include: { poolQuestion: true }, orderBy: { order: 'asc' } },
    },
    orderBy: { startedAt: 'asc' },
  });
  if (attempts.length === 0) throw new HttpError(400, 'No submissions yet for this test.');

  return { test, attempts, isPoolBased: test.poolLinks.length > 0 };
}

// Best submission per question.
function bestSubmissions(submissions) {
  const best = new Map();
  for (const sub of submissions) {
    const key = sub.questionId || sub.poolQuestionId;
    const current = best.get(key);
    if (!current || sub.pointsAwarded > current.pointsAwarded) best.set(key, sub);
  }
  return best;
}

// Score cells for one attempt. Pool-based tests give every student their own
// questions, so their cells read "points/max"; answers still awaiting manual
// review do not count towards the total yet.
function scoreAttempt(attempt, { test, isPoolBased }) {
  const best = bestSubmissions(attempt.submissions);
  const questions = isPoolBased
    ? attempt.attemptAssignments.map((a) => a.poolQuestion)
    : test.questions;

  let total = 0;
  const cells = questions.map((q) => {
    const sub = best.get(q.id);
    if (sub?.needsReview) return REVIEW_PENDING;
    const points = sub?.pointsAwarded ?? 0;
    total += points;
    return isPoolBased ? `${points}/${q.points}` : points;
  });

  return {
    attempt,
    cells,
    total,
    maxScore: questions.reduce((sum, q) => sum + q.points, 0),
    durationMs: attempt.submittedAt ? attempt.submittedAt - attempt.startedAt : Infinity,
  };
}

function rankAttempts(scored, maxScore, sortOrder) {
  const pct = (s) => (maxScore > 0 ? s.total / maxScore : 0);
  return [...scored].sort((a, b) => {
    const byScore = sortOrder === 'asc' ? pct(a) - pct(b) : pct(b) - pct(a);
    return byScore !== 0 ? byScore : a.durationMs - b.durationMs;
  });
}

function attemptRow({ attempt, cells, total }, columnCount, maxScore) {
  const { student, startedAt, submittedAt, warningCount, disqualifiedAt } = attempt;
  const status = disqualifiedAt ? 'Disqualified' : submittedAt ? 'Finished' : 'In Progress';
  const paddedCells = [...cells, ...Array(Math.max(0, columnCount - cells.length)).fill('')];
  return [
    student.user.name,
    student.user.email,
    student.institution.name,
    student.department.name,
    student.batch.name,
    status,
    formatDateTime(startedAt),
    submittedAt ? formatDateTime(submittedAt) : '',
    submittedAt ? formatDuration(Math.floor((submittedAt - startedAt) / 1000)) : '',
    ...paddedCells,
    `${total}/${maxScore}`,
    warningCount,
    disqualifiedAt ? formatDateTime(disqualifiedAt) : '',
  ];
}

function fillRow(row, argb) {
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
  });
}

function buildWorkbook({ test, isPoolBased }, ranked, maxScore) {
  const columnCount = Math.max(...ranked.map((s) => s.cells.length), 0);
  const questionHeaders = isPoolBased
    ? Array.from({ length: columnCount }, (_, i) => `Q${i + 1}`)
    : test.questions.map((q, i) => `Q. ${i + 1} /${q.points}`);
  const headers = [
    'First name', 'Email address', 'Institution', 'Department', 'Batch',
    'Status', 'Started', 'Completed', 'Duration',
    ...questionHeaders,
    'Grade', 'Warnings', 'Disqualified At',
  ];

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Analysis');
  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  fillRow(headerRow, FILLS.header);
  headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
  headerRow.height = 24;

  for (const scored of ranked) {
    const row = sheet.addRow(attemptRow(scored, columnCount, maxScore));
    if (scored.attempt.disqualifiedAt) fillRow(row, FILLS.disqualified);
    else if (scored.attempt.submittedAt) fillRow(row, FILLS.finished);
  }

  sheet.columns = headers.map((h) => ({ width: Math.max(12, h.length + 4) }));
  sheet.eachRow((row) => {
    row.alignment = { ...row.alignment, vertical: 'middle' };
    row.eachCell((cell) => {
      cell.border = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };
    });
  });
  return workbook;
}

/** Streams the analysis spreadsheet of a test into `res`. */
export async function sendTestAnalysis(res, testId, sortOrder = 'desc') {
  const data = await loadAnalysisData(testId);
  const scored = data.attempts.map((attempt) => scoreAttempt(attempt, data));
  // Manual tests share one question set; pool-based tests are graded against
  // the largest per-student maximum.
  const maxScore = data.isPoolBased
    ? Math.max(...scored.map((s) => s.maxScore), 0)
    : data.test.questions.reduce((sum, q) => sum + q.points, 0);
  const workbook = buildWorkbook(data, rankAttempts(scored, maxScore, sortOrder), maxScore);

  const safeTitle = data.test.title.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 100);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_analysis.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}
