import { Router } from 'express';
import {
  listPools, getPoolDetails, createPool, updatePool, deletePool,
  listCategories, createCategory, deleteCategory,
  listQuestions, createQuestion, updateQuestion, deleteQuestion,
} from '../controllers/poolController.js';
import { requireAuth, requireRole, requireAnyRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// Mentors build tests from the shared question pools, so they get read
// access. Everything that changes a pool stays admin-only.
const allowAdminOrMentor = requireAnyRole('ADMIN', 'MENTOR');

router.get('/', allowAdminOrMentor, listPools);
router.get('/:poolId', allowAdminOrMentor, getPoolDetails);
router.get('/:poolId/categories', allowAdminOrMentor, listCategories);
router.get('/:poolId/questions', allowAdminOrMentor, listQuestions);

router.use(requireRole('ADMIN'));

router.post('/', createPool);
router.patch('/:poolId', updatePool);
router.delete('/:poolId', deletePool);

router.post('/:poolId/categories', createCategory);
router.delete('/categories/:categoryId', deleteCategory);

router.post('/:poolId/questions', createQuestion);
router.patch('/questions/:questionId', updateQuestion);
router.delete('/questions/:questionId', deleteQuestion);

export default router;
