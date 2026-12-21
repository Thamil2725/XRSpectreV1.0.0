import { Router } from 'express';
import {
  createTest,
  addQuestion,
  updateQuestion,
  removeQuestion,
  updateAudience,
  scheduleTest,
  reopenTest,
  deleteTest,
  deleteAllTests,
  listTests,
  getTestDetails,
  getTestAnalysis,
  getTestStats,
  listTestShares,
  addTestShare,
  updateTestShare,
  removeTestShare,
  listMentorSubmissions,
  approveMentorTest,
  rejectMentorTest,
  getReviewDetail,
} from '../controllers/testAdminController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/', listTests);
router.post('/', createTest);
router.get('/mentor-submissions', listMentorSubmissions);
router.get('/:testId/review-detail', getReviewDetail);
router.get('/:testId', getTestDetails);
router.get('/:testId/analysis', getTestAnalysis);
router.get('/:testId/stats', getTestStats);
router.get('/:testId/shares', listTestShares);
router.post('/:testId/shares', addTestShare);
router.patch('/:testId/shares/:shareId', updateTestShare);
router.delete('/:testId/shares/:shareId', removeTestShare);

// Mentor review actions
router.post('/:testId/approve', approveMentorTest);
router.post('/:testId/reject', rejectMentorTest);
router.patch('/:testId/audience', updateAudience);
router.post('/:testId/questions', addQuestion);
router.patch('/:testId/questions/:questionId', updateQuestion);
router.delete('/:testId/questions/:questionId', removeQuestion);
router.post('/:testId/schedule', scheduleTest);
router.post('/:testId/reopen', reopenTest);
router.delete('/', deleteAllTests);
router.delete('/:testId', deleteTest);

export default router;
