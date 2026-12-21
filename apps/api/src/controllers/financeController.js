import { prisma } from '../config/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { z } from 'zod';

const createSchema = z.object({
  institutionId: z.string().min(1),
  departmentId: z.string().optional().nullable(),
  departmentIds: z.array(z.string()).optional(),
  batchId: z.string().optional().nullable(),
  batchIds: z.array(z.string()).optional(),
  smartBatchId: z.string().optional().nullable(),
  trainingType: z.string().trim().min(1).max(100),
  amount: z.number().int().min(0),
  notes: z.string().max(500).optional().nullable(),
  trainingStatus: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  placementCoordinatorName: z.string().max(100).optional().nullable(),
  placementCoordinatorContact: z.string().max(50).optional().nullable(),
  placementCoordinatorEmail: z.string().email().max(200).optional().nullable().or(z.literal('')),
});

const updateSchema = z.object({
  trainingType: z.string().trim().min(1).max(100).optional(),
  amount: z.number().int().min(0).optional(),
  notes: z.string().max(500).optional().nullable(),
  status: z.enum(['PENDING', 'PAID']).optional(),
  trainingStatus: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  placementCoordinatorName: z.string().max(100).optional().nullable(),
  placementCoordinatorContact: z.string().max(50).optional().nullable(),
  placementCoordinatorEmail: z.string().max(200).optional().nullable(),
});

function buildWhere(q) {
  const where = {};
  if (q.institutionId) where.institutionId = q.institutionId;
  // Match either the legacy single pick or the multi-scope links.
  if (q.departmentId) {
    where.AND = [...(where.AND || []), { OR: [{ departmentId: q.departmentId }, { departments: { some: { departmentId: q.departmentId } } }] }];
  }
  if (q.batchId) {
    where.AND = [...(where.AND || []), { OR: [{ batchId: q.batchId }, { batches: { some: { batchId: q.batchId } } }] }];
  }
  if (q.status) where.status = q.status;
  if (q.trainingType) where.trainingType = q.trainingType;
  return where;
}

const RECORD_INCLUDE = {
  institution: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
  batch: { select: { id: true, name: true } },
  // When a record was created from a smart batch, the UI shows every
  // department/batch of that shortcut instead of the single picked ones.
  smartBatch: {
    select: {
      id: true,
      name: true,
      departments: { select: { id: true, name: true } },
      batches: { select: { id: true, name: true, departmentId: true } },
    },
  },
  departments: { select: { department: { select: { id: true, name: true } } } },
  batches: { select: { batch: { select: { id: true, name: true, departmentId: true } } } },
};

export const listRecords = asyncHandler(async (req, res) => {
  const where = buildWhere(req.query);
  const records = await prisma.financeRecord.findMany({
    where,
    include: RECORD_INCLUDE,
    orderBy: { createdAt: 'desc' },
  });
  res.json(records);
});

export const createRecord = asyncHandler(async (req, res) => {
  const data = createSchema.parse(req.body);
  // Effective scope: explicit multi picks win, then legacy single picks,
  // then the linked smart batch's full scope.
  let departmentIds = [...new Set(data.departmentIds?.length ? data.departmentIds : (data.departmentId ? [data.departmentId] : []))];
  let batchIds = [...new Set(data.batchIds?.length ? data.batchIds : (data.batchId ? [data.batchId] : []))];
  if (data.smartBatchId) {
    const smart = await prisma.smartBatch.findUnique({
      where: { id: data.smartBatchId },
      select: { id: true, departments: { select: { id: true } }, batches: { select: { id: true } } },
    });
    if (!smart) throw new HttpError(400, 'The selected smart batch does not exist.');
    if (departmentIds.length === 0) departmentIds = smart.departments.map((d) => d.id);
    if (batchIds.length === 0) batchIds = smart.batches.map((b) => b.id);
  }
  const record = await prisma.financeRecord.create({
    data: {
      institutionId: data.institutionId,
      // Legacy single fields mirror the first pick so existing filters and
      // payloads keep working; the link tables hold the full scope.
      departmentId: departmentIds[0] || null,
      batchId: batchIds[0] || null,
      departments: { create: departmentIds.map((departmentId) => ({ departmentId })) },
      batches: { create: batchIds.map((batchId) => ({ batchId })) },
      smartBatchId: data.smartBatchId || null,
      trainingType: data.trainingType,
      amount: data.amount,
      notes: data.notes || null,
      trainingStatus: data.trainingStatus || 'SCHEDULED',
      placementCoordinatorName: data.placementCoordinatorName || null,
      placementCoordinatorContact: data.placementCoordinatorContact || null,
      placementCoordinatorEmail: data.placementCoordinatorEmail || null,
    },
    include: RECORD_INCLUDE,
  });
  res.status(201).json(record);
});

export const updateRecord = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const data = updateSchema.parse(req.body);
  const existing = await prisma.financeRecord.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, 'Record not found.');

  const updateData = {};
  if (data.trainingType !== undefined) updateData.trainingType = data.trainingType;
  if (data.amount !== undefined) updateData.amount = data.amount;
  if (data.notes !== undefined) updateData.notes = data.notes;
  if (data.trainingStatus !== undefined) updateData.trainingStatus = data.trainingStatus;
  if (data.placementCoordinatorName !== undefined) updateData.placementCoordinatorName = data.placementCoordinatorName;
  if (data.placementCoordinatorContact !== undefined) updateData.placementCoordinatorContact = data.placementCoordinatorContact;
  if (data.placementCoordinatorEmail !== undefined) updateData.placementCoordinatorEmail = data.placementCoordinatorEmail;
  if (data.status !== undefined) {
    updateData.status = data.status;
    if (data.status === 'PAID' && !existing.paidAt) {
      updateData.paidAt = new Date();
      updateData.paidById = req.user.userId;
    }
    if (data.status === 'PENDING') {
      updateData.paidAt = null;
      updateData.paidById = null;
    }
  }

  const record = await prisma.financeRecord.update({
    where: { id },
    data: updateData,
    include: RECORD_INCLUDE,
  });
  res.json(record);
});

export const markPaid = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await prisma.financeRecord.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, 'Record not found.');
  const record = await prisma.financeRecord.update({
    where: { id },
    data: { status: 'PAID', paidAt: new Date(), paidById: req.user.userId },
    include: RECORD_INCLUDE,
  });
  res.json(record);
});

export const deleteRecord = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await prisma.financeRecord.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, 'Record not found.');
  await prisma.financeRecord.delete({ where: { id } });
  res.status(204).send();
});
