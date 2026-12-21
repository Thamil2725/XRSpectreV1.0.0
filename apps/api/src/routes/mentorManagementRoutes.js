import { Router } from 'express';
import { listMentors, getMentor, createMentor, deleteMentor, updateMentorContract, editMentorContract, endMentorContract } from '../controllers/mentorManagementController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/', listMentors);
router.get('/:mentorId', getMentor);
router.post('/', createMentor);
router.delete('/:mentorId', deleteMentor);
router.patch('/:mentorId/contract', updateMentorContract);
router.patch('/:mentorId/contract/:contractId', editMentorContract);
router.post('/:mentorId/contract/:contractId/end', endMentorContract);

export default router;
