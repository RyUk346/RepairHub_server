import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { auth } from '../../middlewares/auth';
import { ReviewController } from './review.controller';

const router = Router();

router.post('/', auth(UserRole.CUSTOMER), ReviewController.create);
router.get('/', ReviewController.getAll);
router.get('/:id', ReviewController.getById);
router.patch('/:id', auth(UserRole.CUSTOMER, UserRole.ADMIN), ReviewController.update);
router.delete('/:id', auth(UserRole.CUSTOMER, UserRole.ADMIN), ReviewController.remove);

export const ReviewRoutes = router;
