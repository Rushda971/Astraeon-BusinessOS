import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';
import { completeFoodSafetyTask, createFoodSafetyTask, getFoodSafetyTasks, updateFoodSafetyTask } from '../controllers/food-safety.controller.js';

const router = Router();
router.use(authenticate, requirePermission('food-safety:read'));
router.get('/tasks', getFoodSafetyTasks);
router.post('/tasks', requirePermission('food-safety:manage'), createFoodSafetyTask);
router.patch('/tasks/:id', requirePermission('food-safety:manage'), updateFoodSafetyTask);
router.post('/tasks/:id/complete', requirePermission('food-safety:complete'), completeFoodSafetyTask);
export default router;
