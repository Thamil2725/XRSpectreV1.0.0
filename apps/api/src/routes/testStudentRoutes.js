import { Router } from 'express';
import {
  listAvailableTests,
  startOrResumeAttempt,
  runCode,
  submitQuestion,
  autoSubmit,
  submitTest,
  recordWarning,
  getMyAttemptDetails,
  downloadMyAttemptDetail,
} from '../controllers/testStudentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { executionLimiter } from '../middleware/rateLimits.js';

const router = Router();

router.use(requireAuth, requireRole('STUDENT'));

router.get('/', listAvailableTests);
router.get('/attempts/:attemptId', getMyAttemptDetails);
router.get('/attempts/:attemptId/download', downloadMyAttemptDetail);
router.post('/:testId/attempt', startOrResumeAttempt);
router.post('/:testId/run', executionLimiter, runCode);
router.post('/:testId/submit-question', executionLimiter, submitQuestion);
router.post('/:testId/auto-submit', executionLimiter, autoSubmit);
router.post('/:testId/warning', recordWarning);
router.post('/:testId/submit', submitTest);

export default router;
