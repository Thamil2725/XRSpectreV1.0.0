import { Router } from 'express';
import { listStudents, getStudentAttempts, getMentorScope } from '../controllers/mentorController.js';
import { getAttemptDetails, downloadAttemptDetail } from '../controllers/studentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireMentorStudentAccess, requireActiveMentorContract } from '../domain/mentorScope.js';

const router = Router();

router.use(requireAuth, requireRole('MENTOR'));
router.use(requireActiveMentorContract);

router.get('/students', listStudents);
router.get('/scope', getMentorScope);

// The attempt detail/PDF handlers are shared with admins, so the mentor's
// student scope must be enforced here before delegating to them.
router.get('/students/:studentId/attempts', requireMentorStudentAccess, getStudentAttempts);
router.get('/students/:studentId/attempts/:attemptId', requireMentorStudentAccess, getAttemptDetails);
router.get('/students/:studentId/attempts/:attemptId/download', requireMentorStudentAccess, downloadAttemptDetail);

export default router;
