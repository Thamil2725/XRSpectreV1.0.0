import { prisma } from '../config/prisma.js';
import { HttpError } from '../middleware/errorHandler.js';

/**
 * Checks that an institution / departments / batches selection (a mentor
 * contract or a smart batch) is internally consistent: the departments
 * belong to the institution and every batch belongs to one of those
 * departments. Returns the de-duplicated id lists.
 */
export async function assertConsistentScope({ institutionId, departmentIds, batchIds }) {
  const uniqueDepartmentIds = [...new Set(departmentIds)];
  const uniqueBatchIds = [...new Set(batchIds)];

  const [institution, departments, batches] = await Promise.all([
    prisma.institution.findUnique({ where: { id: institutionId }, select: { id: true } }),
    prisma.department.findMany({ where: { id: { in: uniqueDepartmentIds } }, select: { institutionId: true } }),
    prisma.batch.findMany({ where: { id: { in: uniqueBatchIds } }, select: { institutionId: true, departmentId: true } }),
  ]);

  if (!institution) throw new HttpError(400, 'The selected institution does not exist.');
  if (departments.length !== uniqueDepartmentIds.length || departments.some((d) => d.institutionId !== institutionId)) {
    throw new HttpError(400, 'Every department must belong to the selected institution.');
  }
  const outsideScope = (b) => b.institutionId !== institutionId || !uniqueDepartmentIds.includes(b.departmentId);
  if (batches.length !== uniqueBatchIds.length || batches.some(outsideScope)) {
    throw new HttpError(400, 'Every batch must belong to one of the selected departments.');
  }

  return { departmentIds: uniqueDepartmentIds, batchIds: uniqueBatchIds };
}
