import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { auth } from '../../middlewares/auth';
import { UserController } from './user.controller';

const router = Router();

router.get('/', auth(UserRole.ADMIN), UserController.getAll);
router.get('/:id', auth(), UserController.getById);
router.patch('/:id', auth(), UserController.update);
router.delete('/:id', auth(UserRole.ADMIN), UserController.remove);

export const UserRoutes = router;
