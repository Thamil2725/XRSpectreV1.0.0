import { Router } from 'express';
import {
  listRecords,
  createRecord,
  updateRecord,
  markPaid,
  deleteRecord,
} from '../controllers/financeController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));

router.get('/', listRecords);
router.post('/', createRecord);
router.patch('/:id', updateRecord);
router.post('/:id/mark-paid', markPaid);
router.delete('/:id', deleteRecord);

export default router;
