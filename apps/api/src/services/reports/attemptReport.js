import { prisma } from '../../config/prisma.js';

// The per-question results of one attempt, shown on the attempt detail page
// (admin, mentor and student) and rendered into its PDF (services/attemptPdf.js).

const QUESTION_SUMMARY = { id: true, title: true, points: true, type: true };

const ATTEMPT_REPORT_INCLUDE = {
  student: {
    include: {
      user: { select: { name: true, email: true } },
      institution: { select: { name: true } },
      department: { select: { name: true } },
      batch: { select: { name: true } },
    },
  },
  test: {
    select: {
      title: true,
      questions: { orderBy: { order: 'asc' }, select: QUESTION_SUMMARY },
      poolLinks: { select: { poolId: true } },
    },
  },
  attemptAssignments: {
    include: { poolQuestion: { select: QUESTION_SUMMARY } },
    orderBy: { order: 'asc' },
  },
  submissions: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, questionId: true, poolQuestionId: true, language: true, code: true, answer: true,
      status: true, passedCount: true, totalCount: true, pointsAwarded: true, createdAt: true,
    },
  },
};

/** The attempt with everything buildAttemptReport() needs, or null. */
export function loadAttemptForReport(attemptId) {
  return prisma.testAttempt.findUnique({ where: { id: attemptId }, include: ATTEMPT_REPORT_INCLUDE });
}

// The questions this attempt was given: its assignments for a pool-based
// test, otherwise the test's own questions.
function attemptQuestions(attempt) {
  if (attempt.test.poolLinks.length > 0 && attempt.attemptAssignments.length > 0) {
    return attempt.attemptAssignments.map((a) => a.poolQuestion);
  }
  return attempt.test.questions;
}

// One submission per distinct answer (the best-scoring one), oldest first.
function distinctSubmissions(submissions) {
  const bestByAnswer = new Map();
  for (const sub of submissions) {
    const key = sub.code || sub.answer || `empty:${sub.id}`;
    const current = bestByAnswer.get(key);
    if (!current || sub.pointsAwarded > current.pointsAwarded) bestByAnswer.set(key, sub);
  }
  return [...bestByAnswer.values()].sort((a, b) => a.createdAt - b.createdAt);
}

function summarizeQuestion(question, submissions, timeSpentSecs = 0) {
  const best = submissions.reduce((b, s) => (!b || s.pointsAwarded > b.pointsAwarded ? s : b), null);
  const distinct = distinctSubmissions(submissions);

  return {
    questionId: question.id,
    title: question.title,
    points: question.points,
    type: question.type,
    bestScore: best?.pointsAwarded ?? 0,
    bestPassedCount: best?.passedCount ?? 0,
    bestTotalCount: best?.totalCount ?? 0,
    bestStatus: best?.status ?? null,
    totalSubmissions: submissions.length,
    uniqueSubmissions: distinct.length,
    timeSpentSecs,
    submissions: distinct.map((s) => ({
      id: s.id,
      language: s.language,
      code: s.code,
      answer: s.answer,
      status: s.status,
      passedCount: s.passedCount,
      totalCount: s.totalCount,
      pointsAwarded: s.pointsAwarded,
      createdAt: s.createdAt,
    })),
  };
}

/** Builds the report from an attempt loaded with loadAttemptForReport(). */
export function buildAttemptReport(attempt) {
  const submissionsByQuestion = new Map();
  for (const sub of attempt.submissions) {
    const key = sub.questionId || sub.poolQuestionId;
    if (!submissionsByQuestion.has(key)) submissionsByQuestion.set(key, []);
    submissionsByQuestion.get(key).push(sub);
  }

  const questions = attemptQuestions(attempt);
  const { student } = attempt;

  // Time spent per question: walk submissions chronologically and credit
  // each interval (previous submission — or attempt start — to this
  // submission) to the question that submission belongs to. A question
  // submitted once therefore gets the time from attempt start / the
  // previous submission until its own submission, instead of 0s.
  const timeByQuestion = new Map();
  let prevTime = attempt.startedAt ? new Date(attempt.startedAt).getTime() : null;
  for (const sub of attempt.submissions) {
    const key = sub.questionId || sub.poolQuestionId;
    const at = new Date(sub.createdAt).getTime();
    if (prevTime !== null && at >= prevTime) {
      timeByQuestion.set(key, (timeByQuestion.get(key) || 0) + Math.floor((at - prevTime) / 1000));
    }
    prevTime = at;
  }

  return {
    attempt: {
      id: attempt.id,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      totalScore: attempt.totalScore,
      totalPoints: questions.reduce((sum, q) => sum + q.points, 0),
      runCount: attempt.runCount,
      warningCount: attempt.warningCount,
      disqualifiedAt: attempt.disqualifiedAt,
    },
    testTitle: attempt.test.title,
    student: {
      name: student.user.name,
      email: student.user.email,
      institution: student.institution?.name ?? '',
      department: student.department?.name ?? '',
      batch: student.batch?.name ?? '',
    },
    questionDetails: questions.map((q) => summarizeQuestion(q, submissionsByQuestion.get(q.id) ?? [], timeByQuestion.get(q.id) || 0)),
  };
}
