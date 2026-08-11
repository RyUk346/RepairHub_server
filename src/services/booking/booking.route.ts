import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { auth } from '../../middlewares/auth';
import { BookingController } from './booking.controller';

const router = Router();

router.post('/', auth(UserRole.CUSTOMER), BookingController.create);
router.get('/', auth(UserRole.ADMIN), BookingController.getAll);
router.get('/my-bookings', auth(UserRole.CUSTOMER, UserRole.PROVIDER), BookingController.getMyBookings);
router.get('/:id', auth(), BookingController.getById);
router.patch('/:id', auth(UserRole.CUSTOMER, UserRole.ADMIN), BookingController.update);
router.patch('/:id/status', auth(), BookingController.updateStatus);
router.delete('/:id', auth(), BookingController.remove);

export const BookingRoutes = router;
