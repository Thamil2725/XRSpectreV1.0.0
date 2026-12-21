import { prisma } from '../config/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { mentorSignupSchema, mentorContractSchema } from '../lib/validation.js';
import { hashPassword } from '../lib/auth.js';
import { assertConsistentScope } from '../domain/orgScope.js';

export const listMentors = asyncHandler(async (req, res) => {
  const mentors = await prisma.mentor.findMany({
    where: { user: { role: 'MENTOR' } },
    include: {
      user: { select: { id: true, name: true, email: true, createdAt: true } },
      institution: { select: { id: true, name: true } },
      departments: { select: { id: true, name: true } },
      batches: { select: { id: true, name: true, departmentId: true } },
      contracts: { select: { id: true, startDate: true, endDate: true }, orderBy: { createdAt: 'desc' } },
    },
    orderBy: { user: { createdAt: 'asc' } },
  });

  const now = new Date();
  res.json(mentors.map((m) => ({
    id: m.id,
    userId: m.user.id,
    name: m.user.name,
    email: m.user.email,
    createdAt: m.user.createdAt,
    institution: m.institution?.name || '',
    departments: m.departments.map((d) => ({ id: d.id, name: d.name })),
    batches: m.batches.map((b) => ({ id: b.id, name: b.name, departmentId: b.departmentId })),
    institutionId: m.institutionId,
    contractStart: m.contractStart,
    contractEnd: m.contractEnd,
    active: m.contracts.some((c) => (
      (!c.startDate || new Date(c.startDate) <= now)
      && (!c.endDate || new Date(c.endDate) >= now)
    )),
  })));
});

export const createMentor = asyncHandler(async (req, res) => {
  // Only account details are required here. Scope is attached via a contract.
  const data = mentorSignupSchema.parse(req.body);

  const existing = await prisma.user.findFirst({
    where: { email: { equals: data.email, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) throw new HttpError(409, 'An account with this email already exists.');

  const passwordHash = await hashPassword(data.password);

  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash,
      role: 'MENTOR',
      mentor: { create: {} },
    },
    select: { id: true, name: true, email: true, mentor: { select: { id: true } } },
  });

  res.status(201).json({
    id: user.mentor.id,
    userId: user.id,
    name: user.name,
    email: user.email,
    institution: '',
    departments: [],
    batches: [],
  });
});

export const updateMentorContract = asyncHandler(async (req, res) => {
  const { mentorId } = req.params;
  const data = mentorContractSchema.parse(req.body);

  const mentor = await prisma.mentor.findUnique({ where: { id: mentorId } });
  if (!mentor) throw new HttpError(404, 'Mentor not found.');

  const { departmentIds, batchIds } = await assertConsistentScope(data);

  const newStart = data.contractStart ? new Date(data.contractStart) : (data.contractStart === null ? null : mentor.contractStart);
  const newEnd = data.contractEnd ? new Date(data.contractEnd) : (data.contractEnd === null ? null : mentor.contractEnd);
  if (newStart && newEnd && newEnd <= newStart) {
    throw new HttpError(400, 'Contract end date must be after the start date.');
  }

  const updated = await prisma.mentor.update({
    where: { id: mentorId },
    data: {
      institutionId: data.institutionId,
      departments: { set: departmentIds.map((id) => ({ id })) },
      batches: { set: batchIds.map((id) => ({ id })) },
      contractStart: newStart,
      contractEnd: newEnd,
      contracts: {
        create: {
          institutionId: data.institutionId,
          startDate: newStart,
          endDate: newEnd,
          departments: { connect: departmentIds.map((id) => ({ id })) },
          batches: { connect: batchIds.map((id) => ({ id })) },
        },
      },
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
      institution: { select: { id: true, name: true } },
      departments: { select: { id: true, name: true } },
      batches: { select: { id: true, name: true } },
    },
  });

  res.json({
    id: updated.id,
    institutionId: updated.institutionId,
    institution: updated.institution?.name || '',
    departments: updated.departments.map((d) => ({ id: d.id, name: d.name })),
    batches: updated.batches.map((b) => ({ id: b.id, name: b.name })),
    contractStart: updated.contractStart,
    contractEnd: updated.contractEnd,
  });
});

// Edit a single existing contract. Only contracts that are currently ongoing
// may be changed; finished contracts are view-only.
export const editMentorContract = asyncHandler(async (req, res) => {
  const { mentorId, contractId } = req.params;
  const data = mentorContractSchema.parse(req.body);

  const contract = await prisma.mentorContract.findFirst({
    where: { id: contractId, mentorId },
  });
  if (!contract) throw new HttpError(404, 'Contract not found.');

  const now = new Date();
  const started = !contract.startDate || new Date(contract.startDate) <= now;
  const notEnded = !contract.endDate || new Date(contract.endDate) >= now;
  if (!started || !notEnded) {
    throw new HttpError(403, 'Only ongoing contracts can be edited.');
  }

  const { departmentIds, batchIds } = await assertConsistentScope(data);

  const newStart = data.contractStart ? new Date(data.contractStart) : (data.contractStart === null ? null : contract.startDate);
  const newEnd = data.contractEnd ? new Date(data.contractEnd) : (data.contractEnd === null ? null : contract.endDate);
  if (newStart && newEnd && newEnd <= newStart) {
    throw new HttpError(400, 'Contract end date must be after the start date.');
  }

  const [updated] = await prisma.$transaction([
    prisma.mentorContract.update({
      where: { id: contractId },
      data: {
        institutionId: data.institutionId,
        startDate: newStart,
        endDate: newEnd,
        departments: { set: departmentIds.map((id) => ({ id })) },
        batches: { set: batchIds.map((id) => ({ id })) },
      },
      include: {
        institution: { select: { id: true, name: true } },
        departments: { select: { id: true, name: true } },
        batches: { select: { id: true, name: true } },
      },
    }),
    // Keep the mentor's active access scope in sync with the edited contract.
    prisma.mentor.update({
      where: { id: mentorId },
      data: {
        institutionId: data.institutionId,
        departments: { set: departmentIds.map((id) => ({ id })) },
        batches: { set: batchIds.map((id) => ({ id })) },
        contractStart: newStart,
        contractEnd: newEnd,
      },
    }),
  ]);

  res.json({
    id: updated.id,
    institutionId: updated.institutionId,
    institution: updated.institution.name,
    departments: updated.departments.map((d) => ({ id: d.id, name: d.name })),
    batches: updated.batches.map((b) => ({ id: b.id, name: b.name })),
    contractStart: updated.startDate,
    contractEnd: updated.endDate,
  });
});

// Quick kill switch: end an ongoing contract immediately. The mentor loses
// access unless another contract is currently active.
export const endMentorContract = asyncHandler(async (req, res) => {
  const { mentorId, contractId } = req.params;
  const contract = await prisma.mentorContract.findFirst({ where: { id: contractId, mentorId } });
  if (!contract) throw new HttpError(404, 'Contract not found.');

  const now = new Date();
  const started = !contract.startDate || new Date(contract.startDate) <= now;
  const notEnded = !contract.endDate || new Date(contract.endDate) >= now;
  if (!started || !notEnded) throw new HttpError(400, 'Only an ongoing contract can be ended.');

  const endedAt = new Date(now.getTime() - 1000);
  const [updated] = await prisma.$transaction([
    prisma.mentorContract.update({
      where: { id: contractId },
      data: { endDate: endedAt },
      include: { institution: { select: { id: true, name: true } } },
    }),
    prisma.mentor.update({
      where: { id: mentorId },
      data: {
        contractStart: contract.startDate,
        contractEnd: endedAt,
      },
    }),
  ]);

  res.json({
    id: updated.id,
    institution: updated.institution.name,
    startDate: updated.startDate,
    endDate: updated.endDate,
    ongoing: false,
  });
});

export const getMentor = asyncHandler(async (req, res) => {
  const { mentorId } = req.params;
  const mentor = await prisma.mentor.findUnique({
    where: { id: mentorId },
    include: {
      user: { select: { id: true, name: true, email: true, createdAt: true } },
      institution: { select: { id: true, name: true } },
      departments: { select: { id: true, name: true } },
      batches: { select: { id: true, name: true, departmentId: true } },
      contracts: {
        include: {
          institution: { select: { id: true, name: true } },
          departments: { select: { id: true, name: true } },
          batches: { select: { id: true, name: true, departmentId: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
      _count: { select: { testsCreated: true } },
    },
  });
  if (!mentor) throw new HttpError(404, 'Mentor not found.');
  const now = new Date();
  res.json({
    id: mentor.id,
    userId: mentor.user.id,
    name: mentor.user.name,
    email: mentor.user.email,
    createdAt: mentor.user.createdAt,
    institution: mentor.institution?.name || '',
    institutionId: mentor.institutionId,
    departments: mentor.departments.map((d) => ({ id: d.id, name: d.name })),
    batches: mentor.batches.map((b) => ({ id: b.id, name: b.name, departmentId: b.departmentId })),
    contractStart: mentor.contractStart,
    contractEnd: mentor.contractEnd,
    active: mentor.contracts.some((c) => (
      (!c.startDate || new Date(c.startDate) <= now)
      && (!c.endDate || new Date(c.endDate) >= now)
    )),
    activeContractId: mentor.contracts.find((c) => (
      (!c.startDate || new Date(c.startDate) <= now)
      && (!c.endDate || new Date(c.endDate) >= now)
    ))?.id || null,
    testsCreatedCount: mentor._count.testsCreated,
    contracts: await Promise.all((mentor.contracts.length > 0
      ? mentor.contracts
      : (mentor.institution && (mentor.contractStart || mentor.contractEnd)
        ? [{
            id: 'current',
            institution: mentor.institution,
            institutionId: mentor.institutionId,
            departments: mentor.departments,
            batches: mentor.batches,
            startDate: mentor.contractStart,
            endDate: mentor.contractEnd,
            createdAt: mentor.user.createdAt,
          }]
        : [])).map(async (c) => {
      const count = await prisma.test.count({
        where: {
          mentorId: mentor.id,
          createdAt: { gte: c.startDate || new Date(0), lte: c.endDate || new Date() },
        },
      });
      const ongoing = (!c.startDate || new Date(c.startDate) <= now)
        && (!c.endDate || new Date(c.endDate) >= now);
      return {
        id: c.id,
        institution: c.institution?.name || mentor.institution?.name || '',
        institutionId: c.institutionId || mentor.institutionId,
        departments: (c.departments || mentor.departments || []).map((d) => ({ id: d.id, name: d.name })),
        batches: (c.batches || mentor.batches || []).map((b) => ({ id: b.id, name: b.name, departmentId: b.departmentId })),
        startDate: c.startDate,
        endDate: c.endDate,
        ongoing,
        testsCreated: count,
        createdAt: c.createdAt,
      };
    })),
  });
});

export const deleteMentor = asyncHandler(async (req, res) => {
  const { mentorId } = req.params;

  const mentor = await prisma.mentor.findUnique({ where: { id: mentorId } });
  if (!mentor) throw new HttpError(404, 'Mentor not found.');

  await prisma.user.delete({ where: { id: mentor.userId } });

  res.json({ message: 'Mentor deleted.' });
});
