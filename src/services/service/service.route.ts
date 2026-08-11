import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { auth } from '../../middlewares/auth';
import { ServiceController } from './service.controller';

const router = Router();

router.post('/', auth(UserRole.PROVIDER), ServiceController.create);
router.get('/', ServiceController.getAll);
router.get('/my-services', auth(UserRole.PROVIDER), ServiceController.getMyServices);
router.get('/:id', ServiceController.getById);
router.patch('/:id', auth(UserRole.PROVIDER, UserRole.ADMIN), ServiceController.update);
router.delete('/:id', auth(UserRole.PROVIDER, UserRole.ADMIN), ServiceController.remove);

export const ServiceRoutes = router;
