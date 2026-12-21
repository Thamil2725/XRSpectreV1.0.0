import { Router } from 'express';
import {
  listInstitutions,
  listDepartments,
  listBatches,
  createInstitution,
  createDepartment,
  createBatch,
  deleteInstitution,
  deleteDepartment,
  deleteBatch,
  listSmartBatches,
  createSmartBatch,
  deleteSmartBatch,
} from '../controllers/orgController.js';
import { requireAuth, requireRole, requireAnyRole } from '../middleware/auth.js';

const router = Router();

const adminOnly = [requireAuth, requireRole('ADMIN')];

// Public read access — the signup form needs these before a user has an account.
router.get('/institutions', listInstitutions);
router.get('/departments', listDepartments);
router.get('/batches', listBatches);

// Smart batches are only used when building tests and finance records.
router.get('/smart-batches', requireAuth, requireAnyRole('ADMIN', 'MENTOR'), listSmartBatches);

// Only admins can add or remove org entries.
router.post('/institutions', adminOnly, createInstitution);
router.post('/departments', adminOnly, createDepartment);
router.post('/batches', adminOnly, createBatch);
router.post('/smart-batches', adminOnly, createSmartBatch);

router.delete('/institutions/:id', adminOnly, deleteInstitution);
router.delete('/departments/:id', adminOnly, deleteDepartment);
router.delete('/batches/:id', adminOnly, deleteBatch);
router.delete('/smart-batches/:id', adminOnly, deleteSmartBatch);

export default router;
