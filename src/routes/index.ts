import { Router } from 'express';
import { AuthRoutes } from '../services/auth/auth.route';
import { BookingRoutes } from '../services/booking/booking.route';
import { CategoryRoutes } from '../services/category/category.route';
import { ProviderRoutes } from '../services/provider/provider.route';
import { ReviewRoutes } from '../services/review/review.route';
import { ServiceRoutes } from '../services/service/service.route';
import { UserRoutes } from '../services/user/user.route';

const router = Router();

const moduleRoutes = [
  { path: '/auth', route: AuthRoutes },
  { path: '/users', route: UserRoutes },
  { path: '/categories', route: CategoryRoutes },
  { path: '/providers', route: ProviderRoutes },
  { path: '/services', route: ServiceRoutes },
  { path: '/bookings', route: BookingRoutes },
  { path: '/reviews', route: ReviewRoutes },
];

moduleRoutes.forEach(({ path, route }) => router.use(path, route));

export default router;
