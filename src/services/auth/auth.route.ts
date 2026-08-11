import { Router } from 'express';
import { auth } from '../../middlewares/auth';
import { AuthController } from './auth.controller';

const router = Router();

router.post('/register', AuthController.register);
router.post('/login', AuthController.login);
router.post('/refresh-token', AuthController.refreshToken);
router.get('/me', auth(), AuthController.getMe);
router.patch('/change-password', auth(), AuthController.changePassword);

export const AuthRoutes = router;
