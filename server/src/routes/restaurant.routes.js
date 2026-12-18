import { Router } from 'express';
import { getRestaurant, updateRestaurant } from '../controllers/restaurant.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate);
router.get('/', getRestaurant);
router.patch('/', requirePermission('settings:manage'), updateRestaurant);
export default router;
