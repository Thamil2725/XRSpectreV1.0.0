import { Router } from 'express';
import { signupStudent, login, getMe, heartbeat } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.post('/signup/student', signupStudent);
router.post('/login', login);
router.get('/me', requireAuth, getMe);
router.post('/heartbeat', requireAuth, heartbeat);

export default router;
