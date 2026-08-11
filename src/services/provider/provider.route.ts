import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { auth } from '../../middlewares/auth';
import { ProviderController } from './provider.controller';

const router = Router();

router.get('/', ProviderController.getAll);
router.get('/me', auth(UserRole.PROVIDER), ProviderController.getMyProfile);
router.get('/:id', ProviderController.getById);
router.get('/:id/booked-slots', ProviderController.getBookedSlots);
router.patch('/:id', auth(UserRole.PROVIDER, UserRole.ADMIN), ProviderController.update);
router.delete('/:id', auth(UserRole.ADMIN), ProviderController.remove);

export const ProviderRoutes = router;
