import { Router } from 'express';
import { listMyCertificates, downloadCertificate } from '../controllers/certificateController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('STUDENT'));

router.get('/', listMyCertificates);
router.get('/:id/download', downloadCertificate);

export default router;
