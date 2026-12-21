import { prisma } from '../config/prisma.js';
import { HttpError, asyncHandler } from '../middleware/errorHandler.js';

const MENTOR_SELECT = {
  institutionId: true,
  contractStart: true,
  contractEnd: true,
  departments: { select: { id: true } },
  batches: { select: { id: true } },
  contracts: {
    include: {
      departments: { select: { id: true } },
      batches: { select: { id: true } },
    },
    // When periods overlap, the most recently created contract wins.
    orderBy: { createdAt: 'desc' },
  },
};

function withinPeriod(period, now) {
  const start = period.startDate || period.contractStart;
  const end = period.endDate || period.contractEnd;
  return (!start || new Date(start) <= now) && (!end || new Date(end) >= now);
}

function activeContract(mentor, now) {
  return mentor.contracts.find((c) => withinPeriod({ startDate: c.startDate, endDate: c.endDate }, now)) || null;
}

async function loadMentor(mentorId) {
  const mentor = await prisma.mentor.findUnique({ where: { id: mentorId }, select: MENTOR_SELECT });
  if (!mentor) throw new HttpError(404, 'Mentor profile not found.');
  return mentor;
}

// A mentor may only see students in the institution AND department AND batch
// of the contract that is active right now. Older contracts remain in history
// but no longer grant access. Legacy profiles without contract rows still work.
export async function loadMentorScope(mentorId) {
  const mentor = await loadMentor(mentorId);
  const now = new Date();
  const contract = activeContract(mentor, now);

  if (contract) {
    return {
      institutionId: contract.institutionId,
      deptIds: contract.departments.map((d) => d.id),
      batchIds: contract.batches.map((b) => b.id),
      contractId: contract.id,
      source: 'contract',
    };
  }

  // Backwards compatibility for mentors created before contracts stored scope.
  if (mentor.institutionId && withinPeriod({
    startDate: mentor.contractStart,
    endDate: mentor.contractEnd,
  }, now)) {
    return {
      institutionId: mentor.institutionId,
      deptIds: mentor.departments.map((d) => d.id),
      batchIds: mentor.batches.map((b) => b.id),
      contractId: null,
      source: 'profile',
    };
  }

  return { institutionId: null, deptIds: [], batchIds: [], contractId: null, source: 'none' };
}

export function mentorCanSeeStudent(scope, student) {
  return !!scope.institutionId
    && student.institutionId === scope.institutionId
    && scope.deptIds.includes(student.departmentId)
    && scope.batchIds.includes(student.batchId);
}

// Route middleware: rejects mentors without a currently valid contract.
export const requireActiveMentorContract = asyncHandler(async (req, res, next) => {
  const mentor = await loadMentor(req.user.mentorId);
  const now = new Date();
  const contract = activeContract(mentor, now);

  if (contract || (mentor.institutionId && withinPeriod({
    startDate: mentor.contractStart,
    endDate: mentor.contractEnd,
  }, now))) {
    req.mentorContract = contract;
    next();
    return;
  }

  const startsInFuture = mentor.contracts.some((c) => c.startDate && new Date(c.startDate) > now);
  const allExpired = mentor.contracts.length > 0
    && mentor.contracts.every((c) => c.endDate && new Date(c.endDate) < now);

  if (startsInFuture) throw new HttpError(403, 'Your mentor contract has not started yet.');
  if (allExpired) throw new HttpError(403, 'Your mentor contract has expired.');
  throw new HttpError(403, 'You do not have an active mentor contract.');
});

// Route middleware: rejects requests for students outside the mentor's current scope.
export const requireMentorStudentAccess = asyncHandler(async (req, res, next) => {
  const scope = await loadMentorScope(req.user.mentorId);
  const student = await prisma.student.findUnique({
    where: { id: req.params.studentId },
    select: { institutionId: true, departmentId: true, batchId: true },
  });
  if (!student) throw new HttpError(404, 'Student not found.');
  if (!mentorCanSeeStudent(scope, student)) throw new HttpError(403, 'You do not have access to this student.');
  next();
});
