import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';
import { createExpense, getExpenses, voidExpense } from '../controllers/finance.controller.js';

const router = Router();
router.use(authenticate);
router.get('/expenses', requirePermission('finance:read'), getExpenses);
router.post('/expenses', requirePermission('finance:expenses:manage'), createExpense);
router.post('/expenses/:id/void', requirePermission('finance:expenses:manage'), voidExpense);

export default router;
