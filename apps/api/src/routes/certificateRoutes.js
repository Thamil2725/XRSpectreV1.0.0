import { Router } from 'express';
import {
  listCertificates,
  issueCertificate,
  revokeCertificate,
  downloadCertificate,
} from '../controllers/certificateController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));

router.get('/', listCertificates);
router.post('/', issueCertificate);
router.get('/:id/download', downloadCertificate);
router.delete('/:id', revokeCertificate);

export default router;
