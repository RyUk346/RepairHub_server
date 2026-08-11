import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { auth } from '../../middlewares/auth';
import { CategoryController } from './category.controller';

const router = Router();

router.post('/', auth(UserRole.ADMIN), CategoryController.create);
router.get('/', CategoryController.getAll);
router.get('/:id', CategoryController.getById);
router.patch('/:id', auth(UserRole.ADMIN), CategoryController.update);
router.delete('/:id', auth(UserRole.ADMIN), CategoryController.remove);

export const CategoryRoutes = router;
